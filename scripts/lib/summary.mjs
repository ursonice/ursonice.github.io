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

const toText = (html) =>
  html
    .replace(/\\\[[\s\S]*?\\\]/g, " ")
    .replace(/\\\(([\s\S]*?)\\\)/g, (_, tex) => (latexToText(decode(tex)) || DROPPED).replaceAll("<", "&lt;").replaceAll(">", "&gt;"))
    .replace(/<\/(?:p|li|ul|ol|div|blockquote|h[1-6]|td|th|tr|summary)>|<br\s*\/?>/gi, " ")
    .replace(/<[^>]+>/g, "")
    .replace(/[\u200b-\u200f\u202a-\u202e\u2060-\u206f\ufeff]/g, ""); // zero-width / bidi marks pasted with formulas

const tidy = (s) =>
  decode(s)
    .replace(/\(\s*\ue000?\s*\)/g, "") // parentheses that only held a dropped formula
    .replaceAll(DROPPED, "…")
    .replace(/\s+/g, " ")
    .replace(/ ([,.)])/g, "$1")
    .trim();

const HEADING = /<h([2-5])\b[^>]*>([\s\S]*?)<\/h\1>/gi;
// Section labels that say nothing on their own; dropped when headings are all a post has.
const LABEL = /^(?:서론|본론|결론|목차|풀이|문제(?: 풀이)?|결과|내 ?코드|정답 ?코드|출처|test ?case)$/i;
const namedHeadings = (html) => html.replace(HEADING, (_, _level, text) => (LABEL.test(tidy(toText(text))) ? " " : ` ${text} `));

export const summaryFromHtml = (html = "") => {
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
    .replace(/해당 문제와 코드는 제로베이스[\s\S]*?금합니다\.?/g, " ");

  const candidates = [
    tidy(toText(body.replace(HEADING, " "))),
    tidy(toText(namedHeadings(body))),
    tidy(toText(namedHeadings(prose))),
    tidy(toText(html)),
  ];
  // Prefer the cleanest text that still says something; else whatever is longest.
  const best = candidates.find((c) => c.length >= 20) ?? candidates.reduce((a, b) => (b.length > a.length ? b : a), "");
  return [...best].slice(0, SUMMARY_CHARS).join("").trim();
};
