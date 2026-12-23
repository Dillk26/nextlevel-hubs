#!/usr/bin/env node
// Builds one student homework page from the white-label template.
//
//   node sat-act/build-page.mjs --questions q.json --assignment a.json --out page.html [--brand b.json] [--encode]
//
// q.json      the writer's output: { "questions": [...] } or a bare array (schema: bench/sat-act/prompts.mjs)
// a.json      { id, title, exam, section, studentFirstName, tutorFirstName, note, dueDate, submit: { url, token } }
// --brand     brand settings (default: sat-act/brand/next-level.json); image paths are inlined as data URIs
// --encode    scrambles the questions in the page source so answers aren't readable with "view source"
//
// The page is refused (non-zero exit) if any question fails the checks in checkQuestions().
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
export const TEMPLATE_FILE = path.join(here, 'template', 'homework.html');
export const DEFAULT_BRAND = path.join(here, 'brand', 'next-level.json');

const MIME = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', svg: 'image/svg+xml' };

export function loadBrand(file = DEFAULT_BRAND) {
  const brand = JSON.parse(fs.readFileSync(file, 'utf8'));
  for (const key of ['logoOnDark', 'logoOnLight', 'icon']) {
    const value = brand[key];
    if (!value || /^(data:|https:)/.test(value)) continue;
    const p = path.resolve(path.dirname(file), value);
    const mime = MIME[path.extname(p).slice(1).toLowerCase()];
    if (!mime) throw new Error(`Unsupported brand image type: ${value}`);
    brand[key] = `data:${mime};base64,${fs.readFileSync(p).toString('base64')}`;
  }
  return brand;
}

const LETTERS = ['A', 'B', 'C', 'D', 'E'];
// The ACT labels even-numbered questions F, G, H, J (K); the page always shows A–E by position.
const ACT_LETTERS = { F: 'A', G: 'B', H: 'C', J: 'D', K: 'E' };
export function positionLetter(v) {
  const m = String(v ?? '').toUpperCase().replace(/CHOICE/g, ' ').match(/\b([A-HJK])\b/);
  return m ? ACT_LETTERS[m[1]] || m[1] : '';
}

// Models sometimes write HTML line breaks or entities; the page expects plain text (plus <u> for underlines).
const cleanText = (v) => String(v ?? '').replace(/<br\s*\/?>/gi, '\n').replace(/&nbsp;/g, ' ').replace(/\r\n?/g, '\n');

// The page sanitises SVG again before showing it; this is a second line of defence.
const cleanSvg = (svg) => String(svg).replace(/<script[\s\S]*?<\/script>/gi, '').replace(/\son\w+\s*=\s*("[^"]*"|'[^']*')/gi, '');

// Normalises the writer's questions and rejects anything a student page can't use safely.
export function checkQuestions(input) {
  const list = Array.isArray(input) ? input : input && input.questions;
  if (!Array.isArray(list) || !list.length) throw new Error('No questions found.');
  const problems = [];
  const ids = new Set();
  const out = list.map((q, i) => {
    const n = i + 1;
    const where = `question ${n}${q && q.id ? ` (${q.id})` : ''}`;
    if (!q || typeof q !== 'object') { problems.push(`${where}: not an object`); return null; }
    const type = q.type === 'grid_in' ? 'grid_in' : 'multiple_choice';
    const choices = Array.isArray(q.choices) ? q.choices.map(cleanText) : [];
    let answer = String(q.answer ?? '').trim();
    if (!cleanText(q.stem).trim()) problems.push(`${where}: empty question text`);
    if (type === 'multiple_choice') {
      if (choices.length < 2) problems.push(`${where}: multiple choice needs at least 2 choices`);
      const letter = positionLetter(answer);
      if (!LETTERS.slice(0, choices.length).includes(letter)) problems.push(`${where}: answer "${answer}" is not one of the choices`);
      else answer = letter;
    } else if (!answer) {
      problems.push(`${where}: missing answer`);
    }
    let id = String(q.id || `q${n}`);
    if (ids.has(id)) id = `${id}-${n}`;
    ids.add(id);
    const figure = q.figure && typeof q.figure === 'object' ? { ...q.figure } : { needed: false, svg: '' };
    if (typeof figure.svg === 'string') figure.svg = cleanSvg(figure.svg);
    if (figure.svgs) figure.svgs = figure.svgs.map(cleanSvg);
    return {
      id,
      exam: String(q.exam || ''),
      section: String(q.section || ''),
      domain: String(q.domain || ''),
      skill: String(q.skill || ''),
      difficulty: String(q.difficulty || ''),
      type,
      stem: cleanText(q.stem),
      choices,
      answer,
      accept: Array.isArray(q.accept) ? q.accept.map(String) : [],
      steps: Array.isArray(q.steps) ? q.steps.map(cleanText) : [],
      whyWrong: Array.isArray(q.whyWrong) ? q.whyWrong.filter((w) => w && w.reason).map((w) => ({ choice: positionLetter(w.choice) || String(w.choice || ''), reason: cleanText(w.reason) })) : [],
      commonMistake: cleanText(q.commonMistake),
      figure,
    };
  });
  if (problems.length) {
    const err = new Error(`The questions failed checks:\n- ${problems.join('\n- ')}`);
    err.problems = problems;
    throw err;
  }
  return out;
}

function encodeQuestions(questions, key) {
  const k = Buffer.from(String(key), 'utf8');
  const bytes = Buffer.from(JSON.stringify(questions), 'utf8');
  for (let i = 0; i < bytes.length; i++) bytes[i] ^= k[i % k.length];
  return bytes.toString('base64');
}

const escAttr = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

export function buildPage({ brand, assignment, questions, encode = false, template = fs.readFileSync(TEMPLATE_FILE, 'utf8') }) {
  if (!assignment || !assignment.id) throw new Error('assignment.id is required.');
  const qs = checkQuestions(questions);
  const data = { version: 1, brand, assignment };
  if (encode) data.questionsEncoded = encodeQuestions(qs, assignment.id);
  else data.questions = qs;
  // Safe inside <script type="application/json">: no "</script>", no line separators.
  const json = JSON.stringify(data).replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');

  const who = assignment.studentFirstName ? `${assignment.studentFirstName}\u2019s ` : '';
  const title = `${who}${assignment.exam ? `${assignment.exam} ` : ''}Homework${brand && brand.name ? ` \u00b7 ${brand.name}` : ''}`;
  const desc = [assignment.title, `${qs.length} questions`].filter(Boolean).join(' \u00b7 ');
  const head = [
    `<meta property="og:title" content="${escAttr(title)}">`,
    `<meta property="og:description" content="${escAttr(desc)}">`,
    brand && /^https:/.test(brand.icon || '') ? `<meta property="og:image" content="${escAttr(brand.icon)}">` : '',
  ].filter(Boolean).join('\n');

  const SLOT = '<script type="application/json" id="homework-data">__HOMEWORK_JSON__</script>';
  const parts = template.split(SLOT);
  if (parts.length !== 2) throw new Error(`The template must contain this data slot exactly once: ${SLOT}`);
  let html = parts[0] + SLOT.replace('__HOMEWORK_JSON__', () => json) + parts[1];
  html = html.replace('<title>Homework</title>', () => `<title>${escAttr(title)}</title>`);
  html = html.replace('<!--__HEAD_META__-->', () => head);
  const primary = brand && brand.colors && brand.colors.primary;
  if (primary) html = html.replace('<meta name="theme-color" content="#1D3445">', () => `<meta name="theme-color" content="${escAttr(primary)}">`);
  return html;
}

// ---------- CLI ----------
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const arg = (name, dflt) => {
    const i = process.argv.indexOf(`--${name}`);
    return i > -1 ? process.argv[i + 1] : dflt;
  };
  const qFile = arg('questions');
  const aFile = arg('assignment');
  const out = arg('out');
  if (!qFile || !aFile || !out) {
    console.error('usage: node sat-act/build-page.mjs --questions q.json --assignment a.json --out page.html [--brand b.json] [--encode]');
    process.exit(1);
  }
  try {
    const html = buildPage({
      brand: loadBrand(arg('brand', DEFAULT_BRAND)),
      assignment: JSON.parse(fs.readFileSync(aFile, 'utf8')),
      questions: JSON.parse(fs.readFileSync(qFile, 'utf8')),
      encode: process.argv.includes('--encode'),
    });
    fs.mkdirSync(path.dirname(path.resolve(out)), { recursive: true });
    fs.writeFileSync(out, html);
    console.log(`built ${out} (${(html.length / 1024).toFixed(0)} KB)`);
  } catch (err) {
    console.error(err.message);
    process.exit(1);
  }
}
