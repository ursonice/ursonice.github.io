// Gives body images without a Notion caption a description for screen readers and image
// search: the section they sit in ("서론 부분의 그림 2"). A caption written in Notion is
// already the alt text and stays.
const text = (html) =>
  html
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();

export const fillImageAlts = (html = "", title = "") => {
  // First pass: how many images each section holds, so a lone one isn't called "그림 1".
  const TOKEN = /<h([2-5])\b[^>]*>([\s\S]*?)<\/h\1>|<img\b[^>]*>/g;
  const sections = [{ name: title, count: 0 }];
  for (const [, level, heading] of html.matchAll(TOKEN)) {
    if (level) sections.push({ name: text(heading) || title, count: 0 });
    else sections.at(-1).count += 1;
  }
  let at = 0;
  let n = 0;
  return html.replace(TOKEN, (token, level) => {
    if (level) {
      at += 1;
      n = 0;
      return token;
    }
    n += 1;
    const { name, count } = sections[at];
    // Headings are already escaped HTML; only a quote could break out of the attribute.
    const alt = `${name} 부분의 그림${count > 1 ? ` ${n}` : ""}`.replaceAll('"', "&quot;");
    return token.replace(/\salt=""/, () => ` alt="${alt}"`);
  });
};
