// Gives every heavy post image a screen-sized WebP copy and points the post HTML at it.
//
// Notion hands back whatever was uploaded, so phone photos (10 MB each) and full-screen
// captures used to ship as they were: one post weighed 87 MB. The original stays where it
// is. The copy sits next to it as <name>-web.webp, and when it has fewer pixels than the
// original the tag also gets data-full, which the full-screen view loads (post.js).
//
// Runs in CI after add-image-dims.mjs and before the page generators. Idempotent: copies
// that exist are reused, and tags that already point at one are left alone. A post that is
// rendered again comes back with the original path and is simply pointed at its copy.
//
// The "-web" suffix matters: sync-notion.mjs looks for an already downloaded image as
// "<blockId>.*", so the copy must not match that.

import { existsSync, readFileSync, statSync, writeFileSync } from "node:fs";
import sharp from "sharp";

const FILE = "data/notion-posts.json";
const MIN_BYTES = 100_000; // lighter images are fine as they are
const MAX_WIDTH = 1648; // twice the 824px text column, for high-density screens
const MAX_FULL_BYTES = 4_000_000; // camera photos: not worth this much data for a closer look
const WORTH_IT = 0.8; // keep the copy only if it is at most this share of the original
const PARALLEL = 4;

const IMG_RE = /<img\b[^>]*>/gi;
const SRC_RE = /(\ssrc=")(\/?assets\/notion\/[^"]+\.(?:png|jpe?g))(")/i;

const resolveExisting = (path) =>
  [path, path.normalize("NFC"), path.normalize("NFD")].find((candidate) => existsSync(candidate)) || null;

const data = JSON.parse(readFileSync(FILE, "utf8"));
const holders = [...(data.posts || []), ...(data.about ? [data.about] : [])].filter((h) => typeof h.html === "string");

const sources = new Set();
for (const { html } of holders) {
  for (const tag of html.match(IMG_RE) || []) {
    const src = tag.match(SRC_RE)?.[2];
    if (src) sources.add(src);
  }
}

const copies = new Map(); // src -> { src, full, turned }
const stats = { made: 0, reused: 0, kept: 0, failed: 0, before: 0, after: 0 };

const shrink = async (src) => {
  const original = resolveExisting(src.replace(/^\//, ""));
  if (!original) return;
  const bytes = statSync(original).size;
  if (bytes < MIN_BYTES) return;
  const copy = original.replace(/\.[^.]+$/, "-web.webp");
  try {
    const { width, height, orientation = 1 } = await sharp(original).metadata();
    const turned = orientation >= 5; // stored sideways: shown width and height are swapped
    if (existsSync(copy)) {
      stats.reused += 1;
    } else {
      // Captures and diagrams keep thin coloured lines and small text sharp; photos need less.
      const options = /\.png$/i.test(original) ? { quality: 90, smartSubsample: true } : { quality: 82 };
      const out = await sharp(original)
        .rotate()
        .resize({ width: MAX_WIDTH, withoutEnlargement: true })
        .webp(options)
        .toBuffer();
      if (out.length > bytes * WORTH_IT) {
        stats.kept += 1;
        return;
      }
      writeFileSync(copy, out);
      stats.made += 1;
    }
    stats.before += bytes;
    stats.after += statSync(copy).size;
    copies.set(src, {
      src: src.replace(/\.[^.]+$/, "-web.webp"),
      full: (turned ? height : width) > MAX_WIDTH && bytes <= MAX_FULL_BYTES,
      turned,
    });
  } catch (err) {
    stats.failed += 1;
    console.warn(`shrink failed, original kept (${original}): ${err instanceof Error ? err.message : err}`);
  }
};

const queue = [...sources];
await Promise.all(
  Array.from({ length: PARALLEL }, async () => {
    while (queue.length) await shrink(queue.shift());
  }),
);

const repoint = (tag) => {
  const src = tag.match(SRC_RE)?.[2];
  const copy = src && copies.get(src);
  if (!copy) return tag;
  let out = tag.replace(SRC_RE, (_, open, path, close) => `${open}${copy.src}${close}${copy.full ? ` data-full="${path}"` : ""}`);
  if (copy.turned) {
    const w = out.match(/\swidth="(\d+)"/)?.[1];
    const h = out.match(/\sheight="(\d+)"/)?.[1];
    if (w && h) out = out.replace(/(\swidth=")\d+/, `$1${h}`).replace(/(\sheight=")\d+/, `$1${w}`);
  }
  return out;
};

if (copies.size) {
  for (const holder of holders) holder.html = holder.html.replace(IMG_RE, repoint);
  writeFileSync(FILE, `${JSON.stringify(data, null, 2)}\n`);
}

const mb = (n) => `${(n / 1e6).toFixed(1)} MB`;
console.log(
  `Images: ${stats.made} copies made, ${stats.reused} reused, ${stats.kept} originals already small enough, ${stats.failed} failed; ${mb(stats.before)} → ${mb(stats.after)}.`,
);
