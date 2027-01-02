// Post page script. Static /posts/<slug>/ pages arrive PRERENDERED (full article in the
// HTML, via scripts/gen-post-pages.mjs) and only need the lightweight index for related
// posts / series / author box. The /post.html?slug= SPA fallback still needs the full
// JSON for the post body. Theme toggle / header scroll live in assets/js/theme.js.
const INDEX_URL = "/data/posts-index.json";
const FULL_DATA_URL = "/data/notion-posts.json";
const $ = (selector, scope = document) => scope.querySelector(selector);

// Canonical pretty URL for a post (static per-post page with correct OG tags).
const postUrl = (post) => `${location.origin}/posts/${encodeURIComponent((post.slug || "").normalize("NFC"))}/`;

// Category → /topics/<slug>/ URL. Must match scripts/gen-tag-pages.mjs & main.js.
const topicSlug = (s) =>
  (s || "").toString().toLowerCase().normalize("NFC").replace(/[^a-z0-9가-힣]+/g, "-").replace(/^-+|-+$/g, "") || "topic";

// KakaoTalk share: paste your Kakao JavaScript app key here to enable the 카카오톡 button.
// Get one (free) at https://developers.kakao.com → 내 애플리케이션 → 앱 키 → JavaScript 키,
// and register https://ursonice.github.io under 플랫폼 → Web. Empty = button hidden.
const KAKAO_KEY = "6b60f0fffaa5128881dae4b76b0a165a";

// Cloudflare Workers + D1. The browser increments at most once per tab session.
const VIEW_COUNTER_URL = "https://ursonice-blog.wjk5848.workers.dev/views";
const shareCard = (post) => {
  const url = postUrl(post) + "og.png";
  const card = document.querySelector('meta[property="og:image"]')?.content;
  return card?.startsWith(url + "?v=") ? card : url;
};

// Giscus (GitHub Discussions) comments. Each post maps to its own discussion via data-term = slug.
const GISCUS = {
  repo: "ursonice/ursonice.github.io",
  repoId: "R_kgDOSkehSQ",
  category: "Announcements",
  categoryId: "DIC_kwDOSkehSc4C9txy",
};

// Custom giscus theme URLs (default theme + "Powered by giscus" credit hidden).
const giscusThemeUrl = (mode) =>
  `${location.origin}/assets/css/giscus-${mode === "dark" ? "dark" : "light"}.css`;

const giscusTheme = () =>
  giscusThemeUrl(document.documentElement.dataset.theme === "dark" ? "dark" : "light");

// Push a theme change into the giscus iframe. If the iframe hasn't mounted yet
// (theme toggled right after load), retry briefly instead of dropping the change.
let giscusThemeTimer = null;
const setGiscusTheme = (mode) => {
  const theme = giscusThemeUrl(mode);
  clearInterval(giscusThemeTimer);
  let tries = 0;
  const send = () => {
    const frame = document.querySelector("iframe.giscus-frame");
    if (frame?.contentWindow) {
      frame.contentWindow.postMessage({ giscus: { setConfig: { theme } } }, "https://giscus.app");
      return true;
    }
    return false;
  };
  if (send()) return;
  giscusThemeTimer = setInterval(() => {
    if (send() || tries++ > 20) clearInterval(giscusThemeTimer);
  }, 500);
};

const loadGiscus = (term) => {
  const section = $("[data-comments]");
  const mount = $("[data-giscus]");
  if (!section || !mount || !term) return;
  section.hidden = false;
  mount.innerHTML = "";

  const s = document.createElement("script");
  s.src = "https://giscus.app/client.js";
  s.async = true;
  s.crossOrigin = "anonymous";
  const attrs = {
    "data-repo": GISCUS.repo,
    "data-repo-id": GISCUS.repoId,
    "data-category": GISCUS.category,
    "data-category-id": GISCUS.categoryId,
    "data-mapping": "specific",
    "data-term": term,
    "data-strict": "1",
    "data-reactions-enabled": "1",
    "data-emit-metadata": "0",
    "data-input-position": "top",
    "data-theme": giscusTheme(),
    "data-lang": "ko",
  };
  for (const [k, v] of Object.entries(attrs)) s.setAttribute(k, v);
  mount.appendChild(s);
};

const formatDate = (value) => {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat("ko-KR", { year: "numeric", month: "long", day: "numeric" }).format(date);
};

const escapeHtml = (value = "") =>
  value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");

// Many posts open with a contents list typed by hand under a "목차" heading.
const isOwnToc = (heading) => /^(목차|차례)$/.test(heading.textContent.trim());

// Letters and digits only, without a leading "1.", "2-1." or "Part 3:".
const tocKey = (text) =>
  text
    .normalize("NFKC")
    .toLowerCase()
    .replace(/^\s*(?:part\s*)?\d+(?:[-.]\d+)*(?:\s*[.:)]\s*|\s+)/, "")
    .replace(/[^\p{L}\p{N}]/gu, "");

// Share of letter pairs two keys have in common, 0–1.
const likeness = (a, b) => {
  if (a.length < 2 || b.length < 2) return 0;
  const pairs = new Map();
  for (let i = 0; i < a.length - 1; i += 1) pairs.set(a.slice(i, i + 2), (pairs.get(a.slice(i, i + 2)) || 0) + 1);
  let shared = 0;
  for (let i = 0; i < b.length - 1; i += 1) {
    const left = pairs.get(b.slice(i, i + 2)) || 0;
    if (left > 0) {
      shared += 1;
      pairs.set(b.slice(i, i + 2), left - 1);
    }
  }
  return (2 * shared) / (a.length + b.length - 2);
};

// The heading a contents item names: the same text (the next one, when several sections
// share a name), else a clearly closest one, else the only one containing it or contained
// in it. No link is better than a wrong one.
const headingFor = (text, headings, used) => {
  const key = tocKey(text);
  if (!key) return null;
  const keyed = headings.map((heading) => ({ heading, key: tocKey(heading.textContent) }));
  const same = keyed.filter((h) => h.key === key);
  if (same.length) return (same.find((h) => !used.has(h.heading)) || same[0]).heading;
  const [best, next] = keyed.map((h) => ({ ...h, score: likeness(key, h.key) })).sort((a, b) => b.score - a.score);
  if (best && best.score >= 0.7 && best.score - (next?.score || 0) >= 0.1) return best.heading;
  const long = (k) => k.length >= (/[가-힣]/.test(k) ? 3 : 4);
  const within = keyed.filter((h) => (long(key) && h.key.includes(key)) || (long(h.key) && key.includes(h.key)));
  return within.length === 1 ? within[0].heading : null;
};

// Link the items of a hand-written contents list that are plain text or point nowhere.
const linkOwnToc = (headings) => {
  const at = headings.findIndex(isOwnToc);
  if (at < 0) return;
  const after = headings.slice(at + 1);
  const sections = headings.filter((heading) => !isOwnToc(heading)); // some lists follow the intro
  const used = new Set();
  for (let el = headings[at].nextElementSibling; el && !after.includes(el); el = el.nextElementSibling) {
    el.querySelectorAll("li").forEach((li) => {
      const own = [...li.childNodes].filter((node) => !/^(UL|OL)$/.test(node.nodeName));
      const old = own.map((node) => (node.nodeName === "A" ? node : node.querySelector?.("a"))).find(Boolean);
      const hash = old?.getAttribute("href") || "";
      const works = hash.startsWith("#") ? document.getElementById(hash.slice(1)) : old;
      if (works) {
        used.add(works);
        return;
      }
      const target = headingFor(own.map((node) => node.textContent).join(""), sections, used);
      if (target) used.add(target);
      if (old && target) {
        old.setAttribute("href", `#${target.id}`);
        old.removeAttribute("target"); // same page, so no new tab
      } else if (old) old.replaceWith(...old.childNodes); // its section was deleted in Notion
      if (old || !target) return;
      const link = document.createElement("a");
      link.href = `#${target.id}`;
      own[0].before(link);
      link.append(...own);
    });
  }
};

// Inside a closed toggle. Browsers still report a position for such a heading, a wrong one.
const isFolded = (el) => (el.checkVisibility ? !el.checkVisibility() : !el.getClientRects().length);

// A heading inside a closed toggle can't be scrolled to until the toggle is open.
const openTogglesAround = (el) => {
  for (let box = el?.closest("details"); box; box = box.parentElement?.closest("details")) box.open = true;
};

const buildToc = () => {
  const all = Array.from(
    document.querySelectorAll(".article-content h2, .article-content h3, .article-content h4, .article-content h5"),
  );
  all.forEach((heading, index) => (heading.id = heading.id || `section-${index + 1}`));
  linkOwnToc(all);
  const headings = all.filter((heading) => !isOwnToc(heading)); // a contents list isn't a section
  if (headings.length < 2) return;

  const side = $("[data-article-side]");
  side.hidden = false;
  side.innerHTML = "<strong>목차</strong>";

  // Mobile bottom-sheet TOC: the sidebar is desktop-only, so on phones we open the
  // same list from a floating "목차" button instead of burying it under the article.
  const drawer = document.createElement("div");
  drawer.className = "toc-drawer";
  drawer.hidden = true;
  drawer.innerHTML = `
    <div class="toc-drawer-backdrop" data-toc-close></div>
    <nav class="toc-drawer-panel" aria-label="목차">
      <div class="toc-drawer-head"><strong>목차</strong><button type="button" class="toc-drawer-x" data-toc-close aria-label="닫기">✕</button></div>
      <div class="toc-drawer-links"></div>
    </nav>`;
  document.body.appendChild(drawer);
  const drawerLinks = drawer.querySelector(".toc-drawer-links");
  const closeDrawer = () => (drawer.hidden = true);
  drawer.querySelectorAll("[data-toc-close]").forEach((el) => el.addEventListener("click", closeDrawer));
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && !drawer.hidden) closeDrawer();
  });

  const addDrawerLink = (id, text, { lvlClass = "", comment = false } = {}) => {
    const a = document.createElement("a");
    a.href = `#${id}`;
    a.textContent = text;
    if (lvlClass) a.classList.add(lvlClass);
    if (comment) a.classList.add("toc-comment");
    a.addEventListener("click", closeDrawer);
    drawerLinks.append(a);
    return a;
  };

  // 맨 위로 — phones hide the floating back-to-top button in favour of this entry.
  const toTop = addDrawerLink("content", "맨 위로");
  toTop.addEventListener("click", (e) => {
    e.preventDefault();
    window.scrollTo({ top: 0, behavior: "smooth" });
  });

  const links = [];
  headings.forEach((heading) => {
    const { id } = heading;
    const link = document.createElement("a");
    link.href = `#${id}`;
    link.textContent = heading.textContent;
    // Indent by heading depth: h2 = top level, h3/h4/h5 → lvl-3/lvl-4/lvl-5.
    const lvlClass = heading.tagName === "H2" ? "" : `lvl-${heading.tagName[1]}`;
    if (lvlClass) link.classList.add(lvlClass);
    side.append(link);
    const mlink = addDrawerLink(id, heading.textContent, { lvlClass });
    links.push({ id, link, mlink });
  });

  // Jump-to-comments entry at the end of the table of contents.
  const commentsEl = document.getElementById("comments");
  if (commentsEl) {
    const clink = document.createElement("a");
    clink.href = "#comments";
    clink.className = "toc-comment";
    clink.textContent = "댓글";
    side.append(clink);
    const mlink = addDrawerLink("comments", "댓글", { comment: true });
    links.push({ id: "comments", link: clink, mlink });
  }

  // Floating button that opens the drawer (shown on mobile via CSS).
  const fabStack =
    document.querySelector(".fab-stack") ||
    (() => {
      const s = document.createElement("div");
      s.className = "fab-stack";
      document.body.appendChild(s);
      return s;
    })();
  const tocFab = document.createElement("button");
  tocFab.type = "button";
  tocFab.className = "fab toc-fab";
  tocFab.setAttribute("aria-label", "목차");
  tocFab.setAttribute("title", "목차");
  tocFab.innerHTML =
    '<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M8 6h13M8 12h13M8 18h13M3.5 6h.01M3.5 12h.01M3.5 18h.01" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  tocFab.addEventListener("click", () => (drawer.hidden = !drawer.hidden));
  fabStack.insertBefore(tocFab, fabStack.firstChild);
  fabStack.classList.add("has-toc"); // CSS: on phones this is the only floating button

  // Keep the active item centered inside the (scrollable) TOC, without moving the page.
  const keepInView = (link) => {
    if (side.scrollHeight <= side.clientHeight + 1) return; // TOC fits; nothing to scroll
    const c = side.getBoundingClientRect();
    const l = link.getBoundingClientRect();
    // How far the link's center is from the TOC's visible center → scroll the TOC by that much.
    const delta = l.top + l.height / 2 - (c.top + side.clientHeight / 2);
    if (Math.abs(delta) < 6) return; // already ~centered; avoid micro-jitter
    side.scrollTo({ top: side.scrollTop + delta, behavior: "smooth" });
  };

  // The section being read is the last one whose heading has passed this line, a little
  // below where a clicked heading lands (scroll-margin-top: 90px). Asking this on every
  // scroll, rather than waiting for a heading to come by, is right in both directions.
  const READING_LINE = 130;
  const spots = links.map(({ id, link, mlink }) => ({ el: document.getElementById(id), link, mlink }));
  let current = null;
  const mark = () => {
    let now = null;
    // At the very bottom the last entries can't reach the line, so the last one counts.
    const atEnd = window.scrollY > 0 && window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 2;
    for (const spot of spots) {
      if (isFolded(spot.el)) continue;
      if (!atEnd && spot.el.getBoundingClientRect().top > READING_LINE) break;
      now = spot;
    }
    if (now === current) return;
    for (const spot of [current, now]) {
      spot?.link.classList.toggle("is-active", spot === now);
      spot?.mlink?.classList.toggle("is-active", spot === now);
    }
    current = now;
    if (now) keepInView(now.link);
  };
  // The floating button sits on top of the text, so it steps aside while the reader moves
  // down the page and comes back as soon as they scroll up.
  let lastY = window.scrollY;
  const stepAside = () => {
    const y = window.scrollY;
    if (Math.abs(y - lastY) < 8) return;
    tocFab.classList.toggle("is-away", y > lastY && y > 120);
    lastY = y;
  };
  let queued = false;
  const queue = () => {
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => {
      queued = false;
      mark();
      stepAside();
    });
  };
  window.addEventListener("scroll", queue, { passive: true });
  window.addEventListener("resize", queue, { passive: true });
  new ResizeObserver(queue).observe($(".article-content")); // images, formulas and toggles move headings
  mark();

  document.addEventListener("click", (e) => {
    const hash = e.target.closest?.('a[href^="#"]')?.getAttribute("href");
    if (hash?.length > 1) openTogglesAround(document.getElementById(decodeURIComponent(hash.slice(1))));
  });
};

// Floating "jump to comments" button: appears once you scroll down, hides when comments are in view.
const initJumpToComments = () => {
  const btn = $("[data-jump-comments]");
  const target = document.getElementById("comments");
  if (!btn || !target) return;

  const update = () => {
    const commentsReached = target.getBoundingClientRect().top < window.innerHeight * 0.85;
    const show = window.scrollY > 320 && !commentsReached;
    btn.toggleAttribute("hidden", !show);
  };
  window.addEventListener("scroll", update, { passive: true });
  window.addEventListener("resize", update, { passive: true });
  update();
};

// Number display equations (1),(2)… down the right margin. Inline math is untouched.
// An equation the author numbered with \tag{…} keeps that number: the text refers to it,
// and KaTeX pins its own tag over the formula on narrow screens.
const numberEquations = (scope) => {
  const el = scope || $(".article-content");
  if (!el) return;
  let n = 0;
  el.querySelectorAll(".katex-display").forEach((eq) => {
    if (eq.querySelector(".eq-number")) return; // idempotent
    n += 1;
    const tag = document.createElement("span");
    tag.className = "eq-number";
    const own = eq.querySelector(".katex-html > .tag");
    tag.textContent = own?.textContent.replace(/[\s\u200b]/g, "") || `(${n})`;
    own?.remove();
    eq.appendChild(tag);
  });
};

// Number figures that carry a caption ("그림 N." into the <figcaption>). Uncaptioned
// images (most screenshots) are left as-is, following the usual scholarly convention.
const numberFigures = () => {
  const content = $(".article-content");
  if (!content) return;
  let n = 0;
  content.querySelectorAll("figure").forEach((fig) => {
    const cap = fig.querySelector("figcaption");
    if (!cap || cap.querySelector(".fig-number")) return;
    n += 1;
    const tag = document.createElement("span");
    tag.className = "fig-number";
    tag.textContent = `그림 ${n}.`;
    cap.prepend(tag, document.createTextNode(" "));
  });
};

// An inline formula that can't break may be wider than a phone screen, which made the
// whole page slide sideways. Let just that formula scroll instead.
const containWideInlineMath = (el) => {
  const inline = [...el.querySelectorAll(".katex")].filter((m) => !m.parentElement.closest(".katex-display"));
  inline.forEach((math) => math.classList.remove("is-wide"));
  const wide = inline.filter((math) => {
    const column = math.closest("p, li, td, th, h2, h3, h4, h5, blockquote, summary, .callout-body") || el;
    const right = column.getBoundingClientRect().right + 1;
    return [...math.querySelectorAll(".katex-html > .base")].some((b) => b.getBoundingClientRect().right > right);
  });
  wide.forEach((math) => math.classList.add("is-wide"));
};

const typesetMath = () => {
  const el = $(".article-content");
  if (!el) return;
  // The TOC copies each heading's raw text, so its \(…\) needs typesetting as well.
  const targets = [el, ...document.querySelectorAll("[data-article-side] a, .toc-drawer-links a")];
  // Posts without formulas don't load KaTeX at all (gen-post-pages.mjs).
  if (!targets.some((target) => /\\[([]/.test(target.textContent))) return;
  const run = () => {
    targets.forEach((target) =>
      window.renderMathInElement?.(target, {
        delimiters: [
          { left: "\\[", right: "\\]", display: true },
          { left: "$$", right: "$$", display: false }, // typed as text in Notion, mid-sentence
          { left: "\\(", right: "\\)", display: false },
        ],
        throwOnError: false,
        // KaTeX can't hang an index on a bare space: "\\!_{6}" → "\\!{}_{6}", which looks the same.
        preProcess: (tex) => tex.replace(/(\\[!,;:])\s*([_^])/g, "$1{}$2"),
      }),
    );
    numberEquations(el);
    containWideInlineMath(el);
    // Formulas get wider once KaTeX's own fonts arrive, so measure again then.
    document.fonts?.ready.then(() => containWideInlineMath(el));
    // And when the text reflows: phone rotated, font size changed, a toggle opened.
    let queued = 0;
    new ResizeObserver(() => {
      cancelAnimationFrame(queued);
      queued = requestAnimationFrame(() => containWideInlineMath(el));
    }).observe(el);
  };
  if (window.renderMathInElement) return run();
  let tries = 0;
  const timer = setInterval(() => {
    if (window.renderMathInElement || tries++ > 60) {
      clearInterval(timer);
      run();
    }
  }, 50);
};

const highlightCode = () => {
  const blocks = [...document.querySelectorAll(".article-content pre code")];
  if (!blocks.length) return;
  const run = () => {
    if (!window.hljs) return;
    blocks.forEach((code) => {
      const lang = code.closest("pre")?.getAttribute("data-lang");
      if (lang && !/\blanguage-/.test(code.className)) code.classList.add(`language-${lang}`);
      try {
        window.hljs.highlightElement(code);
      } catch {
        /* unknown language — leave as plain */
      }
    });
  };
  if (window.hljs) return run();
  let tries = 0;
  const timer = setInterval(() => {
    if (window.hljs || tries++ > 60) {
      clearInterval(timer);
      run();
    }
  }, 50);
};

// Wrap each code block in a window-chrome card: header (traffic-light dots +
// language label + copy button) and a line-number gutter.
const decorateCodeBlocks = () => {
  document.querySelectorAll(".article-content pre").forEach((pre) => {
    if (pre.closest(".code-block")) return; // already decorated
    const code = pre.querySelector("code");
    if (!code) return;

    const lang = (pre.dataset.lang || "code").toUpperCase();
    const lineCount = Math.max(1, code.textContent.replace(/\n+$/, "").split("\n").length);

    const block = document.createElement("div");
    block.className = "code-block";

    const head = document.createElement("div");
    head.className = "code-head";
    head.innerHTML = `<span class="code-lang">${lang}</span>`;

    const copy = document.createElement("button");
    copy.type = "button";
    copy.className = "copy-btn";
    copy.textContent = "복사";
    copy.addEventListener("click", async () => {
      try {
        await navigator.clipboard.writeText(code.textContent);
        copy.textContent = "복사됨";
      } catch {
        copy.textContent = "실패";
      }
      setTimeout(() => (copy.textContent = "복사"), 1500);
    });
    head.appendChild(copy);

    const gutter = document.createElement("span");
    gutter.className = "code-gutter";
    gutter.setAttribute("aria-hidden", "true");
    gutter.textContent = Array.from({ length: lineCount }, (_, i) => i + 1).join("\n");

    const scroll = document.createElement("div");
    scroll.className = "code-scroll";
    scroll.tabIndex = 0; // long lines can be scrolled with the arrow keys
    scroll.setAttribute("role", "group");
    scroll.setAttribute("aria-label", "코드");

    pre.replaceWith(block);
    scroll.append(gutter, pre);
    block.append(head, scroll);
  });
};

// Clickable "#" anchor on headings that also copies the section link.
const addHeadingAnchors = () => {
  document
    .querySelectorAll(".article-content h2[id], .article-content h3[id], .article-content h4[id], .article-content h5[id]")
    .forEach((h) => {
    if (h.querySelector(".heading-anchor")) return;
    const a = document.createElement("a");
    a.className = "heading-anchor";
    a.href = `#${h.id}`;
    a.textContent = "#";
    a.setAttribute("aria-label", "이 섹션 링크 복사");
    a.addEventListener("click", () => {
      const url = `${location.origin}${location.pathname}${location.search}#${h.id}`;
      navigator.clipboard?.writeText(url).catch(() => {});
    });
    h.appendChild(a);
  });
};

// Footnotes: when the body contains footnote references (<sup><a href="#...">) or a
// footnotes list, jumping smooth-scrolls and briefly highlights the target. Dormant
// when a post has no footnotes.
const initFootnotes = () => {
  const content = $(".article-content");
  if (!content) return;
  content.querySelectorAll("sup a[href^='#'], a.footnote-ref[href^='#']").forEach((a) => a.classList.add("fn-ref"));
  content.addEventListener("click", (e) => {
    const a = e.target.closest("a[href^='#']");
    if (!a) return;
    const isFn = a.matches("sup a, .fn-ref") || a.closest(".footnotes, ol[id^='fn'], [data-footnotes]");
    if (!isFn) return;
    const target = document.getElementById(decodeURIComponent(a.getAttribute("href").slice(1)));
    if (!target || !content.contains(target)) return;
    e.preventDefault();
    history.replaceState(null, "", a.getAttribute("href"));
    target.scrollIntoView({ behavior: "smooth", block: "center" });
    target.classList.add("fn-flash");
    setTimeout(() => target.classList.remove("fn-flash"), 1200);
  });
};

// In-article search: highlight matches inside the post body and cycle with Enter.
// Lives at the top of the TOC sidebar (only shown when the TOC is present).
const initArticleSearch = () => {
  const side = $("[data-article-side]");
  const content = $(".article-content");
  if (!side || side.hidden || !content) return;

  const box = document.createElement("div");
  box.className = "toc-search";
  box.innerHTML =
    '<input type="search" placeholder="이 글에서 검색" aria-label="이 글에서 검색" /><span class="toc-search-count" aria-live="polite" hidden></span>';
  side.insertBefore(box, side.firstChild);
  const input = box.querySelector("input");
  const countEl = box.querySelector(".toc-search-count");
  let hits = [];
  let idx = -1;

  const clear = () => {
    content.querySelectorAll("mark.search-hit").forEach((m) => m.replaceWith(document.createTextNode(m.textContent)));
    content.normalize();
    hits = [];
    idx = -1;
    countEl.hidden = true;
  };

  const focusHit = () => {
    hits.forEach((h, i) => h.classList.toggle("current", i === idx));
    hits[idx]?.scrollIntoView({ behavior: "smooth", block: "center" });
    countEl.textContent = `${idx + 1}/${hits.length}`;
  };

  const run = (q) => {
    clear();
    if (q.length < 2) return;
    const re = new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "gi");
    const walker = document.createTreeWalker(content, NodeFilter.SHOW_TEXT, {
      acceptNode: (n) => {
        if (!n.nodeValue.trim() || n.parentElement.closest("pre, code, .code-block, script, style, mark")) {
          return NodeFilter.FILTER_REJECT;
        }
        // A global regex keeps lastIndex between .test() calls, which silently
        // skips matches — reset it before every probe.
        re.lastIndex = 0;
        return re.test(n.nodeValue) ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT;
      },
    });
    const nodes = [];
    let node;
    while ((node = walker.nextNode())) nodes.push(node);
    nodes.forEach((n) => {
      const frag = document.createDocumentFragment();
      const s = n.nodeValue;
      let last = 0;
      let m;
      re.lastIndex = 0;
      while ((m = re.exec(s))) {
        frag.append(document.createTextNode(s.slice(last, m.index)));
        const mark = document.createElement("mark");
        mark.className = "search-hit";
        mark.textContent = m[0];
        frag.append(mark);
        last = m.index + m[0].length;
        if (m.index === re.lastIndex) re.lastIndex += 1;
      }
      frag.append(document.createTextNode(s.slice(last)));
      n.replaceWith(frag);
    });
    hits = [...content.querySelectorAll("mark.search-hit")];
    countEl.hidden = false;
    if (hits.length) {
      idx = 0;
      focusHit();
    } else {
      countEl.textContent = "0건";
    }
  };

  let timer;
  input.addEventListener("input", () => {
    clearTimeout(timer);
    timer = setTimeout(() => run(input.value.trim()), 200);
  });
  input.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && hits.length) {
      e.preventDefault();
      idx = (idx + (e.shiftKey ? -1 : 1) + hits.length) % hits.length;
      focusHit();
    } else if (e.key === "Escape") {
      input.value = "";
      clear();
    }
  });
};

// Click article images to view them full-screen.
const initLightbox = () => {
  const imgs = document.querySelectorAll(".article-content img");
  if (!imgs.length) return;
  let overlay = $(".lightbox");
  if (!overlay) {
    overlay = document.createElement("div");
    overlay.className = "lightbox";
    overlay.innerHTML = '<img alt="" />';
    overlay.tabIndex = -1;
    overlay.setAttribute("role", "dialog");
    overlay.setAttribute("aria-modal", "true");
    overlay.setAttribute("aria-label", "크게 본 그림");
    document.body.appendChild(overlay);
  }
  const big = overlay.querySelector("img");
  let wanted = "";
  let opener = null;
  const close = () => {
    if (!overlay.classList.contains("is-open")) return;
    overlay.classList.remove("is-open");
    opener?.focus({ preventScroll: true });
  };
  overlay.addEventListener("click", close);
  overlay.addEventListener("keydown", (e) => {
    if (!["Escape", "Enter", " ", "Tab"].includes(e.key)) return;
    e.preventDefault(); // Tab: the page behind is covered
    if (e.key !== "Tab") close();
  });
  imgs.forEach((img) => {
    img.classList.add("zoomable");
    // Reachable without a mouse: Tab to the image, Enter to enlarge, Esc to go back.
    img.tabIndex = 0;
    img.setAttribute("role", "button");
    img.setAttribute("aria-label", `${img.alt || "그림"}, 크게 보기`);
    img.addEventListener("keydown", (e) => {
      if (e.key !== "Enter" && e.key !== " ") return;
      e.preventDefault();
      img.click();
    });
    img.addEventListener("click", () => {
      opener = img;
      big.src = wanted = img.currentSrc || img.src;
      big.alt = img.alt;
      overlay.classList.add("is-open");
      overlay.focus({ preventScroll: true });
      // The page shows a screen-sized copy (scripts/shrink-images.mjs); swap in the
      // original once it has arrived, unless another image was opened meanwhile.
      const full = img.dataset.full;
      if (!full) return;
      const original = new Image();
      wanted = original.src = full;
      original.onload = () => {
        if (wanted === full) big.src = full;
      };
    });
  });
};

// Render ```mermaid code blocks as diagrams (loaded from CDN on demand).
// Sources are kept so diagrams re-render in the matching theme on toggle.
const initMermaid = () => {
  const blocks = [...document.querySelectorAll('.article-content pre[data-lang="mermaid"]')];
  if (!blocks.length) return;
  const diagrams = blocks.map((pre) => {
    const div = document.createElement("div");
    div.className = "mermaid";
    div.textContent = (pre.querySelector("code") || pre).textContent;
    pre.replaceWith(div);
    return { el: div, src: div.textContent };
  });
  const render = () => {
    if (!window.mermaid) return;
    const theme = document.documentElement.dataset.theme === "dark" ? "dark" : "default";
    try {
      window.mermaid.initialize({ startOnLoad: false, theme, securityLevel: "strict" });
      window.mermaid.run({ nodes: diagrams.map((d) => d.el) });
    } catch {
      /* leave source as-is on error */
    }
  };
  window.addEventListener("themechange", () => {
    // mermaid.run consumes the source, so rebuild each node from the kept source.
    diagrams.forEach((d) => {
      const fresh = document.createElement("div");
      fresh.className = "mermaid";
      fresh.textContent = d.src;
      d.el.replaceWith(fresh);
      d.el = fresh;
    });
    render();
  });
  if (window.mermaid) return render();
  const s = document.createElement("script");
  s.type = "module";
  s.textContent =
    'import mermaid from "https://cdn.jsdelivr.net/npm/mermaid@11/dist/mermaid.esm.min.mjs"; window.mermaid = mermaid; window.dispatchEvent(new Event("mermaid-ready"));';
  window.addEventListener("mermaid-ready", render, { once: true });
  document.head.appendChild(s);
};

// Top scroll-progress bar.
const initReadProgress = () => {
  const bar = $("[data-read-progress]");
  if (!bar) return;
  const update = () => {
    const el = document.documentElement;
    const max = el.scrollHeight - el.clientHeight;
    bar.style.width = `${max > 0 ? Math.min(100, (window.scrollY / max) * 100) : 0}%`;
  };
  window.addEventListener("scroll", update, { passive: true });
  window.addEventListener("resize", update, { passive: true });
  update();
};

// Back-to-top button (appears once scrolled down).
const initBackToTop = () => {
  const btn = $("[data-back-to-top]");
  if (!btn) return;
  btn.addEventListener("click", () => window.scrollTo({ top: 0, behavior: "smooth" }));
  const update = () => btn.toggleAttribute("hidden", window.scrollY < 600);
  window.addEventListener("scroll", update, { passive: true });
  update();
};

// Per-post SEO/social meta (works for crawlers that run JS, e.g. Google).
const setMeta = (post) => {
  const desc = (post.summary || "AI, Robotics, Systems 공부 기록").slice(0, 200);
  const url = postUrl(post);
  const img = shareCard(post);
  const upsert = (selector, make, attr, value) => {
    let el = document.head.querySelector(selector);
    if (!el) { el = make(); document.head.appendChild(el); }
    el.setAttribute(attr, value);
  };
  const meta = (prop) => () => { const m = document.createElement("meta"); m.setAttribute("property", prop); return m; };
  upsert('meta[name="description"]', () => { const m = document.createElement("meta"); m.name = "description"; return m; }, "content", desc);
  upsert('meta[property="og:title"]', meta("og:title"), "content", post.title);
  upsert('meta[property="og:description"]', meta("og:description"), "content", desc);
  upsert('meta[property="og:url"]', meta("og:url"), "content", url);
  upsert('meta[property="og:image"]', meta("og:image"), "content", img);
  upsert('link[rel="canonical"]', () => { const l = document.createElement("link"); l.rel = "canonical"; return l; }, "href", url);
};

// Share bar: copy link, X, LinkedIn (URL-based) + optional KakaoTalk (needs KAKAO_KEY).
const initShare = (post) => {
  const bar = $("[data-share]");
  if (!bar) return;
  const url = postUrl(post);
  const title = post.title || "Woojae Joo";

  const x = bar.querySelector("[data-share-x]");
  if (x) x.href = `https://twitter.com/intent/tweet?text=${encodeURIComponent(title)}&url=${encodeURIComponent(url)}`;
  const li = bar.querySelector("[data-share-li]");
  if (li) li.href = `https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(url)}`;

  const copy = bar.querySelector("[data-share-copy]");
  if (copy)
    copy.addEventListener("click", async () => {
      try {
        await navigator.clipboard.writeText(url);
        copy.textContent = "복사됨";
      } catch {
        copy.textContent = "복사 실패";
      }
      setTimeout(() => (copy.textContent = "링크 복사"), 1500);
    });

  initKakaoShare(bar, { url, title, desc: (post.summary || "").slice(0, 100), image: shareCard(post) });
};

// "Cite" button → modal with BibTeX + APA citations for this post.
const initCite = (post) => {
  const btn = document.querySelector("[data-share-cite]");
  if (!btn) return;
  const url = postUrl(post);
  const title = (post.title || "Woojae Joo").replace(/\s+/g, " ").trim();
  const year = new Date(post.created || post.updated || Date.now()).getFullYear();
  const today = new Date().toISOString().slice(0, 10);
  // BibTeX key: the latin/digit part of the slug; Korean-only slugs fall back to the
  // page id so different posts never share the same citation key.
  const key = (
    (post.slug || "").normalize("NFC").replace(/[^a-zA-Z0-9]+/g, "-").replace(/^-+|-+$/g, "") ||
    (post.id || "post").replace(/-/g, "").slice(0, 8)
  ).toLowerCase();
  const bibtex = `@online{joo${year}_${key},
  author  = {Joo, Woojae},
  title   = {${title}},
  year    = {${year}},
  url     = {${url}},
  urldate = {${today}},
  note    = {Tech Blog}
}`;
  const apa = `Woojae Joo. (${year}). ${title}. — Tech Blog   ${url}`;

  let overlay = null;
  const close = () => overlay && (overlay.hidden = true);
  const build = () => {
    overlay = document.createElement("div");
    overlay.className = "cite-modal";
    overlay.hidden = true;
    overlay.innerHTML = `
      <div class="cite-backdrop" data-cite-close></div>
      <div class="cite-panel" role="dialog" aria-modal="true" aria-label="이 글 인용">
        <div class="cite-head"><strong>이 글 인용</strong><button type="button" class="cite-x" data-cite-close aria-label="닫기">✕</button></div>
        <div class="cite-block">
          <div class="cite-row"><span>BibTeX</span><button type="button" class="cite-copy" data-cite="bibtex">복사</button></div>
          <pre data-cite-bibtex></pre>
        </div>
        <div class="cite-block">
          <div class="cite-row"><span>Citation</span><button type="button" class="cite-copy" data-cite="apa">복사</button></div>
          <pre data-cite-apa></pre>
        </div>
      </div>`;
    document.body.appendChild(overlay);
    overlay.querySelector("[data-cite-bibtex]").textContent = bibtex;
    overlay.querySelector("[data-cite-apa]").textContent = apa;
    overlay.querySelectorAll("[data-cite-close]").forEach((el) => el.addEventListener("click", close));
    overlay.querySelectorAll("[data-cite]").forEach((b) =>
      b.addEventListener("click", async () => {
        try {
          await navigator.clipboard.writeText(b.dataset.cite === "bibtex" ? bibtex : apa);
          b.textContent = "복사됨";
        } catch {
          b.textContent = "실패";
        }
        setTimeout(() => (b.textContent = "복사"), 1500);
      }),
    );
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && overlay && !overlay.hidden) close();
    });
  };
  btn.addEventListener("click", () => {
    if (!overlay) build();
    overlay.hidden = false;
  });
};

const initKakaoShare = (bar, payload) => {
  const btn = bar.querySelector("[data-share-kakao]");
  if (!btn || !KAKAO_KEY) return; // no key → button stays hidden
  const ready = () => {
    if (!window.Kakao) return;
    if (!window.Kakao.isInitialized()) window.Kakao.init(KAKAO_KEY);
    btn.hidden = false;
    btn.addEventListener("click", () => {
      window.Kakao.Share.sendDefault({
        objectType: "feed",
        content: {
          title: payload.title,
          description: payload.desc,
          imageUrl: payload.image,
          link: { mobileWebUrl: payload.url, webUrl: payload.url },
        },
      });
    });
  };
  if (window.Kakao) return ready();
  // Only readers who get near the end of the post need Kakao's script.
  const near = new IntersectionObserver(
    (entries) => {
      if (!entries.some((e) => e.isIntersecting)) return;
      near.disconnect();
      const s = document.createElement("script");
      s.src = "https://t1.kakaocdn.net/kakao_js_sdk/2.7.2/kakao.min.js";
      s.onload = ready;
      document.head.appendChild(s);
    },
    { rootMargin: "1200px" },
  );
  near.observe(bar);
};

// "조회 N" view count (requires VIEW_COUNTER_URL). Counts once per browser session per post.
const initViewCount = (post) => {
  if (!VIEW_COUNTER_URL) return;
  const facts = $(".meta-facts");
  if (!facts) return;
  const slug = (post.slug || "").normalize("NFC");
  const key = `viewed:${slug}`;
  const hit = sessionStorage.getItem(key) ? "0" : "1";
  fetch(`${VIEW_COUNTER_URL}?slug=${encodeURIComponent(slug)}&hit=${hit}`)
    .then((r) => r.json())
    .then((d) => {
      if (typeof d.count !== "number") return;
      const span = document.createElement("span");
      span.textContent = `조회 ${d.count.toLocaleString()}`;
      facts.append(span);
      if (hit === "1") sessionStorage.setItem(key, "1");
    })
    .catch(() => {});
};

// Reading font-size preference (작게/보통/크게), persisted in localStorage.
const initReadingSize = () => {
  const group = $(".reading-size");
  if (!group) return;
  const apply = (size) => {
    document.documentElement.dataset.reading = size;
    localStorage.setItem("reading", size);
    group.querySelectorAll("button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.readingSize === size)));
  };
  apply(localStorage.getItem("reading") || "md");
  group.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-reading-size]");
    if (btn) apply(btn.dataset.readingSize);
  });
};

// Related posts + previous/next navigation at the end of a post.
const renderPostNav = (post, all) => {
  const main = $(".article-shell");
  const comments = document.getElementById("comments");
  if (!main || !Array.isArray(all) || !all.length) return;

  const byCreated = [...all].sort((a, b) => new Date(b.created || b.updated) - new Date(a.created || a.updated));
  const i = byCreated.findIndex((p) => p.id === post.id);
  const newer = i > 0 ? byCreated[i - 1] : null;
  const older = i >= 0 && i < byCreated.length - 1 ? byCreated[i + 1] : null;

  // The previous/next links sit right below, so those two posts are not repeated here.
  // Chosen when the pages are generated (scripts/lib/related.mjs), as positions in this list.
  const related = (post.related || []).map((at) => all[at]).filter(Boolean);

  const href = (p) => `/posts/${encodeURIComponent((p.slug || "").normalize("NFC"))}/`;
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

  const relatedHtml = related.length
    ? `<h2 class="post-nav-title">관련 글</h2>
       <ul class="related-list">
         ${related
           .map(
             (p) =>
               `<li><a href="${href(p)}"><span class="related-cat">${esc(p.category || "Notes")}</span><span class="related-title">${esc(p.title)}</span></a></li>`,
           )
           .join("")}
       </ul>`
    : "";
  const prevNext =
    newer || older
      ? `<div class="post-nav-links">
           ${older ? `<a class="post-nav-link" href="${href(older)}"><span>← 이전 글</span><strong>${esc(older.title)}</strong></a>` : "<span></span>"}
           ${newer ? `<a class="post-nav-link next" href="${href(newer)}"><span>다음 글 →</span><strong>${esc(newer.title)}</strong></a>` : "<span></span>"}
         </div>`
      : "";

  if (!relatedHtml && !prevNext) return;
  const section = document.createElement("section");
  section.className = "post-nav";
  section.innerHTML = relatedHtml + prevNext;
  // Comments first, then post recommendations below them.
  if (comments && comments.parentNode === main) comments.after(section);
  else main.appendChild(section);
};

// Series box: if this post belongs to a Notion "Series", show the ordered list of parts.
const renderSeries = (post, all) => {
  if (!post.series || !Array.isArray(all)) return;
  const parts = all
    .filter((p) => p.series === post.series)
    .sort((a, b) => (a.seriesOrder ?? 1e9) - (b.seriesOrder ?? 1e9) || new Date(a.created) - new Date(b.created));
  if (parts.length < 2) return;

  const idx = parts.findIndex((p) => p.id === post.id);
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const href = (p) => `/posts/${encodeURIComponent((p.slug || "").normalize("NFC"))}/`;
  const items = parts
    .map((p, i) => {
      const cur = p.id === post.id;
      const inner = `<span class="series-num">${i + 1}</span><span class="series-item-title">${esc(p.title)}</span>`;
      return `<li class="${cur ? "is-current" : ""}">${cur ? inner : `<a href="${href(p)}">${inner}</a>`}</li>`;
    })
    .join("");

  const box = document.createElement("details");
  box.className = "series-box";
  box.open = true;
  box.innerHTML = `<summary><span class="series-label">${esc(post.series)}</span><span class="series-progress">${idx + 1} / ${parts.length}</span></summary><ol class="series-list">${items}</ol>`;
  const content = $(".article-content");
  if (content) content.parentNode.insertBefore(box, content);
};

const renderPost = (post) => {
  document.title = `${post.title} — Woojae Joo`;
  setMeta(post);
  const article = $("[data-article]");
  // If the static page was prerendered by scripts/gen-post-pages.mjs (data-prerendered),
  // the article DOM is already in place — skip the innerHTML overwrite and just hydrate by
  // attaching interactive behaviors below. Otherwise (e.g. the /post.html?slug= SPA route)
  // build the article from the JSON.
  if (!article.hasAttribute("data-prerendered")) {
    // Asset paths in the body are relative ("assets/…"); make them root-absolute so they
    // resolve from the nested /posts/<slug>/ URL (not just the root post.html SPA route).
    const articleHtml = (post.html || "")
      .normalize("NFC")
      .replace(/(src|href)="assets\//g, '$1="/assets/')
      .replace(/(src|href)="\.\//g, '$1="/');
    const body = post.html
      ? `<div class="article-content">${articleHtml}</div>`
      : `<div class="article-content"><p>${escapeHtml(post.summary || "아직 본문이 동기화되지 않은 글입니다. 노션에서 내용을 채우면 여기에 표시됩니다.")}</p></div>`;

    const created = formatDate(post.created);
    const updated = formatDate(post.updated);
    const dateMeta =
      created && updated && created !== updated
        ? `<span>작성 ${created}</span><span>수정 ${updated}</span>`
        : `<span>작성 ${created || updated}</span>`;

    article.innerHTML = `
      <nav class="breadcrumb" aria-label="breadcrumb">
        <a href="/">홈</a>
        <span class="bc-sep" aria-hidden="true">›</span>
        <a href="/topics/${topicSlug(post.category || "Notes")}/">${escapeHtml(post.category || "Notes")}</a>
      </nav>
      <h1>${escapeHtml(post.title)}</h1>
      <div class="article-meta">
        <div class="meta-facts">${(post.tags || [])
          .map((tag) => `<a class="meta-tag" href="/index.html?tag=${encodeURIComponent(tag)}">#${escapeHtml(tag)}</a>`)
          .join("")}${dateMeta}</div>
        <span class="reading-size" role="group" aria-label="글자 크기">
          <button type="button" data-reading-size="sm" aria-label="작게" title="작게">가</button>
          <button type="button" data-reading-size="md" aria-label="보통" title="보통">가</button>
          <button type="button" data-reading-size="lg" aria-label="크게" title="크게">가</button>
        </span>
      </div>
      <hr class="article-divider" />
      ${body}
      <div class="share-bar" data-share>
        <span class="share-label">공유</span>
        <button type="button" class="share-btn" data-share-copy>링크 복사</button>
        <a class="share-btn share-x" data-share-x target="_blank" rel="noopener">X</a>
        <a class="share-btn share-li" data-share-li target="_blank" rel="noopener">LinkedIn</a>
        <button type="button" class="share-btn share-kakao" data-share-kakao hidden>카카오톡</button>
        <button type="button" class="share-btn share-cite" data-share-cite>인용</button>
      </div>`;
  }
  buildToc();
  initShare(post);
  initCite(post);
  initViewCount(post);
  initReadingSize();
  addHeadingAnchors();
  initMermaid();
  highlightCode();
  decorateCodeBlocks();
  initLightbox();
  initFootnotes();
  initArticleSearch();
  numberFigures();
  typesetMath();
};

// Absolute, NFC-normalized URL for a stored asset path (works from nested /posts/<slug>/ URLs).
const absAsset = (src) => {
  if (!src) return "";
  const s = src.normalize("NFC");
  return /^https?:/i.test(s) ? s : `/${s.replace(/^\/+/, "")}`;
};

// Author box at the end of the article (avatar + name + bio + profile links).
const renderAuthorBox = (about, profile) => {
  const article = $("[data-article]");
  if (!article) return;
  const shareBar = article.querySelector(".share-bar");
  const avatar = absAsset(about?.avatar);
  const p = profile || {};
  const links = [
    p.github ? `<a href="${p.github}" target="_blank" rel="noopener">GitHub</a>` : "",
    p.linkedin ? `<a href="${p.linkedin}" target="_blank" rel="noopener">LinkedIn</a>` : "",
    p.email ? `<a href="mailto:${p.email}">Email</a>` : "",
  ]
    .filter(Boolean)
    .join("");
  const box = document.createElement("div");
  box.className = "author-box";
  box.innerHTML = `
    ${avatar ? `<img class="author-avatar" src="${avatar}" alt="Woojae Joo" loading="lazy" />` : ""}
    <div class="author-info">
      <strong class="author-name">Woojae Joo</strong>
      <p class="author-bio">AI · Robotics · Systems를 공부하고 기록합니다.</p>
      ${links ? `<div class="author-links">${links}</div>` : ""}
    </div>`;
  if (shareBar) article.insertBefore(box, shareBar);
  else article.appendChild(box);
};

const renderMissing = () => {
  $("[data-article]").innerHTML = `
    <a class="back-link" href="/#posts">← 글 목록</a>
    <p class="eyebrow">Not found</p>
    <h1>글을 찾을 수 없습니다</h1>
    <p class="article-summary">주소가 바뀌었거나 아직 노션에서 동기화되지 않은 글입니다.</p>`;
};

// Giscus follows the theme toggle (assets/js/theme.js dispatches "themechange").
window.addEventListener("themechange", (e) => setGiscusTheme(e.detail?.theme));

// Hydration that works from the prerendered DOM alone — used when the post index
// can't be fetched (offline, JSON temporarily missing). The already-rendered
// article stays intact; only data-dependent extras (related posts, series,
// author box, share metadata) are skipped.
const hydratePrerendered = (slug) => {
  buildToc();
  initReadingSize();
  addHeadingAnchors();
  initMermaid();
  highlightCode();
  decorateCodeBlocks();
  initLightbox();
  initFootnotes();
  initArticleSearch();
  numberFigures();
  typesetMath();
  loadGiscus(slug);
  initJumpToComments();
  initReadProgress();
  initBackToTop();
};

// Arriving at /posts/…/#section: the browser scrolls there before the code boxes, formulas
// and fonts take their final size, which leaves the section too low or too high. Line it up
// again until the page has settled or the reader takes over.
const settleOnHash = () => {
  const arrival = performance.getEntriesByType("navigation")[0]?.type;
  if (location.hash.length < 2 || arrival !== "navigate") return; // back and reload keep their place
  let target = null;
  try {
    target = document.getElementById(decodeURIComponent(location.hash.slice(1)));
  } catch {
    // a malformed address: stay at the top
  }
  const content = $(".article-content");
  if (!target || !content?.contains(target)) return;
  openTogglesAround(target);
  const align = () => target.scrollIntoView({ behavior: "instant", block: "start" });
  const watch = new ResizeObserver(align);
  const stop = () => watch.disconnect();
  watch.observe(content);
  ["wheel", "touchstart", "pointerdown", "keydown"].forEach((type) =>
    window.addEventListener(type, stop, { once: true, passive: true }),
  );
  setTimeout(stop, 4000);
};

const init = async () => {
  // Slug from the static per-post page's <meta name="post-slug"> (pretty /posts/<slug>/ URLs),
  // falling back to ?slug= (the post.html SPA). Normalize to NFC so Korean slugs always match.
  const metaSlug = document.querySelector('meta[name="post-slug"]')?.content;
  const slug = (metaSlug || new URLSearchParams(location.search).get("slug") || "").normalize("NFC");
  const prerendered = $("[data-article]")?.hasAttribute("data-prerendered");
  try {
    // Prerendered pages only need the lightweight index; the SPA fallback needs
    // the full JSON because it builds the article body client-side.
    const response = await fetch(prerendered ? INDEX_URL : FULL_DATA_URL);
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const data = await response.json();
    window.__POSTS__ = data.posts || []; // shared with the ⌘K palette
    const p = data.profile;
    if (p) {
      if (p.github) document.querySelectorAll('[data-profile-link="github"]').forEach((a) => (a.href = p.github));
      if (p.linkedin) document.querySelectorAll('[data-profile-link="linkedin"]').forEach((a) => (a.href = p.linkedin));
      if (p.email) document.querySelectorAll('[data-profile-link="email"]').forEach((a) => (a.href = `mailto:${p.email}`));
    }
    const post = (data.posts || []).find((item) => (item.slug || "").normalize("NFC") === slug);
    if (post) {
      renderPost(post);
      renderAuthorBox(data.about, data.profile);
      renderSeries(post, data.posts);
      renderPostNav(post, data.posts);
      loadGiscus((post.slug || "").normalize("NFC"));
      initJumpToComments();
      initReadProgress();
      initBackToTop();
    } else if (prerendered) {
      // The page exists statically but the (possibly newer) index doesn't list the
      // slug — keep the prerendered content instead of replacing it with "not found".
      console.warn("Slug missing from index — keeping prerendered content");
      hydratePrerendered(slug);
    } else {
      renderMissing();
    }
  } catch (error) {
    if (prerendered) {
      console.warn("Failed to load post index — hydrating prerendered content only", error);
      hydratePrerendered(slug);
    } else {
      console.warn("Failed to load post", error);
      renderMissing();
    }
  }
  settleOnHash();
};

init();

if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => navigator.serviceWorker.register("/sw.js").catch(() => {}));
}
