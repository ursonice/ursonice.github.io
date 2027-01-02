// How long a post takes to read, in whole minutes, from its rendered HTML.
//
// Counting every character made posts full of logs look absurd (one came out at 235
// minutes), so only prose is read at reading speed. Code, formulas and figures get a
// glance each, however long they are.
const HANGUL_PER_MIN = 500; // syllables
const WORDS_PER_MIN = 230; // Latin-script words and numbers
const GLANCE_SEC = { code: 20, formula: 5, figure: 5 };

export const readingMinutes = (html = "") => {
  let seconds = 0;
  const glance = (kind) => () => {
    seconds += GLANCE_SEC[kind];
    return " ";
  };
  const prose = html
    .replace(/<pre[\s>][\s\S]*?<\/pre>/g, glance("code"))
    .replace(/\\\[[\s\S]*?\\\]/g, glance("formula"))
    .replace(/<img\b[^>]*>/g, glance("figure"))
    .replace(/\\\([\s\S]*?\\\)/g, " x ") // inline formula: about a word
    .replace(/<[^>]+>/g, " ")
    .replace(/&[a-z#0-9]+;/gi, " ");
  const hangul = prose.match(/[가-힣]/g)?.length ?? 0;
  const words = prose.match(/[A-Za-z0-9]+(?:['’.-][A-Za-z0-9]+)*/g)?.length ?? 0;
  return Math.max(1, Math.round(hangul / HANGUL_PER_MIN + words / WORDS_PER_MIN + seconds / 60));
};
