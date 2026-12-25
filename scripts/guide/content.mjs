// What a study guide's page contains (GUIDE in page.js), and what each of its makers gets to know about it.
import { readable } from './plan.mjs';

const numbered = (letter, items) => items.map(({ picture: _, ...item }, i) => ({ id: `${letter}${i + 1}`, ...item }));

export const contentOf = (plan, student) => ({
  student, name: plan.name, headline: plan.headline, welcome: plan.welcome, test: plan.test,
  fixes: plan.fixes.map(({ title, why, unit, stop }) => ({ title, why, unit, stop: `${unit}.${stop}` })),
  units: plan.units.map(({ name, short, icon, goal, colors }) => ({ name, short: short || name, icon, goal, colors: readable(colors) })),
  stops: plan.units.flatMap(({ stops }, u) => stops.map(({ title, idea, challenge, trick, trap }, s) => ({ id: `${u + 1}.${s + 1}`, unit: u + 1, title, idea, challenge, trick, trap }))),
  readings: plan.readings, questions: numbered('q', plan.questions), words: plan.words, formulas: plan.formulas,
  practice: [], exam: [], sorts: [],
});

export const moreContent = ({ practice, exam, sorts }) => ({ practice: numbered('p', practice), exam: numbered('e', exam), sorts: numbered('s', sorts) });

// ---------- For the artists: { id, unit, stop, brief }
const answersOf = ({ parts }) => parts.map((part) => {
  const answer = part.choices?.[part.right] ?? part.open ?? part.text?.[0] ?? [part.number, [].concat(part.unit ?? [])[0]].filter(Boolean).join(' ');
  return `${part.label ? `${part.label}: ` : ''}${answer}`;
}).join('; ');

const pictures = (letter, questions) => questions.map((q, i) => ({ ...q, id: `${letter}${i + 1}` })).filter((q) => q.picture).map((q) => ({
  id: q.id, unit: q.unit, stop: false,
  brief: [`### ${q.id}, a picture`, '', `Question: ${q.ask}`, `Picture: ${q.picture}`, q.table && `Table beside it: ${JSON.stringify(q.table)}`, `Answer: ${answersOf(q)}`, `Steps: ${q.steps.join(' | ')}`].filter((line) => line !== undefined).join('\n'),
}));

export function drawingsOf(plan) {
  const scenes = plan.units.flatMap(({ stops }, u) => stops.map((stop, s) => ({
    id: `${u + 1}.${s + 1}`, unit: u + 1, stop: true,
    brief: [`### ${u + 1}.${s + 1}, a scene: ${stop.title}`, '', `Idea: ${stop.idea}`, `Drawing: ${stop.drawing}`, `Play: ${stop.play}`, `Challenge: ${stop.challenge}`].join('\n'),
  })));
  return [...scenes, ...pictures('q', plan.questions)].sort((a, b) => a.unit - b.unit); // a unit's scenes come first
}
export const drawingsOfNew = ({ practice, exam }) => [...pictures('p', practice), ...pictures('e', exam)].sort((a, b) => a.unit - b.unit);

export const placesOf = (plan, content) => plan.units.map(({ name, place }, u) => `- Unit ${u + 1}, ${name}: ${place}. Colors: ${Object.entries(content.units[u].colors).map(([what, color]) => `${what} ${color}`).join(', ')}`);

// ---------- For whoever writes the new questions
export const lessonsOf = (plan) => JSON.stringify({
  test: plan.test, fixes: plan.fixes,
  units: plan.units.map(({ name, goal, stops }) => ({ name, goal, stops: stops.map(({ title, idea, trick, trap }) => ({ title, idea, trick, trap })) })),
  readings: plan.readings, questions: plan.questions.map(({ hint: _, steps: __, picture: ___, ...q }) => q),
  words: plan.words.map(({ word, meaning, unit }) => ({ word, meaning, unit })), formulas: plan.formulas,
});

// ---------- For the designer of the screens: everything the design depends on, but only a few of the many questions
export function outlineOf({ student, name, headline, welcome, test, fixes, units, stops, readings, questions, words, formulas }) {
  const line = (value) => JSON.stringify(value);
  const rows = (items, rest) => `[\n${[...items.map(line), ...(rest ? [`… ${rest}`] : [])].map((row) => `    ${row}`).join(',\n')}\n  ]`;
  const each = (items) => units.map((_, u) => items.filter((item) => item.unit === u + 1).length).join(', ');
  const ofKind = ['choices', 'number', 'text', 'open'].map((kind) => questions.find((q) => q.parts.length === 1 && q.parts[0][kind] !== undefined));
  const typical = [...new Set([...ofKind, questions.find((q) => q.parts.length > 1), questions.find((q) => q.table), questions.find((q) => q.missed)])].filter(Boolean);
  const lists = {
    test: line(test), fixes: rows(fixes), units: rows(units), stops: rows(stops),
    readings: rows(readings.map(({ id, title }) => ({ id, title, text: '…' }))),
    questions: rows(typical, `${questions.length} in all, from the files. Per unit: ${each(questions)}`),
    practice: '[ … about 40 new questions, ids p1, p2 and so on, in the same form, but without "from", "label" and "missed". Every unit has some ]',
    exam: '[ … 25 to 50 more, ids e1, e2 and so on, without hints and without "open" parts ]',
    sorts: rows([{ id: 's1', unit: 1, title: 'Hot or cold?', groups: ['Hot', 'Cold'], items: [['🔥 fire', 0], ['🧊 ice', 1]] }], '2 to 5 games such as this one, with 6 to 10 items each. The number says which group is right'),
    words: rows(words.slice(0, 3), `${words.length} in all. Per unit: ${each(words)}`),
    formulas: formulas.length ? rows(formulas.slice(0, 2), `${formulas.length} in all`) : '[]',
  };
  return `{\n${Object.entries({ student, name, headline, welcome }).map(([key, value]) => `  "${key}": ${line(value)},\n`).join('')}${Object.entries(lists).map(([key, value]) => `  "${key}": ${value}`).join(',\n')}\n}`;
}

// company: { name, site, colors, logo } from companyLook() in build_hub.js
export const aboutCompany = ({ name, site, colors, logo }) => `${logo
  ? 'A bar with the company\'s logo is added above your page automatically, so don\'t draw a logo and don\'t repeat the company\'s name at the top. The bar scrolls away with the page. A sticky header below it is fine, but no position: fixed header, and no fixed height or overflow: hidden on html or body.'
  : `Put a small badge "${name.toUpperCase()}" in the header, in the company's colors (${colors}). Only the badge has these colors. The rest of the page has its own.`} The last line of the page is "Built by ${name} • ${site}".`;
