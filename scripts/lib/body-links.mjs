// Repairs links that only work inside Notion, when the pages are generated:
// - a link to another post (/<page id>) opens that post on this site,
// - a link to a paragraph that has no anchor here becomes plain text,
// - an uploaded file shows its name. Notion signs the address for one hour, so a link to
//   it is dead by the time anyone reads the post. The next sync replaces these with a copy
//   of the file (renderUpload in sync-notion.mjs).
import { cleanSlug } from "./shared.mjs";

const ID = "[0-9a-f]{32}";
const bare = (id = "") => id.replaceAll("-", "").toLowerCase();
const LINK = /<a href="([^"]*)"[^>]*>([\s\S]*?)<\/a>/g;
const TO_PAGE = new RegExp(`^(?:https://(?:www\\.)?notion\\.(?:so|site)/(?:[^/?#]*/)?(?:[^/?#]*-)?|/)(${ID})(?:\\?[^#]*)?(?:#(${ID}))?$`);
const UPLOAD = /^https:\/\/prod-files-secure\.s3[^/]*\.amazonaws\.com\/[^?]*\/([^/?]+)\?/;

const fileName = (encoded) => {
  try {
    return decodeURIComponent(encoded).replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
  } catch {
    return encoded;
  }
};

export const bodyLinkFixer = (posts) => {
  const byId = new Map(posts.map((post) => [bare(post.id), post]));
  return (html = "") =>
    html.replace(LINK, (link, href, label) => {
      if (href.startsWith("#block-")) return html.includes(`id="${href.slice(1)}"`) ? link : label;

      const [, page, block] = href.match(TO_PAGE) || [];
      if (page) {
        const post = byId.get(page);
        if (!post?.slug) return href.startsWith("/") ? label : link;
        const anchor = block && post.html?.includes(`id="block-${block}"`) ? `#block-${block}` : "";
        return `<a href="/posts/${encodeURIComponent(cleanSlug(post.slug))}/${anchor}">${label}</a>`;
      }

      const [, file] = href.match(UPLOAD) || [];
      if (!file) return link;
      const name = label.startsWith("https://prod-files-secure") ? fileName(file) : label;
      return `<span class="file-note">${name} <small>내려받을 수 없는 첨부 파일</small></span>`;
    });
};
