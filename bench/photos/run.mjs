// Tests how well tilted and curled photos are read, with real AI calls. Runs on GitHub (bench-photos.yml), never on main.
//
//   node run.mjs <photos folder from make.py> <results folder>
//
// run-request.json says what to run:
//   writers  [{ version: "live" | "new", photo, as }]   the whole builder on one photo. "live" is the code on main (in ../../live)
//   checks   [{ kind, photos, drawings, prep, repeats, as }]   the answer checker alone (a fraction of a cent per call)
//            kind      together: solves with the photo and the AI's drawing (as on main) | alone: with the photo only
//                      drawings: compares each drawing with the photo
//            drawings  right | misread (every value read straight across the tilted photo)
//            prep      taken (as on main) | levelled
//   as          jpg (the default) | pdf: the same photo on a PDF page
//   budgetUsd   nothing starts that could go over it; a builder run is counted as RESERVE until its real cost is known,
//               and it is stopped after LIMIT minutes, so a stuck one can't keep spending
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { execFileSync, spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { callClaude, costOf } from '../../sat-act/lib/models.mjs';
import { positionLetter } from '../../sat-act/build-page.mjs';
import * as P from '../../sat-act/lib/prompts.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(here, '../..');
const LIVE = path.join(ROOT, 'live');
const [shots, out] = process.argv.slice(2).map((p) => path.resolve(p));
const request = JSON.parse(fs.readFileSync(path.join(here, 'run-request.json'), 'utf8'));
const cases = JSON.parse(fs.readFileSync(path.join(shots, 'cases.json'), 'utf8'));
const CHECKER = 'claude-haiku-5-5';
const LIMIT = 5; // minutes; a normal builder run takes about 2
const RESERVE = 1; // dollars; more than Gemini can write in LIMIT minutes (at the fastest speed seen, 86 cents)
fs.mkdirSync(out, { recursive: true });

let spent = 0;
const log = (msg) => console.log(`[${new Date().toISOString().slice(11, 19)}] ${msg}`);
// The results are saved to a public repository.
const noKeys = (text) => [process.env.ANTHROPIC_API_KEY, process.env.GEMINI_API_KEY].filter(Boolean).reduce((t, key) => t.split(key.trim()).join('(key)'), text);
const live = await import(path.join(LIVE, 'sat-act/lib/prompts.mjs'));

// ---------------------------------------------------------------- the whole builder

// Hands the builder its uploads, as the Sheet's script would.
const door = http.createServer((req, res) => {
  const name = new URL(req.url, 'http://x').searchParams.get('fileId');
  res.setHeader('Content-Type', 'application/json');
  res.end(JSON.stringify({ ok: true, name, mimeType: name.endsWith('.pdf') ? 'application/pdf' : 'image/jpeg', base64: fs.readFileSync(path.join(shots, name)).toString('base64') }));
}).listen(0, '127.0.0.1');
await new Promise((r) => door.once('listening', r));

const questionsOf = (html) => { // the page keeps them scrambled with the assignment's ID
  const { questionsEncoded, assignment: { id } } = JSON.parse(html.match(/id="homework-data">(.*?)<\/script>/s)[1]);
  return JSON.parse(Buffer.from(questionsEncoded, 'base64').map((byte, i) => byte ^ id.charCodeAt(i % id.length)).toString());
};

async function build({ version, photo, as = 'jpg' }, n) {
  const dir = path.join(out, `writer-${n}-${version}-${photo}`);
  fs.mkdirSync(dir, { recursive: true });
  const job = { assignmentId: `test-${n}`, slug: `test-${n}`, modes: ['walkthrough'], sections: [{ name: cases[photo].section, domains: [] }], count: 1, fileIds: [`${photo}.${as}`], webAppUrl: `http://127.0.0.1:${door.address().port}/`, sheetName: 'Test', row: 2, token: 'test', submitToken: 'test', title: photo };
  fs.writeFileSync(path.join(dir, 'job.json'), JSON.stringify(job));
  const code = path.join(version === 'live' ? LIVE : ROOT, 'sat-act/worker.mjs');
  await new Promise((resolve) => {
    const child = spawn('node', [code, '--local', path.join(dir, 'job.json'), '--out', dir], { stdio: ['ignore', 'pipe', 'pipe'], timeout: LIMIT * 60000 });
    let all = '';
    const keep = (c) => { all += c; fs.writeFileSync(path.join(dir, 'log.txt'), noKeys(all)); }; // as it comes, so a stuck run leaves its log
    child.stdout.on('data', keep);
    child.stderr.on('data', keep);
    child.on('close', resolve);
  });
  if (!fs.existsSync(path.join(dir, '.build_result.json'))) throw new Error(`no result within ${LIMIT} minutes`);
  const result = JSON.parse(fs.readFileSync(path.join(dir, '.build_result.json'), 'utf8'));
  if (!result.ok) { spent += RESERVE; return { version, photo, error: result.error }; } // the cost of a failed run isn't reported
  spent += result.costUsd;
  const questions = questionsOf(fs.readFileSync(path.join(dir, result.pagePath), 'utf8'));
  fs.writeFileSync(path.join(dir, 'questions.json'), JSON.stringify(questions, null, 1));
  fs.rmSync(path.join(dir, 'hw'), { recursive: true });
  const answers = Object.fromEntries(cases[photo].questions.map((k) => {
    const q = questions.find((x) => String(x.id).replace(/\D/g, '') === k.id);
    return [k.id, q ? `${q.answer}${positionLetter(q.answer) === k.answer ? '' : ` WRONG (${k.answer})`}` : 'MISSING'];
  }));
  return { version, photo, answers, flags: result.checker.flags, checker: `${result.checker.agree}/${result.checker.total}`, costUsd: result.costUsd, seconds: result.durationSec };
}

// ---------------------------------------------------------------- the checker alone

const python = process.env.PYTHON || 'python3';
const prepared = new Map();
function upload({ photo, prep, as }) {
  const key = `${photo}-${prep}.${as}`;
  if (!prepared.has(key)) {
    const [from, file] = [path.join(shots, `${photo}.${as}`), path.join(shots, `prepared-${key}`)];
    if (as === 'pdf' && prep === 'taken') fs.copyFileSync(from, file); // main sends PDFs as they are
    else log(`  ${key}: ${execFileSync(python, [path.join(prep === 'taken' ? LIVE : ROOT, 'sat-act/tools/prep_images.py'), from, file]).toString().trim()}`);
    prepared.set(key, fs.readFileSync(file).toString('base64'));
  }
  const source = { type: 'base64', media_type: as === 'pdf' ? 'application/pdf' : 'image/jpeg', data: prepared.get(key) };
  return { type: as === 'pdf' ? 'document' : 'image', source };
}

async function ask({ kind, photo, drawings, prep, as }) {
  const { questions, right, misread } = cases[photo];
  const svg = drawings === 'misread' ? misread : right;
  const page = upload({ photo, prep, as });
  let text;
  let system = P.SYSTEM_CHECKER;
  let schema = P.CHECK_SCHEMA;
  if (kind === 'drawings') {
    system = P.SYSTEM_DRAWINGS;
    schema = P.DRAWINGS_SCHEMA;
    text = `${P.CHECK_DRAWINGS}\n\nDRAWINGS:\n${JSON.stringify(Object.keys(svg).map((f, i) => ({ id: `drawing-${i + 1}`, usedBy: questions.filter((q) => q.figures.includes(f)).map((q) => q.id), svg: svg[f] })), null, 1)}`;
  } else {
    const blind = questions.map((q) => ({ id: q.id, type: q.type, stem: q.stem, choices: q.choices, ...(kind === 'together' ? { figureSvg: q.figures.map((f) => svg[f]).join('\n') } : {}) }));
    text = `${kind === 'together' ? live.CHECK_WALK : P.CHECK_WALK}\n\nQUESTIONS:\n${JSON.stringify(blind, null, 1)}`;
  }
  const res = await callClaude({ model: CHECKER, effort: 'high', system, messages: [{ role: 'user', content: [page, { type: 'text', text }] }], schema });
  const costUsd = costOf(CHECKER, res.inputTokens, res.outputTokens);
  spent += costUsd;
  const base = { kind, photo, as, drawings, prep, costUsd, seconds: res.seconds, inputTokens: res.inputTokens, outputTokens: res.outputTokens };
  if (!res.ok) return { ...base, error: res.stop };
  const json = JSON.parse(res.text);
  if (kind === 'drawings') return { ...base, drawingsSeen: json.drawings, flagged: json.drawings.filter((d) => d.problem.trim()).length, of: Object.keys(svg).length };
  return { ...base, answers: json.answers, correct: questions.filter((q) => (json.answers.find((a) => a.id === q.id) || {}).answer?.trim()[0] === q.answer).length, notes: json.answers.filter((a) => a.problem).length, of: questions.length };
}

// ---------------------------------------------------------------- run

const results = { requested: request.note, writers: [], checks: [] };
const save = () => fs.writeFileSync(path.join(out, 'results.json'), noKeys(JSON.stringify({ ...results, spentUsd: +spent.toFixed(4) }, null, 1)));

const queue = (request.checks || []).flatMap((c) => c.photos.flatMap((photo) => c.prep.flatMap((prep) => c.drawings.flatMap((drawings) => Array.from({ length: c.repeats || 1 }, () => ({ kind: c.kind, photo, as: c.as || 'jpg', prep, drawings }))))))
  .filter((t) => t.drawings !== 'misread' || Object.keys(cases[t.photo].right).some((f) => cases[t.photo].right[f] !== cases[t.photo].misread[f])); // a straight photo has nothing to misread
for (const task of queue) upload(task);
await Promise.all(Array.from({ length: 8 }, async () => {
  while (queue.length) {
    const task = queue.shift();
    if (spent + 0.05 > request.budgetUsd) { results.checks.push({ ...task, error: 'budget' }); continue; }
    results.checks.push(await ask(task).catch((err) => ({ ...task, error: String(err.message).slice(0, 300) })));
  }
}));
const groups = new Map();
for (const r of results.checks) {
  const key = `${r.kind} | ${r.prep} ${r.as === 'pdf' ? 'photo in a PDF' : 'photo'} | ${r.drawings} drawings`;
  const g = groups.get(key) || groups.set(key, { runs: 0, good: 0, of: 0, notes: 0, errors: 0 }).get(key);
  g.runs++;
  if (r.error) g.errors++;
  else { g.good += r.kind === 'drawings' ? r.flagged : r.correct; g.of += r.of; g.notes += r.notes || 0; }
}
for (const [key, g] of [...groups].sort()) log(`${key}: ${key.startsWith('drawings') ? `flagged ${g.good} of ${g.of}` : `right answer ${g.good} of ${g.of}, notes ${g.notes}`} (${g.runs} calls${g.errors ? `, ${g.errors} failed` : ''})`);
log(`checker calls: $${spent.toFixed(3)}`);
save();

// Three builds at a time, as long as all of them together fit in the budget.
const jobs = (request.writers || []).map((job, i) => ({ ...job, n: i + 1 }));
let running = 0;
await Promise.all(Array.from({ length: 3 }, async () => {
  while (jobs.length) {
    if (spent + (running + 1) * RESERVE > request.budgetUsd) {
      if (!running) for (const { n, ...job } of jobs.splice(0)) { log(`skipped ${job.version} ${job.photo}: could go over the budget`); results.writers.push({ ...job, error: 'budget' }); }
      else await new Promise((r) => setTimeout(r, 1000));
      continue;
    }
    const { n, ...job } = jobs.shift();
    running++;
    const r = { ...job, ...await build(job, n).catch((err) => { spent += RESERVE; return { error: String(err.message).slice(0, 300) }; }) };
    running--;
    results.writers.push(r);
    log(`${job.version} | ${job.photo}${job.as === 'pdf' ? ' in a PDF' : ''}: ${r.error || `${JSON.stringify(r.answers)} | checker ${r.checker}, ${r.flags.length} flagged | $${r.costUsd} | ${r.seconds}s`} | so far $${spent.toFixed(3)}`);
    save();
  }
}));
log(`total: $${spent.toFixed(3)} of $${request.budgetUsd}`);
save();
door.close();
