// Build self-hosted title cards from the same Pretendard font as the original previews.
import { createHash } from "node:crypto";
import { resolve } from "node:path";
import { readFileSync, existsSync } from "node:fs";
import sharp from "sharp";
import { xmlEsc } from "./shared.mjs";

const fontfile = resolve("node_modules/pretendard/dist/public/static/Pretendard-Bold.otf");
const clean = (s, fallback) => s?.normalize("NFC").replace(/[\p{Cc}\s]+/gu, " ").trim() || fallback;

async function label(str, size, color, maxHeight) {
  // Pango handles word wrapping, including Hangul. Shrink long titles to fit.
  for (;;) {
    const text = `<span foreground="${color}">${xmlEsc(str)}</span>`;
    const { data, info } = await sharp({
      text: { text, font: `Pretendard Bold ${size}`, fontfile, rgba: true, width: 1040, wrap: "word-char" },
    }).png().toBuffer({ resolveWithObject: true });
    if (info.height <= maxHeight && info.width <= 1040) return { input: data, ...info };
    if (size <= 12) throw new Error("OG label does not fit");
    size -= 4;
  }
}

async function render(title, category) {
  const tag = await label(category, 30, "#7fb6ff", 42);
  const heading = await label(title, 78, "#f4f4f6", 296);
  const author = await label("Woojae Joo", 34, "#ffffff", 42);
  const domain = await label("ursonice.github.io", 26, "#9aa3b2", 32);
  const canvas = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630">
    <defs><linearGradient id="bg" x2="100%" y2="100%">
      <stop stop-color="#0a0b0e"/><stop offset=".6" stop-color="#11161f"/><stop offset="1" stop-color="#0d1a2b"/>
    </linearGradient></defs>
    <rect width="1200" height="630" fill="url(#bg)"/>
    <rect x="80" y="72" width="${tag.width + 44}" height="58" rx="29" stroke="#344f82" fill="#172941"/>
    <rect x="1000" y="518" width="120" height="8" rx="4" fill="#0a84ff"/>
  </svg>`);
  return sharp(canvas).composite([
    { input: tag.input, left: 102, top: 101 - Math.floor(tag.height / 2) },
    { input: heading.input, left: 80, top: 308 - Math.floor(heading.height / 2) },
    { input: author.input, left: 80, top: 490 },
    { input: domain.input, left: 80, top: 532 },
  ]).png().toBuffer();
}

export async function ogCard(post, dir, url) {
  const title = Array.from(clean(post.title, "Woojae Joo")).slice(0, 140).join("");
  const category = Array.from(clean(post.category, "Notes")).slice(0, 36).join("");
  // Bump v1 on layout/font changes. Skip image processing for unchanged cards.
  const key = createHash("sha256").update(JSON.stringify(["v1", title, category])).digest("hex").slice(0, 16);
  const img = `${url}og.png?v=${key}`;
  const cached = existsSync(`${dir}/og.png`) && existsSync(`${dir}/index.html`) &&
    readFileSync(`${dir}/index.html`, "utf8").includes(`<meta property="og:image" content="${img}"`);
  const png = cached ? readFileSync(`${dir}/og.png`) : await render(title, category);
  return { img, png };
}
