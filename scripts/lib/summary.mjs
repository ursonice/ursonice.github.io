// Card / feed / link-preview summary, built from a post's rendered HTML.
//
// The old version took the first 170 characters of the raw plain text, so cards
// opened with section labels ("서론", "목차 …") and showed LaTeX source
// ("R=\frac{…}"). This one reads the prose only: headings, code, figures and
// display equations are dropped, and inline math becomes readable text.

const SUMMARY_CHARS = 170;

const SYMBOLS = {
  alpha: "α", beta: "β", gamma: "γ", delta: "δ", epsilon: "ε", varepsilon: "ε", zeta: "ζ", eta: "η",
  theta: "θ", iota: "ι", kappa: "κ", lambda: "λ", mu: "μ", nu: "ν", xi: "ξ", pi: "π", rho: "ρ",
  sigma: "σ", tau: "τ", phi: "φ", varphi: "φ", chi: "χ", psi: "ψ", omega: "ω",
  Gamma: "Γ", Delta: "Δ", Theta: "Θ", Lambda: "Λ", Xi: "Ξ", Pi: "Π", Sigma: "Σ", Phi: "Φ", Psi: "Ψ", Omega: "Ω",
  times: "×", cdot: "·", pm: "±", to: "→", rightarrow: "→", Rightarrow: "⇒", leftarrow: "←", mapsto: "↦",
  approx: "≈", sim: "~", neq: "≠", ne: "≠", le: "≤", leq: "≤", ge: "≥", geq: "≥", ll: "≪", gg: "≫",
  in: "∈", infty: "∞", partial: "∂", nabla: "∇", top: "ᵀ", mid: "|", vert: "|", Vert: "‖", parallel: "‖",
  dots: "…", ldots: "…", cdots: "…", circ: "∘", ell: "ℓ",
  log: "log", ln: "ln", exp: "exp", max: "max", min: "min", arg: "arg", det: "det", sin: "sin", cos: "cos", tan: "tan",
  // spacing / sizing commands carry no text
  quad: " ", qquad: " ", left: "", right: "", displaystyle: "", big: "", Big: "", bigl: "", bigr: "",
};

const SUB = { ...Object.fromEntries([..."0123456789"].map((d, i) => [d, "₀₁₂₃₄₅₆₇₈₉"[i]])), "+": "₊", "-": "₋", i: "ᵢ", e: "ₑ", j: "ⱼ", k: "ₖ", n: "ₙ", m: "ₘ", t: "ₜ", x: "ₓ" };
const SUP = { ...Object.fromEntries([..."0123456789"].map((d, i) => [d, "⁰¹²³⁴⁵⁶⁷⁸⁹"[i]])), "+": "⁺", "-": "⁻", n: "ⁿ", m: "ᵐ", T: "ᵀ", "ᵀ": "ᵀ" };
// Real sub/superscript characters when they all exist, plain text otherwise.
const script = (map) => (_, braced, single) => {
  const s = (braced ?? single).trim();
  return [...s].every((c) => map[c]) ? [...s].map((c) => map[c]).join("") : s;
};

// Simple inline LaTeX → text ("f_\theta(x)" → "fθ(x)"). Anything structural
// (\frac, \sum, \int, matrices…) has no readable one-line form and returns "".
export const latexToText = (tex = "") => {
  const s = tex
    .replace(/\\[,;:!> ]/g, " ")
    .replace(/\\([{}|%&_#$])/g, (_, c) => (c === "|" ? "‖" : c === "{" || c === "}" ? "" : c))
    .replace(/\\(?:text|textbf|mathrm|mathbf|mathbb|mathcal|mathit|operatorname|boldsymbol|bm|hat|tilde|bar|vec|dot)\*?\s*(?=[{\\A-Za-z])/g, "")
    .replace(/\\([A-Za-z]+)\s*/g, (m, name) => (Object.hasOwn(SYMBOLS, name) ? SYMBOLS[name] : m))
    .replace(/_(?:\{([^{}]*)\}|(\S))/gu, script(SUB))
    .replace(/\^(?:\{([^{}]*)\}|(\S))/gu, script(SUP))
    .replace(/\{([^{}]*)\}/g, "$1")
    .replace(/\s+/g, " ")
    .trim();
  return /[\\{}&^_]/.test(s) ? "" : s;
};

const decode = (s) =>
  s
    .replaceAll("&lt;", "<")
    .replaceAll("&gt;", ">")
    .replaceAll("&quot;", '"')
    .replaceAll("&#39;", "'")
    .replaceAll("&nbsp;", " ")
    .replaceAll("&amp;", "&");

const DROPPED = "\ue000"; // stands in for an inline formula with no text form
const NEXT_ITEM = "\ue001"; // between two items of a list

const toText = (html) =>
  html
    .replace(/\\\[[\s\S]*?\\\]/g, " ")
    .replace(/\\\(([\s\S]*?)\\\)/g, (_, tex) => (latexToText(decode(tex)) || DROPPED).replaceAll("<", "&lt;").replaceAll(">", "&gt;"))
    .replace(/(?:<\/(?:li|ul|ol)>\s*)*<\/li>\s*<li\b[^>]*>/gi, NEXT_ITEM)
    .replace(/<\/(?:p|li|ul|ol|div|blockquote|h[1-6]|td|th|tr|summary)>|<(?:ul|ol)\b[^>]*>|<br\s*\/?>/gi, " ")
    .replace(/<[^>]+>/g, "")
    .replace(/[\u200b-\u200f\u202a-\u202e\u2060-\u206f\ufeff]/g, ""); // zero-width / bidi marks pasted with formulas

const tidy = (s) =>
  decode(s)
    .replace(/\(\s*\ue000?\s*\)/g, "") // parentheses that only held a dropped formula
    .replaceAll(DROPPED, "…")
    .replace(/https?:\/\/\S+/g, " ")
    .replace(/^[\s\ue001]+|[\s\ue001]+$/g, "")
    // Items that are not sentences would run together: "Device: Raspi 5 · OS: Bookworm".
    // One ending in -고/-며/-는데/-지만 carries on into the next, so it gets a space.
    .replace(/(\S)[\s\ue001]*\ue001[\s\ue001]*/g, (_, end) => (/[.!?…:;,·고며데만]/.test(end) ? `${end} ` : `${end} · `))
    .replace(/\s+/g, " ")
    .replace(/ ([,.)])/g, "$1")
    .trim();

// What a summary must not open with: an emoji, a formula that had no text form, "(Linux)",
// "목표:", "1.".
const OPENING = /^(?:[\p{Extended_Pictographic}\ufe0f\u200d\s]+|…\s*|\([^()]{1,12}\)\s+|(?:목표|요약|참고)\s*[:：]\s*|\d+\s*[.)]\s+)+/u;

const HEADING = /<h([2-5])\b[^>]*>([\s\S]*?)<\/h\1>/gi;
// Section labels that say nothing on their own; dropped when headings are all a post has.
const LABEL = /^(?:서론|본론|결론|목차|풀이|문제(?: 풀이)?|결과|내 ?코드|정답 ?코드|출처|test ?case)$/i;
const namedHeadings = (html) => html.replace(HEADING, (_, _level, text) => (LABEL.test(tidy(toText(text))) ? " " : ` ${text} `));

// A weekly coding-test post is a set of problems, so its summary is their names:
// "한밤의 습격자 · DP같은 PQ · 수영장". Day marks, attempt counts and notes are left out.
const problemNames = (html) =>
  [...html.matchAll(HEADING)]
    .map(([, , text]) => tidy(toText(text)).match(/^\d+\s*[.)]\s*(.+)$/)?.[1] || "")
    .map((name) =>
      name
        .split(/\s+[→?]\s/)[0]
        .replace(/^\([^()]*\)\s*/, "")
        .replace(/\s*\((?:\d+|[월화수목금토일])\)$/, "")
        .trim(),
    )
    .filter(Boolean);

// The no-break space keeps a "·" at the end of a line instead of the start of the next.
// A cut text ends at a word, with "…".
const clip = (s) => {
  const chars = [...s.trim()];
  const cut = chars.length > SUMMARY_CHARS;
  let text = chars.slice(0, SUMMARY_CHARS).join("");
  if (cut) text = text.replace(/[\s,·(“"‘']+\S{0,12}$|[\s,·(]+$/, "").replace(/(?<![.!?…])$/, "…");
  return text.replaceAll(" · ", "\u00a0· ");
};

export const summaryFromHtml = (html = "", category = "") => {
  if (/coding ?test/i.test(category)) {
    const names = problemNames(html);
    if (names.length > 1) return clip(names.join(" · "));
  }

  const prose = html
    .replace(/<pre\b[\s\S]*?<\/pre>/gi, " ")
    .replace(/<figure\b[\s\S]*?<\/figure>/gi, " ")
    .replace(/<div class="math-block">[\s\S]*?<\/div>/gi, " ")
    .replace(/<div class="table-wrap">[\s\S]*?<\/table><\/div>/gi, " ");

  // 목차 / Cite sections are link lists, paper citations are credits, and the coding-test
  // posts all repeat one copyright notice — none of them says what the post is about.
  const body = prose
    .replace(/<h([2-5])\b[^>]*>\s*(?:목차|Cite)\s*<\/h\1>[\s\S]*?(?=<h[2-5]\b|$)/gi, "")
    .replace(/<(li|p)>(?:(?!<\/?(?:li|p)>)[\s\S])*?(?:Proceedings of|arXiv preprint)(?:(?!<\/?(?:li|p)>)[\s\S])*<\/\1>/g, " ")
    .replace(/해당 문제와 코드는 제로베이스[\s\S]*?금합니다\.?/g, " ")
    // Lines that only point elsewhere ("전체 번역: <link>") or only number a part ("1. 기존 문제점").
    .replace(/<(li|p)>[^<>]{0,15}<a\b[^>]*>(?:(?!<\/a>)[\s\S])*<\/a>\s*<\/\1>/g, " ")
    .replace(/<p>\s*(?:<strong>)?\d+\s*[.)][^<>.]{1,24}(?:<\/strong>)?\s*<\/p>/g, " ");

  const candidates = [
    tidy(toText(body.replace(HEADING, " "))),
    tidy(toText(namedHeadings(body))),
    tidy(toText(namedHeadings(prose))),
    tidy(toText(html)),
  ].map((text) => text.replace(OPENING, ""));
  // Prefer the cleanest text that still says something; else whatever is longest.
  const best = candidates.find((c) => c.length >= 20) ?? candidates.reduce((a, b) => (b.length > a.length ? b : a), "");
  return clip(best);
};
