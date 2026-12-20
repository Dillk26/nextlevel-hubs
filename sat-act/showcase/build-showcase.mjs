// Builds the shareable sample-questions page from one or more model-test runs.
//   node sat-act/showcase/build-showcase.mjs <bench results dir> [<more results dirs>] [--exclude exclusions.json] [--page page.json] [--out file.html]
// Each question set is read from the last listed run that has it (so a later run can add or replace a set).
// page.json (optional): { view: "pairs"|"list", badge, title, intro, howTitle, how: [..], backUrl, backLabel }
// exclusions.json: [{ "file": "show-sat-math.gemini", "id": "sm-3", "reason": "..." }] - questions left off the page.
// notes.json (--notes): [{ "file": "show-act-science.gemini", "id": "sci-4", "note": "..." }] - a short warning shown on that question.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadBrand, checkQuestions } from '../build-page.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const argv = process.argv.slice(2);
const opt = (n) => { const i = argv.indexOf(`--${n}`); return i > -1 ? argv[i + 1] : null; };
const runDirs = [];
for (let i = 0; i < argv.length; i++) { if (argv[i].startsWith('--')) { i++; continue; } runDirs.push(argv[i]); }
if (!runDirs.length) { console.error('usage: node build-showcase.mjs <results dir> [<more results dirs>] [--exclude file] [--page file] [--out file]'); process.exit(1); }
const runDirFor = (file) => runDirs.filter((d) => fs.existsSync(path.join(d, file))).pop();
const out = opt('out') || path.join(here, 'index.html');
const exclusions = opt('exclude') ? JSON.parse(fs.readFileSync(opt('exclude'), 'utf8')) : [];
const notes = opt('notes') ? JSON.parse(fs.readFileSync(opt('notes'), 'utf8')) : [];
const page = opt('page') ? JSON.parse(fs.readFileSync(opt('page'), 'utf8')) : null;

const SETS = [
  { file: 'show-sat-math', group: 'SAT Math' },
  { file: 'show-sat-rw', group: 'SAT Reading & Writing' },
  { file: 'show-act', group: 'ACT' },
  { file: 'show-act-science', group: 'ACT Science' },
];
const WRITERS = [
  { id: 'gemini', label: 'Gemini 4 Neon', vendor: 'Google' },
  { id: 'opus', label: 'Claude Opus 5.5', vendor: 'Anthropic' },
];

const letter = (v) => { const m = String(v ?? '').toUpperCase().match(/[A-E]/); return m ? m[0] : null; };
function num(v) {
  let s = String(v ?? '').replace(/\\\(|\\\)|\$/g, '').replace(/\\[dt]?frac\{([^{}]*)\}\{([^{}]*)\}/g, '$1/$2').replace(/\\circ|°|\s|,/g, '').replace(/[()]/g, '');
  const m = s.match(/^([-+]?)(\d*\.?\d+)(?:\/(\d*\.?\d+))?$/);
  if (!m) return null;
  const x = parseFloat(m[2]) / (m[3] ? parseFloat(m[3]) : 1);
  return m[1] === '-' ? -x : x;
}
const agrees = (q, a) => (q.type === 'grid_in'
  ? [q.answer, ...(q.accept || [])].map(num).some((t) => t !== null && num(a) !== null && Math.abs(t - num(a)) < 1e-6 * Math.max(1, Math.abs(t)))
  : letter(a) === letter(q.answer));

const items = [];
const skipped = [];
for (const set of SETS) {
  for (const w of WRITERS) {
    const runDir = runDirFor(`${set.file}.${w.id}.json`);
    if (!runDir) { console.log(`missing ${set.file}.${w.id}`); continue; }
    const f = path.join(runDir, `${set.file}.${w.id}.json`);
    const qs = checkQuestions(JSON.parse(fs.readFileSync(f, 'utf8')));
    const cf = path.join(runDir, `check.${set.file}.${w.id}.json`);
    const check = fs.existsSync(cf) ? new Map(JSON.parse(fs.readFileSync(cf, 'utf8')).answers.map((a) => [String(a.id), a])) : new Map();
    for (const q of qs) {
      const ex = exclusions.find((e) => e.file === `${set.file}.${w.id}` && e.id === q.id);
      if (ex) { skipped.push({ ...ex, stem: q.stem.slice(0, 80) }); continue; }
      const c = check.get(String(q.id));
      const note = notes.find((x) => x.file === `${set.file}.${w.id}` && x.id === q.id);
      items.push({ ...q, group: set.group, writer: w.id, writerLabel: w.label, checked: c ? agrees(q, c.answer) && !c.problem : null, ...(note ? { note: note.note } : {}) });
    }
  }
}

const brand = loadBrand();
const data = {
  brand: { name: brand.name, website: brand.website, logo: brand.logoOnLight, icon: brand.icon, colors: brand.colors },
  writers: WRITERS,
  groups: SETS.map((s) => s.group),
  items,
  ...(page ? { page } : {}),
};
const json = JSON.stringify(data).replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
const template = fs.readFileSync(path.join(here, 'showcase-template.html'), 'utf8');
const SLOT = '<script type="application/json" id="showcase-data">__SHOWCASE_JSON__</script>';
if (template.split(SLOT).length !== 2) throw new Error('showcase-template.html must contain the data slot once');
fs.writeFileSync(out, template.replace(SLOT, () => SLOT.replace('__SHOWCASE_JSON__', json)));
console.log(`built ${path.relative(process.cwd(), out)}: ${items.length} questions (${items.filter((i) => i.checked === true).length} confirmed by the checker)${skipped.length ? `; left out ${skipped.length}` : ''}${items.some((i) => i.note) ? `; ${items.filter((i) => i.note).length} with a note` : ''}`);
for (const s of skipped) console.log(`  left out ${s.file} ${s.id}: ${s.reason}`);
