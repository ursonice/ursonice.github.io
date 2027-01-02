// Picks the posts shown under "관련 글". Done when the pages are generated, because it
// compares whole bodies, which the browser doesn't download.
const PLAIN_WORDS = new Set(
  ("논문리뷰 논문 리뷰 코드리뷰 코드 분석 번역 정리 이해 사용 방법 사용방법 대한 대해 통해 위해 있다 한다 " +
    "에서 으로 에는 에서는 까지 부터 처럼 보다 하는 하고 하기 하여 했다 된다 이다 이를 이는 그림 부분 경우 " +
    "다음 아래 같은 같다 서론 본론 결론 목차 study ml the of for to with and in on from via is are what how " +
    "using by an as be can this that it if or not we no so at reference").split(" "),
);

// Words that say what a text is about: lower case, without numbers, particles and filler.
const wordsOf = (text = "") => {
  const words = [];
  const add = (w) => w.length > 1 && !PLAIN_WORDS.has(w) && words.push(w);
  // Latin and Hangul apart, so a particle doesn't hide the word: "VLA가" → VLA.
  const runs = text.normalize("NFC").replace(/https?:\/\/\S+/g, " ");
  for (const raw of runs.match(/\p{Script=Hangul}+|[^\P{L}\p{Script=Hangul}]+\p{N}*/gu) || []) {
    add(
      raw
        .toLowerCase()
        .replace(/v?\d+$/, "") // MobileNetV2 → mobilenet
        .replace(/([가-힣]{2,})(?:에서는|에서|으로|까지|부터|이라고|라고|[은는이가을를의에로와과도])$/, "$1"),
    );
    // A name built on an acronym is about both: HapticVLA → haptic, vla (but not AutoScaling).
    const parts = raw.match(/\p{Lu}+(?!\p{Ll})|\p{Lu}\p{Ll}+/gu) || [];
    if (parts.length > 1 && parts.some((p) => /^\p{Lu}{2,}$/u.test(p)))
      parts.forEach((p) => p.length > 2 && add(p.toLowerCase()));
  }
  return words;
};

// Prose only: code and formulas are full of words that say nothing about the topic.
const proseOf = (html = "") =>
  html
    .replace(/<pre[\s\S]*?<\/pre>/g, " ")
    .replace(/\\\[[\s\S]*?\\\]|\\\([\s\S]*?\\\)/g, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&[a-z]+;|&#\d+;/g, " ");

// Weekly posts on unrelated problems: the nearest weeks are the best suggestion.
const BY_DATE = new Set(["Coding Test"]);

// Map of post id → the closest posts, best first. Rare words shared in the title count
// most, then those in the opening, then the whole body, then category and closeness in time.
export const relatedPosts = (posts, count = 3) => {
  const time = (p) => +new Date(p.created || p.updated);
  const docs = posts.map((post) => {
    const prose = proseOf(post.html);
    const head = [post.title, ...(post.tags || [])].join(" ");
    const counts = new Map();
    for (const w of wordsOf(`${head} ${prose}`)) counts.set(w, (counts.get(w) || 0) + 1);
    return { post, counts, title: new Set(wordsOf(post.title)), opening: new Set(wordsOf(`${head} ${prose.trim().slice(0, 600)}`)) };
  });

  const seenIn = new Map();
  docs.forEach((d) => d.counts.forEach((_, w) => seenIn.set(w, (seenIn.get(w) || 0) + 1)));
  const rarity = (w) => Math.log(docs.length / (seenIn.get(w) || 1));
  const weigh = (words) => [...words].reduce((n, w) => n + rarity(w) ** 2, 0);
  for (const d of docs) {
    d.titleSize = weigh(d.title) || 1;
    d.openingSize = weigh(d.opening) || 1;
    d.body = new Map();
    // A word found in one post only can't connect two, so it doesn't count.
    d.counts.forEach((n, w) => seenIn.get(w) > 1 && d.body.set(w, (1 + Math.log(n)) * rarity(w) ** 1.5));
    d.bodySize = Math.hypot(...d.body.values()) || 1;
  }
  const shared = (a, b) => weigh([...a].filter((w) => b.has(w)));
  const bodyLikeness = (a, b) => {
    const [small, large] = a.body.size < b.body.size ? [a.body, b.body] : [b.body, a.body];
    let sum = 0;
    small.forEach((v, w) => (sum += v * (large.get(w) || 0)));
    return sum / (a.bodySize * b.bodySize);
  };

  const byCreated = [...posts].sort((a, b) => time(b) - time(a));
  const result = new Map();
  for (const me of docs) {
    // The previous and next posts are linked right below the list already.
    const at = byCreated.indexOf(me.post);
    const neighbours = [byCreated[at - 1], byCreated[at + 1]];
    const scored = docs
      .filter((d) => d !== me && !neighbours.includes(d.post))
      .map((d) => {
        const sameCategory = d.post.category === me.post.category;
        const near = 1 / (1 + Math.abs(time(d.post) - time(me.post)) / 864e5 / 30);
        if (BY_DATE.has(me.post.category)) return { post: d.post, score: (sameCategory ? 1 : 0) + near };
        const score =
          (2 * shared(me.title, d.title)) / Math.sqrt(me.titleSize * d.titleSize) +
          shared(me.opening, d.opening) / Math.sqrt(me.openingSize * d.openingSize) +
          2 * bodyLikeness(me, d) +
          (sameCategory ? 0.4 : 0) +
          0.25 * near;
        return { post: d.post, score };
      })
      .sort((a, b) => b.score - a.score);
    result.set(me.post.id, scored.slice(0, count).map((d) => d.post));
  }
  return result;
};
