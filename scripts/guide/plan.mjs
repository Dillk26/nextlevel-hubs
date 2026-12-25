// Reads what Claude planned: the units, their stops, the questions and the words, and later the new questions. All of it is
// plain JSON. Whatever the page couldn't use is listed, so that Claude can correct it before anything is built on it.
import vm from 'node:vm';
import { brightness, contrast, mix } from '../../cloud/colors.mjs';
import { bullets, read, text } from './ask.mjs';

const TAGS = read('page.js').toString('utf8').match(/const TAGS = '([^']+)'/)[1]; // what the page shows as it is; anything else would appear as code
const KNOWN = new RegExp(`^</?(?:${TAGS})>$`);
const WITH_ATTRIBUTES = new RegExp(`<(${TAGS})\\s+[\\w:-]+\\s*=[^<>]*>`, 'g'); // "a<b and c>d" isn't one
const list = (x) => (x === undefined || x === null || x === '' ? [] : [].concat(x));
const filled = (x) => typeof x === 'string' && x.trim() !== '';
const short = (text) => String(text ?? '').replace(/\s+/g, ' ').slice(0, 60);

// ---------- From text to data

// The first mistake in some JSON: { message, near }, near being the piece of text around it. Null if there is none.
function mistakeIn(json) {
  try {
    JSON.parse(json);
    return null;
  } catch (err) {
    const at = Number(err.message.match(/position (\d+)/)?.[1] ?? json.length);
    return { message: err.message.slice(0, 300), near: json.slice(Math.max(0, at - 700), at + 700) };
  }
}

// Makes sure that the page can use an answer: JSON without a fence or words around it, in which Claude corrects what the
// reader (readPlan or readPractice) can't use. What is still wrong after that is left out, or the build stops if it can't be.
export async function usable(who, answer, reader, claude) {
  const edits = '"find" is copied exactly from the text above and is long enough to be in the JSON only once, "replace" goes in its place, "through" stays empty. Change nothing else.';
  let json = answer.slice(Math.max(0, answer.indexOf('{')), answer.lastIndexOf('}') + 1);
  for (let tries = 0, mistake = mistakeIn(json); mistake; mistake = mistakeIn(json)) {
    if (tries++ === 4) throw new Error(`Claude's answer (${who}) can't be read: ${mistake.message}. Send the form again.`);
    console.log(`  -> ${who}: ${mistake.message}; asking Claude to correct it`);
    json = await claude.edit(`${who}, corrected`, [text(`This is part of a long JSON text:\n\n${mistake.near}\n\nJSON.parse stops in it: ${mistake.message}\n\nAnswer with the edits that correct it. ${edits}`)], json);
  }
  const told = (faults) => bullets(faults.slice(0, 40).map(({ at, says }) => `${at}: ${says}`));
  let { data, faults } = reader(json);
  for (let round = 1; round <= 2 && faults.length; round++) {
    console.log(`  -> ${who}: ${faults.length} things the page can't use:\n${told(faults)}`);
    const better = await claude.edit(`${who}, corrected`, [text(`A study app is built from this JSON:\n\n${json}\n\nThe app can't use some of it:\n\n${told(faults)}\n\nAnswer with the edits that correct this. The result has to be valid JSON again. ${edits}`)], json);
    if (mistakeIn(better)) continue;
    json = better;
    ({ data, faults } = reader(json));
  }
  if (!faults.length) return json;
  const fatal = faults.find(({ drop }) => !drop);
  if (fatal) throw new Error(`Claude's answer (${who}) can't be used: ${fatal.at} ${fatal.says}. Send the form again.`);
  console.log(`  -> ${who}: this is still wrong, so it's left out:\n${told(faults)}`);
  faults.forEach(({ drop }) => drop());
  const without = (value) => (Array.isArray(value) ? value.filter((x) => x !== null).map(without) : value && typeof value === 'object' ? Object.fromEntries(Object.entries(value).map(([k, v]) => [k, without(v)])) : value);
  return JSON.stringify(without(data));
}

// Small things that don't need Claude: attributes in MathML, Markdown's stars
function clean(value) {
  if (typeof value === 'string') return value.replace(WITH_ATTRIBUTES, '<$1>').replace(/<br\s*\/>/g, '<br>').replace(/\*\*(?=\S)(.+?)\*\*/g, '<b>$1</b>');
  if (Array.isArray(value)) return value.map(clean);
  return value && typeof value === 'object' ? Object.fromEntries(Object.entries(value).filter(([, v]) => v !== null).map(([k, v]) => [k, clean(v)])) : value;
}

function tidy(question) {
  if (!question || typeof question !== 'object') return question;
  const parts = Array.isArray(question.parts) ? question.parts.map((part) => {
    const p = { ...part };
    if (p.number !== undefined) p.number = String(p.number);
    if (typeof p.text === 'string') p.text = [p.text];
    if (Array.isArray(p.choices)) p.choices = p.choices.map(String);
    if (typeof p.right === 'string' && /^\d+$/.test(p.right)) p.right = Number(p.right);
    if (!list(p.unit).length) delete p.unit;
    return p;
  }) : question.parts;
  return { ...question, parts, steps: list(question.steps) };
}

// ---------- What the page couldn't use

// The page's own judge of answers. It needs a few things that only a browser has.
const page = vm.createContext({ GUIDE: {}, location: { pathname: '' }, matchMedia: () => ({}), document: { createElement: () => ({ getContext: () => ({}) }) } });
const check = vm.runInContext(`${read('page.js')}\nhub.check`, page);

// Tags that would show as text, and other people's ways to write math
function odd(value) {
  if (typeof value === 'string') {
    const tag = (value.match(/<\/?[a-z][a-z0-9]*(?:\s+[\w:-]+\s*=[^<>]*|\s*\/?)>/gi) || []).find((t) => !KNOWN.test(t));
    if (tag) return `the tag ${tag.slice(0, 40)} doesn't work here`;
    const latex = value.match(/\\(?:frac|sqrt|times|cdot|text|left|right|circ|pi|theta|Delta|\(|\[)|\$[^$]*[\\^_][^$]*\$/);
    return latex ? `LaTeX such as ${latex[0].slice(0, 30)} doesn't work here` : '';
  }
  return value && typeof value === 'object' ? Object.values(value).map(odd).find(Boolean) || '' : '';
}

function wrongPart(part, name) {
  const kinds = ['choices', 'number', 'text', 'open'].filter((kind) => part?.[kind] !== undefined);
  if (kinds.length !== 1) return `${name} needs one of "choices", "number", "text" and "open", and only one`;
  if (part.choices) {
    const { choices, right } = part;
    if (!Array.isArray(choices) || choices.length < 2 || !choices.every(filled)) return `${name} needs at least two "choices"`;
    if (new Set(choices.map((c) => c.trim())).size < choices.length) return `${name} has the same choice twice`;
    if (!Number.isInteger(right) || !choices[right]) return `${name}: "right" has to be a number from 0 to ${choices.length - 1}`;
  }
  if (part.text && !(Array.isArray(part.text) && part.text.length && part.text.every(filled))) return `${name}: "text" has to be a list of answers`;
  if (part.open !== undefined && !filled(part.open)) return `${name}: "open" has to be a good answer`;
  return '';
}

function wrongWith(question, { units, readings = [], noOpen }) {
  if (!question || typeof question !== 'object') return ['it is not a question'];
  const out = [];
  if (!Number.isInteger(question.unit) || question.unit < 1 || question.unit > units) out.push(`"unit" has to be a number from 1 to ${units}`);
  if (!filled(question.ask)) out.push('"ask" is missing');
  if (question.read && !readings.includes(question.read)) out.push(`there is no reading "${question.read}"`);
  if (question.table && !(Array.isArray(question.table) && question.table.length > 1 && question.table.every((row) => Array.isArray(row) && row.length === question.table[0].length))) out.push('every row of "table" needs as many cells as its header');
  if (!question.steps.every(filled) || (!question.steps.length && question.parts?.some?.((part) => !part.open))) out.push('"steps" are missing');
  if (odd(question)) out.push(odd(question));
  if (!Array.isArray(question.parts) || !question.parts.length) return [...out, '"parts" is missing'];
  question.parts.forEach((part, i) => {
    const wrong = wrongPart(part, question.parts.length > 1 ? `part ${i + 1}` : 'its part');
    if (wrong) out.push(wrong);
    else if (part.open && noOpen) out.push('"open" parts don\'t work in the exam');
  });
  if (out.length) return out;
  // Does the page accept the answer that it shows as the right one?
  const ideal = question.parts.map((part) => {
    if (part.choices) return part.right;
    if (part.open) return { right: true };
    return part.text ? part.text[0] : [part.number, list(part.unit)[0]].filter(Boolean).join(' ');
  });
  try {
    const result = check(question, ideal);
    const no = result.parts.findIndex((part) => !part.right);
    return no === -1 ? [] : [`the app doesn't accept "${ideal[no]}" as the answer. ${result.parts[no].say || 'Write "number" as a plain number, with the unit in "unit"'}`];
  } catch {
    return ['"number" is not a number the app can read'];
  }
}

const NEEDED = { unit: ['name', 'icon', 'goal', 'place'], stop: ['title', 'idea', 'drawing', 'play', 'challenge', 'trick', 'trap'] };
const COLOR = /^#[0-9a-f]{6}$/i;

// Both return { data, faults }. A fault is { at, says, drop }: drop() takes the bad part out, if the page can do without it.
export function readPlan(json) {
  const data = clean(JSON.parse(json));
  const faults = [];
  const fault = (at, says, drop) => faults.push({ at, says, drop });
  for (const name of ['name', 'headline', 'welcome', 'theme', 'style']) if (!filled(data[name])) fault(name, 'is missing');
  for (const name of ['ink', 'page']) if (!COLOR.test(data[name])) fault(name, 'has to be a color such as #1e1b4b');
  if (!filled(data.fonts?.display) || !filled(data.fonts?.text)) fault('fonts', 'needs "display" and "text"');
  for (const name of ['test', 'fixes', 'readings', 'questions', 'words', 'formulas', 'units']) data[name] = list(data[name]);
  if (!data.units.length) fault('units', 'is empty');

  data.units.forEach((unit, u) => {
    unit.stops = list(unit.stops);
    if (!unit.stops.length) fault(`units[${u}]`, 'has no stops');
    const missing = NEEDED.unit.filter((name) => !filled(unit[name]));
    if (missing.length) fault(`units[${u}]`, `has no ${missing.join(', ')}`);
    for (const name of ['main', 'bright', 'soft', 'deep']) if (!COLOR.test(unit.colors?.[name])) fault(`units[${u}].colors.${name}`, 'has to be a color such as #0ea5e9');
    unit.stops.forEach((stop, s) => {
      const gone = NEEDED.stop.filter((name) => !filled(stop?.[name]));
      if (gone.length) fault(`units[${u}].stops[${s}]`, `has no ${gone.join(', ')}`, () => { unit.stops[s] = null; });
      else if (odd(stop)) fault(`units[${u}].stops[${s}]`, odd(stop), () => {});
    });
  });

  const about = { units: data.units.length, readings: data.readings.map((r) => r?.id) };
  data.readings.forEach((r, i) => { if (!filled(r?.id) || !filled(r.title) || !filled(r.text)) fault(`readings[${i}]`, 'needs "id", "title" and "text"'); });
  data.questions = data.questions.map(tidy);
  data.questions.forEach((q, i) => { for (const says of wrongWith(q, about)) fault(`questions[${i}] ("${short(q?.ask)}")`, says, () => { data.questions[i] = null; }); });
  const needs = { words: ['word', 'meaning'], formulas: ['name', 'formula', 'use'], fixes: ['title', 'why'] };
  for (const [name, fields] of Object.entries(needs)) {
    data[name].forEach((item, i) => {
      const drop = () => { data[name][i] = null; };
      const missing = fields.filter((field) => !filled(item?.[field]));
      if (missing.length) fault(`${name}[${i}]`, `has no ${missing.join(', ')}`, drop);
      else if (!data.units[item.unit - 1]) fault(`${name}[${i}] ("${short(item[fields[0]])}")`, `"unit" has to be a number from 1 to ${data.units.length}`, drop);
      else if (name === 'fixes' && !data.units[item.unit - 1].stops[item.stop - 1]) fault(`fixes[${i}]`, `unit ${item.unit} has no stop ${item.stop}`, () => { item.stop = 1; });
    });
  }
  return { data, faults };
}

export function readPractice(json, units) {
  const data = clean(JSON.parse(json));
  const faults = [];
  for (const name of ['practice', 'exam', 'sorts']) {
    data[name] = list(data[name]);
    if (!data[name].length) faults.push({ at: name, says: 'is missing' });
  }
  for (const name of ['practice', 'exam']) {
    data[name] = data[name].map(tidy);
    data[name].forEach((q, i) => { for (const says of wrongWith(q, { units, noOpen: name === 'exam' })) faults.push({ at: `${name}[${i}] ("${short(q?.ask)}")`, says, drop: () => { data[name][i] = null; } }); });
  }
  data.sorts.forEach((game, i) => {
    const { unit, title, groups, items } = game || {};
    const fine = unit >= 1 && unit <= units && filled(title) && Array.isArray(groups) && groups.length > 1 && groups.every(filled) && Array.isArray(items) && items.length > 2 && items.every((item) => Array.isArray(item) && filled(item[0]) && groups[item[1]]);
    if (!fine) faults.push({ at: `sorts[${i}] ("${short(title)}")`, says: 'needs "unit", "title", at least two "groups", and "items" such as ["text", 0]', drop: () => { data.sorts[i] = null; } });
  });
  return { data, faults };
}

// ---------- The look

// Colors that are easy to read, whatever Claude picked: white on main, deep on soft, ink on page
function shade(color, other, needed, towards = '#000000') {
  let result = color;
  for (let part = 0.05; contrast(result, other) < needed && part <= 1; part += 0.05) result = mix(color, towards, part);
  return result;
}
export function readable({ main, bright, soft, deep }) {
  let light = soft;
  while (brightness(light) < 0.78) light = mix(light, '#FFFFFF', 0.25);
  return { main: shade(main, '#FFFFFF', 4.6), bright, soft: light, deep: shade(deep, light, 7) };
}
export function readablePage({ ink, page: back }) {
  let light = back;
  while (brightness(light) < 0.86) light = mix(light, '#FFFFFF', 0.25);
  return { ink: shade(ink, light, 11), page: light };
}

// The address of the two fonts at Google, with the weights they have. A font that Google doesn't know is replaced.
export async function findFonts({ display, text }) {
  const find = async (name, weights) => {
    for (const weight of weights) {
      const query = `family=${encodeURIComponent(name.trim()).replace(/%20/g, '+')}${weight && `:wght@${weight}`}`;
      const known = await fetch(`https://fonts.googleapis.com/css2?${query}`, { signal: AbortSignal.timeout(10000) }).then((res) => res.ok, () => false);
      if (known) return { name: name.trim().replace(/['"\\;{}]/g, ''), query };
    }
    return null;
  };
  const [first, second] = [
    await find(display, ['600;700;800', '500;600;700', '700', '']) || { name: 'Fredoka', query: 'family=Fredoka:wght@500;600;700' },
    await find(text, ['400;600;700;800;900', '400;600;700;800', '400;600;700', '400;700', '']) || { name: 'Nunito', query: 'family=Nunito:wght@400;600;700;800;900' },
  ];
  return {
    names: `${first.name} and ${second.name}`,
    link: `<link rel="stylesheet" href="https://fonts.googleapis.com/css2?${first.query}&amp;${second.query}&amp;display=swap">`,
    display: `'${first.name}', system-ui, sans-serif`,
    text: `'${second.name}', system-ui, sans-serif`,
  };
}
