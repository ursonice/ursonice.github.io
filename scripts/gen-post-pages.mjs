// Generates one static HTML page per post at posts/<slug>/index.html.
//
// Why: post.html is a single SPA that reads ?slug= and renders client-side, so every
// post shares the same static <head>. Link-preview scrapers (KakaoTalk, Slack, Facebook)
// don't run JS, so they only ever see that generic preview. These per-post static pages
// carry the correct per-post OG/Twitter tags in the static head, while post.js still
// renders the body (it reads the slug from <meta name="post-slug">).
//
// Run after the Notion sync (reads data/notion-posts.json). Safe to run locally too.

import { readFileSync, writeFileSync, mkdirSync, rmSync } from "node:fs";
import { SITE, esc, topicSlug, cleanSlug, fmtDateKo, THEME_BOOTSTRAP, ASSET_VER, assertPosts } from "./lib/shared.mjs";

import { ogCard } from "./lib/og.mjs";
import { readingMinutes } from "./lib/reading-time.mjs";
import { fillImageAlts } from "./lib/image-alt.mjs";
import { bodyLinkFixer } from "./lib/body-links.mjs";

const data = JSON.parse(readFileSync("data/notion-posts.json", "utf8"));
const posts = Array.isArray(data.posts) ? data.posts : [];
assertPosts(posts, "gen-post-pages"); // never rmSync the live pages over empty data

const fmtDate = fmtDateKo;
const fixLinks = bodyLinkFixer(posts);

// Prerendered article HTML — mirrors post.js renderPost so Google sees the full body in the
// STATIC /posts/<slug>/index.html instead of an empty JS-filled shell. (Without this, the page
// looks thin to crawlers, the homepage card outranks the post for the post's own queries, and
// "참조 페이지 없음" because the homepage's post-card links are also JS-rendered.)
const articleHtml = (post) => {
  const title = esc(post.title || "Woojae Joo");
  const cat = post.category || "Notes";
  const tagsHtml = (post.tags || [])
    .map((t) => `<a class="meta-tag" href="/index.html?tag=${encodeURIComponent(t)}">#${esc(t)}</a>`)
    .join("");
  const created = fmtDate(post.created);
  const updated = fmtDate(post.updated);
  const dateMeta =
    created && updated && created !== updated
      ? `<span>작성 ${esc(created)}</span><span>수정 ${esc(updated)}</span>`
      : `<span>작성 ${esc(created || updated)}</span>`;
  const bodyHtml = fillImageAlts(fixLinks(post.html), title)
    .normalize("NFC")
    .replace(/(src|href|data-full)="assets\//g, '$1="/assets/')
    .replace(/(src|href)="\.\//g, '$1="/');
  const body = post.html
    ? `<div class="article-content">${bodyHtml}</div>`
    : `<div class="article-content"><p>${esc(post.summary || "아직 본문이 동기화되지 않은 글입니다. 노션에서 내용을 채우면 여기에 표시됩니다.")}</p></div>`;
  return `
    <nav class="breadcrumb" aria-label="breadcrumb">
      <a href="/">홈</a>
      <span class="bc-sep" aria-hidden="true">›</span>
      <a href="/topics/${topicSlug(cat)}/">${esc(cat)}</a>
    </nav>
    <h1>${title}</h1>
    <div class="article-meta">
      <div class="meta-facts">${tagsHtml}<span>${readingMinutes(post.html)}분 분량</span>${dateMeta}</div>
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
};

// Reuse post.html's <body> verbatim (kept in sync automatically) with relative→absolute paths.
const postHtml = readFileSync("post.html", "utf8");
const bodyInner = (postHtml.match(/<body>([\s\S]*?)<\/body>/i)?.[1] || "")
  .replace(/(src|href)="assets\//g, '$1="/assets/')
  .replace(/(src|href)="\.\//g, '$1="/');

// KaTeX and highlight.js, taken from post.html so the versions can't drift apart, and only
// for the posts that have formulas or code.
const libTags = (host) => (postHtml.match(new RegExp(`^ *<(?:link|script)[^\\n]*${host}[^\\n]*\\n`, "gm")) || []).join("");
const KATEX = libTags("/npm/katex@");
const HIGHLIGHT = libTags("/libs/highlight.js/");
if (!KATEX || !HIGHLIGHT) throw new Error("gen-post-pages: KaTeX or highlight.js tags not found in post.html");
const libs = (html = "") => (/\\[([]/.test(html) ? KATEX : "") + (html.includes("<pre") ? HIGHLIGHT : "");

const head = (post, slug, url, img) => {
  const title = esc(post.title || "Woojae Joo");
  const desc = esc((post.summary || "AI, Robotics, Systems 공부 기록").slice(0, 200));
  const card = "summary_large_image";
  const published = post.created ? new Date(post.created).toISOString() : "";
  const modified = post.updated ? new Date(post.updated).toISOString() : published;
  const ld = JSON.stringify({
    "@context": "https://schema.org",
    "@type": "BlogPosting",
    headline: post.title || "Woojae Joo",
    description: (post.summary || "AI, Robotics, Systems 공부 기록").slice(0, 200),
    image: img,
    ...(published ? { datePublished: published } : {}),
    ...(modified ? { dateModified: modified } : {}),
    author: { "@type": "Person", name: "Woojae Joo", url: "https://github.com/ursonice" },
    publisher: { "@type": "Person", name: "Woojae Joo" },
    mainEntityOfPage: { "@type": "WebPage", "@id": url },
  }).replace(/</g, "\\u003c");
  const cat = post.category || "Notes";
  const bc = JSON.stringify({
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "홈", item: `${SITE}/` },
      { "@type": "ListItem", position: 2, name: cat, item: `${SITE}/topics/${topicSlug(cat)}/` },
      { "@type": "ListItem", position: 3, name: post.title || "글", item: url },
    ],
  }).replace(/</g, "\\u003c");
  return `<!DOCTYPE html>
<html lang="ko">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <meta name="theme-color" content="#fbfaf7" />
    ${THEME_BOOTSTRAP}

    <!-- Google Analytics (GA4) -->
    <script async src="https://www.googletagmanager.com/gtag/js?id=G-K7VKNXKJJ7"></script>
    <script>
      window.dataLayer = window.dataLayer || [];
      function gtag() { dataLayer.push(arguments); }
      gtag("js", new Date());
      gtag("config", "G-K7VKNXKJJ7");
    </script>

    <title>${title} — Woojae Joo</title>
    <meta name="post-slug" content="${esc(slug)}" />
    <meta name="description" content="${desc}" />
    <link rel="canonical" href="${esc(url)}" />
    <link rel="icon" href="/assets/images/favicon.svg" type="image/svg+xml" />
    <link rel="manifest" href="/manifest.json" />
    <link rel="alternate" type="application/rss+xml" title="Woojae Joo — Developer Note" href="/feed.xml" />

    <meta property="og:type" content="article" />
    <meta property="og:site_name" content="Woojae Joo — Developer Note" />
    <meta property="og:title" content="${title}" />
    <meta property="og:description" content="${desc}" />
    <meta property="og:url" content="${esc(url)}" />
    <meta property="og:image" content="${esc(img)}" />
    ${published ? `<meta property="article:published_time" content="${published}" />` : ""}
    ${modified ? `<meta property="article:modified_time" content="${modified}" />` : ""}
    <meta name="twitter:card" content="${card}" />
    <meta name="twitter:title" content="${title}" />
    <meta name="twitter:description" content="${desc}" />
    <meta name="twitter:image" content="${esc(img)}" />

    <script type="application/ld+json">${ld}</script>
    <script type="application/ld+json">${bc}</script>

    <link rel="preconnect" href="https://fonts.googleapis.com" />
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
    <link
      href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;650&family=JetBrains+Mono:wght@400;500&family=Newsreader:ital,opsz,wght@0,6..72,400..600;1,6..72,400..500&family=Noto+Serif+KR:wght@500..600&display=swap"
      rel="stylesheet"
    />
    <link rel="stylesheet" href="/assets/css/styles.css?v=${ASSET_VER.css}" />

${libs(post.html)}  </head>`;
};

// post.html's body contains an empty <article class="article" data-article>…loading…</article>
// shell. For each post we swap that shell for the prerendered article so the static HTML
// carries the full content (post.js hydrates rather than re-rendering).
const ARTICLE_SHELL_RE = /<article class="article" data-article>[\s\S]*?<\/article>/;

// Prepare the cards before clearing stale posts so we can reuse existing PNGs.
const pages = [];
for (const post of posts) {
  const slug = cleanSlug(post.slug || "");
  if (!slug || slug === "." || slug === "..") continue;
  const url = `${SITE}/posts/${encodeURIComponent(slug)}/`;
  pages.push({ post, slug, url, ...await ogCard(post, `posts/${slug}`, url) });
}
if (!pages.length) throw new Error("No valid post slugs");
rmSync("posts", { recursive: true, force: true });
for (const { post, slug, url, img, png } of pages) {
  const prerendered = `<article class="article" data-article data-prerendered>${articleHtml(post)}</article>`;
  // A function, because in a plain string "$&" or "$$" in a post would be read as a command.
  const bodyForPost = bodyInner.replace(ARTICLE_SHELL_RE, () => prerendered);
  mkdirSync(`posts/${slug}`, { recursive: true });
  writeFileSync(`posts/${slug}/og.png`, png);
  writeFileSync(`posts/${slug}/index.html`, `${head(post, slug, url, img)}\n  <body>${bodyForPost}</body>\n</html>\n`);
}
console.log(`Generated ${pages.length} static post pages under posts/`);
