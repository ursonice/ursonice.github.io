// Archive page: all posts grouped by year, with the home page's topic filter. Uses the
// lightweight post index.
// Theme toggle / header scroll live in assets/js/theme.js.
const DATA_URL = "/data/posts-index.json";
const $ = (s) => document.querySelector(s);

const esc = (s = "") =>
  String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const postUrl = (p) => `/posts/${encodeURIComponent((p.slug || "").normalize("NFC"))}/`;
// Mirrors scripts/lib/shared.mjs topicSlug().
const topicSlug = (s) =>
  (s || "").toString().toLowerCase().normalize("NFC").replace(/[^a-z0-9가-힣]+/g, "-").replace(/^-+|-+$/g, "") || "topic";
const md = (v) => new Intl.DateTimeFormat("ko-KR", { month: "long", day: "numeric" }).format(new Date(v));

(async () => {
  let posts = [];
  try {
    const r = await fetch(DATA_URL);
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    posts = (await r.json()).posts || [];
  } catch (e) {
    console.warn("Failed to load posts", e);
    const el = $("[data-archive]");
    if (el) el.innerHTML = '<p class="empty-state">글 목록을 불러오지 못했습니다. 잠시 후 새로고침해 주세요.</p>';
    return;
  }
  window.__POSTS__ = posts; // shared with the ⌘K palette
  posts.sort((a, b) => new Date(b.created || b.updated) - new Date(a.created || a.updated));

  const counts = new Map();
  posts.forEach((p) => counts.set(p.category, (counts.get(p.category) || 0) + 1));
  const topics = [...counts].sort((a, b) => b[1] - a[1]);

  // The chosen topic lives in the address (?topic=kubernetes), so it survives going to a
  // post and back, and a filtered list can be linked to.
  const asked = new URLSearchParams(location.search).get("topic");
  let active = topics.find(([topic]) => topicSlug(topic) === asked)?.[0] ?? null;

  const filters = $("[data-filters]");
  filters.innerHTML = [["", `All ${posts.length}`], ...topics.map(([topic, n]) => [topic, `${topic} ${n}`])]
    .map(
      ([value, label]) =>
        `<button class="filter-button" type="button" data-filter="${esc(value)}" aria-pressed="${value === (active ?? "")}">${esc(label)}</button>`,
    )
    .join("");
  // On phones the filters are one sideways-scrolling line: keep the chosen one in view.
  const centre = (button) =>
    filters.scrollTo({ left: button.offsetLeft - (filters.clientWidth - button.offsetWidth) / 2 });

  const render = () => {
    const shown = active ? posts.filter((p) => p.category === active) : posts;
    const byYear = new Map();
    shown.forEach((p) => {
      const y = new Date(p.created || p.updated).getFullYear();
      if (!byYear.has(y)) byYear.set(y, []);
      byYear.get(y).push(p);
    });

    $("[data-count]").textContent = active ? `${shown.length} / ${posts.length}` : posts.length;
    $("[data-archive]").innerHTML = [...byYear.entries()]
      .map(
        ([year, items]) =>
          `<section class="archive-year"><h2>${year} <span>${items.length}</span></h2><ul>${items
            .map(
              (p) =>
                `<li><a href="${postUrl(p)}"><span class="archive-post-title">${esc(p.title)}</span>${
                  active ? "" : `<span class="archive-topic">${esc(p.category || "Notes")}</span>`
                }<span class="archive-date">${md(p.created || p.updated)}</span></a></li>`,
            )
            .join("")}</ul></section>`,
      )
      .join("");
  };

  filters.addEventListener("click", (e) => {
    const button = e.target.closest("[data-filter]");
    if (!button) return;
    active = button.dataset.filter || null;
    filters.querySelectorAll("[data-filter]").forEach((b) => b.setAttribute("aria-pressed", String(b === button)));
    centre(button);
    history.replaceState(null, "", active ? `?topic=${topicSlug(active)}` : location.pathname);
    render();
  });

  render();
  if (active) centre(filters.querySelector('[aria-pressed="true"]'));
})();
