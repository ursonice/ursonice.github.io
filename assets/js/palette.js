// Post search + jump, on every page: the header's search button, ⌘K / Ctrl+K, or "/".
// Reuses posts already loaded by main.js / post.js (window.__POSTS__), or fetches once on demand.
(() => {
  const DATA_URL = "/data/posts-index.json";
  const TEXT_URL = "/data/search-text.json"; // every post's whole body, by id
  let overlay = null;
  let input = null;
  let list = null;
  let status = null;
  let emptyEl = null;
  let results = [];
  let active = 0;
  let fetching = null; // shared promise → concurrent opens fire one fetch, not several
  let lastFocused = null;
  let bodies = null; // null until TEXT_URL has arrived
  let fetchingBodies = null;

  const esc = (s = "") =>
    String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const postUrl = (p) => `/posts/${encodeURIComponent((p.slug || "").normalize("NFC"))}/`;

  const data = async () => {
    if (Array.isArray(window.__POSTS__) && window.__POSTS__.length) return window.__POSTS__;
    fetching ??= fetch(DATA_URL)
      .then((r) => r.json())
      .then((d) => d.posts || [])
      .catch(() => {
        fetching = null; // allow a retry on the next open
        return [];
      });
    return fetching;
  };

  // The titles and summaries answer at once; the bodies join in when they have loaded.
  const loadBodies = () => {
    fetchingBodies ??= fetch(TEXT_URL)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`))))
      .catch(() => {
        fetchingBodies = null; // allow a retry on the next open
        return {};
      })
      .then((texts) => {
        bodies = texts;
        if (!overlay.hidden && input.value.trim()) render(input.value, results[active]?.id);
      });
  };

  const build = () => {
    overlay = document.createElement("div");
    overlay.className = "cmdk";
    overlay.hidden = true;
    overlay.innerHTML = `
      <div class="cmdk-backdrop" data-cmdk-close></div>
      <div class="cmdk-panel" role="dialog" aria-modal="true" aria-label="글 검색">
        <div class="cmdk-head">
          <input class="cmdk-input" type="text" placeholder="제목·내용·태그 검색…" aria-label="글 검색" autocomplete="off" enterkeyhint="go" role="combobox" aria-expanded="true" aria-autocomplete="list" aria-controls="cmdk-list" />
          <span class="cmdk-count" role="status"></span>
          <button class="cmdk-close" type="button" data-cmdk-close>닫기</button>
        </div>
        <ul class="cmdk-list" id="cmdk-list" role="listbox" aria-label="검색 결과"></ul>
        <div class="cmdk-empty" hidden>결과가 없습니다</div>
      </div>`;
    document.body.appendChild(overlay);
    input = overlay.querySelector(".cmdk-input");
    list = overlay.querySelector(".cmdk-list");
    emptyEl = overlay.querySelector(".cmdk-empty");
    status = overlay.querySelector(".cmdk-count");
    overlay.querySelectorAll("[data-cmdk-close]").forEach((el) => el.addEventListener("click", close));
    input.addEventListener("input", () => render(input.value));
    input.addEventListener("keydown", onKey);
    // Escape must close the palette even when focus left the input (e.g. after a
    // click on the list), or the overlay gets stuck open with body scroll locked.
    overlay.addEventListener("keydown", (e) => {
      if (e.key === "Escape") {
        e.preventDefault();
        close();
      }
      // Two stops, the field and 닫기: Tab must not wander into the page underneath.
      if (e.key === "Tab") {
        e.preventDefault();
        (document.activeElement === input ? overlay.querySelector(".cmdk-close") : input).focus();
      }
    });
  };

  const open = async () => {
    if (!overlay) build();
    lastFocused = document.activeElement;
    overlay.hidden = false;
    document.body.style.overflow = "hidden";
    input.value = "";
    // Focus before waiting for the data: iOS only raises the keyboard during the tap itself.
    input.focus();
    list.innerHTML = "";
    emptyEl.textContent = "불러오는 중…";
    emptyEl.hidden = false;
    loadBodies();
    await data();
    render(input.value); // may already hold what was typed while loading
  };

  const close = () => {
    if (overlay) overlay.hidden = true;
    document.body.style.overflow = "";
    if (lastFocused?.focus) lastFocused.focus();
  };

  // Where the words were found, when the title doesn't show it: "…앞 문장 [찾은 말] 뒤 문장…".
  const snippet = (p, words) => {
    const title = p.title.toLowerCase();
    const word = words.find((w) => !title.includes(w));
    if (!word) return "";
    for (const text of [p.summary, bodies?.[p.id] ?? p.plain]) {
      const at = (text || "").toLowerCase().indexOf(word);
      if (at < 0) continue;
      const from = Math.max(0, at - 28);
      const end = at + word.length;
      return `<span class="cmdk-item-text">${from ? "…" : ""}${esc(text.slice(from, at))}<mark>${esc(text.slice(at, end))}</mark>${esc(text.slice(end, end + 90))}</span>`;
    }
    return "";
  };

  // Every word has to appear somewhere in the post, in any order.
  const render = async (q, keep) => {
    const words = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
    const all = await data();
    // Posts with the words in the title come first. Every match is listed: this is the
    // site's only search.
    const inTitle = (p) => words.every((w) => p.title.toLowerCase().includes(w));
    const haystack = (p) =>
      [p.title, p.summary, p.category, ...(p.tags || []), bodies?.[p.id] ?? p.plain].join(" ").toLowerCase();
    results = words.length
      ? all
          .filter((p) => {
            const text = haystack(p);
            return words.every((w) => text.includes(w));
          })
          .sort((a, b) => inTitle(b) - inTitle(a))
      : all.slice(0, 8);
    list.innerHTML = results
      .map(
        (p, i) =>
          `<li class="cmdk-item" role="option" id="cmdk-${i}" data-i="${i}"><span class="cmdk-item-title">${esc(p.title)}</span><span class="cmdk-item-cat">${esc(p.category || "Notes")}</span>${words.length ? snippet(p, words) : ""}</li>`,
      )
      .join("");
    setActive(Math.max(0, results.findIndex((p) => p.id === keep)));
    status.textContent = words.length && results.length ? `${results.length}개` : "";
    emptyEl.textContent = bodies || !words.length ? "결과가 없습니다" : "본문에서 찾는 중…";
    emptyEl.hidden = results.length > 0;
    list.querySelectorAll(".cmdk-item").forEach((li) => {
      li.addEventListener("click", () => go(Number(li.dataset.i)));
      li.addEventListener("mousemove", () => setActive(Number(li.dataset.i)));
    });
  };

  const setActive = (i) => {
    active = i;
    list.querySelectorAll(".cmdk-item").forEach((li, idx) => {
      li.classList.toggle("is-active", idx === i);
      li.setAttribute("aria-selected", String(idx === i));
    });
    if (results.length) input.setAttribute("aria-activedescendant", `cmdk-${i}`);
    else input.removeAttribute("aria-activedescendant");
  };

  const go = (i) => {
    const p = results[i];
    if (p) location.href = postUrl(p);
  };

  const onKey = (e) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActive(Math.min(active + 1, results.length - 1));
      list.children[active]?.scrollIntoView({ block: "nearest" });
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive(Math.max(active - 1, 0));
      list.children[active]?.scrollIntoView({ block: "nearest" });
    } else if (e.key === "Enter") {
      e.preventDefault();
      go(active);
    } else if (e.key === "Escape") {
      e.preventDefault();
      close();
    }
  };

  document.addEventListener("keydown", (e) => {
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
      e.preventDefault();
      overlay && !overlay.hidden ? close() : open();
    }
  });

  document.querySelector("[data-open-search]")?.addEventListener("click", open); // 404 page

  // Without a button, search would be out of reach on phones and unknown to everyone else.
  const themeToggle = document.querySelector(".site-header [data-theme-toggle]");
  if (themeToggle) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "icon-button search-open";
    btn.title = "글 검색 ( / )";
    btn.setAttribute("aria-label", "글 검색");
    btn.setAttribute("aria-haspopup", "dialog");
    btn.innerHTML =
      '<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M16.2 16.2 20 20M18 11a7 7 0 1 1-14 0 7 7 0 0 1 14 0Z" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>';
    btn.addEventListener("click", open);
    themeToggle.before(btn);
  }
})();

// Prefetch post pages on hover → with View Transitions, navigation feels instant.
(() => {
  if (navigator.connection?.saveData) return;
  const seen = new Set();
  const isPost = (href) => {
    try {
      const u = new URL(href, location.href);
      if (u.origin !== location.origin) return false;
      if (!(u.pathname.startsWith("/posts/") || u.pathname === "/post.html")) return false;
      // Skip same-page links (e.g. heading anchors that only change the hash).
      return u.pathname !== location.pathname || u.search !== location.search;
    } catch {
      return false;
    }
  };
  document.addEventListener(
    "pointerover",
    (e) => {
      const a = e.target.closest?.("a[href]");
      if (!a || seen.has(a.href) || !isPost(a.href)) return;
      seen.add(a.href);
      const link = document.createElement("link");
      link.rel = "prefetch";
      link.href = a.href;
      document.head.appendChild(link);
    },
    { passive: true },
  );
})();

// Sliding liquid-glass nav indicator: one frosted capsule that glides between
// menu items on hover/focus and rests on the current item (Apple dock style).
(() => {
  const nav = document.querySelector(".site-nav");
  if (!nav) return;
  const links = Array.from(nav.querySelectorAll("a"));
  if (!links.length) return;

  const glass = document.createElement("span");
  glass.className = "nav-glass no-anim";
  glass.setAttribute("aria-hidden", "true");
  nav.insertBefore(glass, nav.firstChild);

  let activeLink = null;
  let mouseOver = false;

  const interacting = () => mouseOver || nav.contains(document.activeElement);

  const withoutAnim = (fn) => {
    glass.classList.add("no-anim");
    fn();
    void glass.offsetWidth; // flush layout so the next change animates
    glass.classList.remove("no-anim");
  };

  const placeAt = (link, animate) => {
    if (!link) return;
    const apply = () => {
      glass.style.width = link.offsetWidth + "px";
      glass.style.height = link.offsetHeight + "px";
      glass.style.transform = "translate(" + link.offsetLeft + "px," + link.offsetTop + "px)";
      glass.style.opacity = "1";
    };
    animate ? apply() : withoutAnim(apply);
  };

  const hide = (animate) => {
    const apply = () => {
      glass.style.opacity = "0";
    };
    animate ? apply() : withoutAnim(apply);
  };

  const restore = () => (activeLink ? placeAt(activeLink, true) : hide(true));

  const findActive = () => {
    const current = nav.querySelector("a[aria-current]");
    if (current) return current;
    const hash = location.hash;
    if (hash) {
      const match = links.find((a) => {
        try {
          return new URL(a.getAttribute("href"), location.href).hash === hash;
        } catch {
          return false;
        }
      });
      if (match) return match;
    }
    return null;
  };

  const syncActive = () => {
    const next = findActive();
    links.forEach((a) => a.classList.toggle("is-active", a === next));
    activeLink = next || null;
    if (!interacting()) restore();
  };

  links.forEach((link) => {
    link.addEventListener("mouseenter", () => placeAt(link, true));
    link.addEventListener("focus", () => placeAt(link, true));
  });

  nav.addEventListener("mouseenter", () => (mouseOver = true));
  nav.addEventListener("mouseleave", () => {
    mouseOver = false;
    restore();
  });
  nav.addEventListener("focusout", (e) => {
    if (!nav.contains(e.relatedTarget) && !mouseOver) restore();
  });

  window.addEventListener("hashchange", syncActive);

  let rt;
  window.addEventListener("resize", () => {
    clearTimeout(rt);
    rt = setTimeout(() => {
      if (!interacting()) (activeLink ? placeAt(activeLink, false) : hide(false));
    }, 120);
  });

  const init = () => {
    syncActive();
    if (activeLink) placeAt(activeLink, false);
  };
  if (document.readyState === "complete") init();
  else window.addEventListener("load", init);
  // Re-place once webfonts settle (they change link widths).
  if (document.fonts?.ready) {
    document.fonts.ready.then(() => {
      if (!interacting() && activeLink) placeAt(activeLink, false);
    });
  }
})();

// Keyboard shortcuts + a "?" help overlay (works on every page).
(() => {
  const isTyping = () => {
    const el = document.activeElement;
    return !!el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.isContentEditable);
  };

  let overlay = null;
  const close = () => overlay && (overlay.hidden = true);
  const rows = [
    ["⌘&nbsp;K", "검색 열기"],
    ["/", "검색 열기"],
    ["?", "이 도움말 열기"],
    ["T", "테마 전환 (라이트 / 다크)"],
    ["G&nbsp;H", "홈으로 이동"],
    ["Esc", "닫기"],
  ];
  const build = () => {
    overlay = document.createElement("div");
    overlay.className = "kbd-help";
    overlay.hidden = true;
    overlay.innerHTML = `
      <div class="kbd-backdrop" data-kbd-close></div>
      <div class="kbd-panel" role="dialog" aria-modal="true" aria-label="키보드 단축키">
        <div class="kbd-head"><strong>키보드 단축키</strong><button type="button" class="kbd-x" data-kbd-close aria-label="닫기">✕</button></div>
        <ul class="kbd-list">${rows.map(([k, d]) => `<li><kbd>${k}</kbd><span>${d}</span></li>`).join("")}</ul>
      </div>`;
    document.body.appendChild(overlay);
    overlay.querySelectorAll("[data-kbd-close]").forEach((el) => el.addEventListener("click", close));
  };
  const openHelp = () => {
    if (!overlay) build();
    overlay.hidden = false;
  };

  let gPending = 0;
  document.addEventListener("keydown", (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return; // leave ⌘K and OS shortcuts alone
    if (isTyping()) return;
    const k = e.key;
    if (k === "Escape") return close();
    if (k === "?") {
      e.preventDefault();
      return overlay && !overlay.hidden ? close() : openHelp();
    }
    if (k === "/") {
      e.preventDefault();
      return document.dispatchEvent(new KeyboardEvent("keydown", { key: "k", ctrlKey: true }));
    }
    if (k === "t" || k === "T") return document.querySelector("[data-theme-toggle]")?.click();
    if (k === "g" || k === "G") {
      gPending = Date.now();
      return;
    }
    if ((k === "h" || k === "H") && Date.now() - gPending < 700) {
      gPending = 0;
      location.href = "/";
    }
  });
})();

// Mobile menu: the nav is hidden on small screens (CSS), so inject a header button that
// opens it. It lives in the header on every page, which leaves the bottom-right corner to
// the post page's 목차(TOC) button.
(() => {
  const header = document.querySelector(".site-header");
  const nav = header?.querySelector(".site-nav");
  if (!header || !nav) return;

  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "icon-button nav-toggle";
  btn.setAttribute("aria-label", "메뉴 열기");
  btn.setAttribute("aria-expanded", "false");
  btn.innerHTML =
    '<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>';
  // Before the nav in the DOM so Tab goes from the button into the open menu; CSS `order`
  // places it visually at the right end, next to the theme toggle.
  header.insertBefore(btn, nav);

  const setOpen = (open) => {
    header.toggleAttribute("data-nav-open", open);
    btn.setAttribute("aria-expanded", String(open));
    btn.setAttribute("aria-label", open ? "메뉴 닫기" : "메뉴 열기");
  };

  btn.addEventListener("click", (e) => {
    e.stopPropagation();
    setOpen(!header.hasAttribute("data-nav-open"));
  });
  // Tapping a link, clicking outside, Escape, or growing past the breakpoint closes it.
  nav.addEventListener("click", (e) => {
    if (e.target.closest("a")) setOpen(false);
  });
  document.addEventListener("click", (e) => {
    if (!header.hasAttribute("data-nav-open")) return;
    if (!header.contains(e.target) || e.target.closest(".search-open")) setOpen(false);
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && header.hasAttribute("data-nav-open")) setOpen(false);
  });
  window.addEventListener("resize", () => {
    if (window.innerWidth > 900) setOpen(false);
  });
})();
