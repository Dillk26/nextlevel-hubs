// Homework pages show one question at a time. When questions share a passage, the writer draws a graph or table only for
// the questions that need it, so on the others the passage would say "see Figure 1" with no figure in sight. shareFigures
// adds the missing ones from the drawings the writer already made for that passage. It uses no AI.

// All the drawings a question shows, in order.
export const drawingsOf = ({ figure }) => (figure && figure.needed ? figure.svgs || [figure.svg] : []).filter(Boolean);

// "Fig. 1" -> figure 1. "Tables 1 and 2" -> table 1, table 2. "Figures 1-3" -> figure 1, figure 2, figure 3.
const NAMES = /\b(fig(?:ure)?|table|graph|chart|diagram)s?\.?\s*(\d+(?:(?:\s*(?:,|and|or|&|to|through|[-\u2013\u2014]))+\s*\d+)*)/gi;
function namesIn(text) {
  const names = new Set();
  for (const [, word, numbers] of text.matchAll(NAMES)) {
    const kind = word.toLowerCase().replace(/^fig$/, 'figure');
    let last = 0;
    for (const [, between, digits] of numbers.matchAll(/(\D*)(\d+)/g)) {
      const n = Number(digits);
      if (/to|through|[-\u2013\u2014]/i.test(between) && n - last < 10) while (last + 1 < n) names.add(`${kind} ${++last}`);
      names.add(`${kind} ${n}`);
      last = n;
    }
  }
  return [...names];
}

// Two questions are on the same passage if at least half of the longer one's passage text is in both. A sentence such as
// "The results are shown in Table 1." can be in two different passages, so one paragraph in common isn't enough.
const letters = (text) => text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
const size = (paragraphs) => paragraphs.join('').length;
const samePassage = (a, b) => 2 * size(a.filter((p) => b.includes(p))) >= Math.max(size(a), size(b), 1);

// Every question keeps its own drawing and gets the others its text names, in the order it names them. A figure is only
// repeated if it was drawn together with a missing one.
export function shareFigures(questions) {
  const items = questions.map((q) => ({
    passage: q.stem.split(/\n\s*\n/).slice(0, -1).map(letters),
    drawings: drawingsOf(q).map((svg) => ({ svg, names: namesIn(svg.replace(/<[^>]*>|&nbsp;|&#160;|&#xa0;/gi, ' ')) })),
  }));
  return questions.map((q, i) => {
    const { passage, drawings } = items[i];
    const others = items.filter((other, j) => j !== i && samePassage(passage, other.passage))
      .flatMap((other) => other.drawings).sort((a, b) => a.names.length - b.names.length);
    const wanted = namesIn(q.stem);
    const show = [...drawings];
    for (const name of wanted) {
      const found = !show.some((d) => d.names.includes(name)) && others.find((d) => d.names.includes(name));
      if (found) show.push(found);
    }
    if (show.length === drawings.length) return q;
    const place = (d) => Math.min(...d.names.map((name) => wanted.indexOf(name)).filter((n) => n >= 0));
    show.sort((a, b) => place(a) - place(b));
    return { ...q, figure: { ...q.figure, needed: true, svg: '', svgs: show.map((d) => d.svg) } };
  });
}
