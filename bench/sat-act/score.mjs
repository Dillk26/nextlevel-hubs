// Scores a test run against the official answer keys (kept outside this repository).
//   node score.mjs --run results/<run> --keys /path/to/keys.json [--out scorecard.json]
// keys.json: { "math": [{ "id", "type", "answer", "difficulty", "skill" }, ...], "rw": [...] }
import fs from 'node:fs';
import path from 'node:path';

const arg = (name, dflt) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > -1 ? process.argv[i + 1] : dflt;
};
const runDir = arg('run');
const keysPath = arg('keys');
const outPath = arg('out');
if (!runDir || !keysPath) {
  console.error('usage: node score.mjs --run results/<run> --keys keys.json [--out scorecard.json]');
  process.exit(1);
}
const keys = Object.fromEntries(Object.entries(JSON.parse(fs.readFileSync(keysPath, 'utf8'))).filter(([, v]) => Array.isArray(v)));
const summary = JSON.parse(fs.readFileSync(path.join(runDir, 'summary.json'), 'utf8'));
const load = (name) => {
  const f = path.join(runDir, `${name}.json`);
  return fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : null;
};
const WRITERS = [...new Set(summary.calls.filter((c) => c.phase === 'writer').map((c) => c.writer))];

// ---------- answer normalising ----------
function letter(a) {
  const m = String(a || '').toUpperCase().replace(/CHOICE/g, '').match(/[A-D]/);
  return m ? m[0] : null;
}
function numeric(a) {
  let s = String(a ?? '').trim();
  s = s.replace(/\\\(|\\\)|\\\[|\\\]|\$/g, '').replace(/\\frac\{([^}]*)\}\{([^}]*)\}/g, '($1)/($2)');
  s = s.replace(/\^\\circ|\\circ|°|degrees?|\\,|\s/gi, '').replace(/,/g, '');
  if (!/^[-+0-9./()]+$/.test(s) || !s) return null;
  try {
    const v = Function(`"use strict"; return (${s});`)();
    return Number.isFinite(v) ? v : null;
  } catch {
    return null;
  }
}
function sameAnswer(type, a, b, acceptA = []) {
  if (type === 'multiple_choice') return letter(a) !== null && letter(a) === letter(b);
  const target = numeric(b);
  if (target === null) return String(a).trim() === String(b).trim();
  return [a, ...acceptA].some((x) => {
    const v = numeric(x);
    return v !== null && Math.abs(v - target) <= 1e-6 * Math.max(1, Math.abs(target));
  });
}
const normId = (id) => String(id || '').trim().toLowerCase();

// ---------- walkthrough ----------
function scoreWalk(packet, writer) {
  const out = load(`walk-${packet}.${writer}`);
  const check = load(`check.walk-${packet}.${writer}`);
  const key = keys[packet];
  const res = { packet, writer, delivered: !!out, found: 0, typeRight: 0, answerRight: 0, total: key.length, wrong: [], missing: [], checker: null };
  if (!out) return res;
  const byId = new Map(out.questions.map((q) => [normId(q.id), q]));
  const checkById = check ? new Map(check.answers.map((a) => [normId(a.id), a])) : null;
  let chkRight = 0, chkAgree = 0, chkFlagged = 0, chkN = 0, caughtWriterErrors = 0, missedWriterErrors = 0;
  for (const k of key) {
    const q = byId.get(normId(k.id));
    if (!q) { res.missing.push(k.id); continue; }
    res.found++;
    if (q.type === k.type) res.typeRight++;
    const ok = sameAnswer(k.type, q.answer, k.answer, q.accept);
    if (ok) res.answerRight++;
    else res.wrong.push({ id: k.id, difficulty: k.difficulty, writerAnswer: q.answer });
    if (checkById && checkById.get(normId(k.id))) {
      const c = checkById.get(normId(k.id));
      chkN++;
      const cRight = sameAnswer(k.type, c.answer, k.answer);
      const agree = sameAnswer(k.type, c.answer, q.answer, q.accept) || sameAnswer(k.type, q.answer, c.answer, []);
      if (cRight) chkRight++;
      if (agree) chkAgree++;
      if (c.problem) chkFlagged++;
      if (!ok && (!agree || c.problem)) caughtWriterErrors++;
      if (!ok && agree && !c.problem) missedWriterErrors++;
    }
  }
  if (checkById) res.checker = { solved: chkN, rightVsKey: chkRight, agreesWithWriter: chkAgree, flagged: chkFlagged, caughtWriterErrors, missedWriterErrors };
  return res;
}

// ---------- new questions ----------
const officialStems = [];
for (const w of WRITERS) for (const p of Object.keys(keys)) {
  const o = load(`walk-${p}.${w}`);
  if (o) for (const q of o.questions) officialStems.push(q.stem);
}
const words = (s) => new Set(String(s).toLowerCase().replace(/\\[a-z]+|[^a-z0-9 ]/g, ' ').split(/\s+/).filter((x) => x.length > 2));
function jaccard(a, b) {
  const A = words(a), B = words(b);
  if (!A.size || !B.size) return 0;
  let inter = 0;
  for (const x of A) if (B.has(x)) inter++;
  return inter / (A.size + B.size - inter);
}

function scoreGen(packet, writer) {
  const out = load(`gen-${packet}.${writer}`);
  const check = load(`check.gen-${packet}.${writer}`);
  const res = { packet, writer, delivered: !!out };
  if (!out) return res;
  const qs = out.questions;
  const count = (f) => qs.reduce((m, q) => ((m[f(q)] = (m[f(q)] || 0) + 1), m), {});
  const formatIssues = [];
  for (const q of qs) {
    const issues = [];
    if (q.type === 'multiple_choice') {
      if (q.choices.length !== 4) issues.push(`${q.choices.length} choices`);
      if (!letter(q.answer)) issues.push('answer not A-D');
      if (q.whyWrong.length !== 3) issues.push(`${q.whyWrong.length} whyWrong`);
    } else {
      if (q.choices.length) issues.push('grid_in has choices');
      if (numeric(q.answer) === null) issues.push(`non-numeric answer "${q.answer}"`);
    }
    if (q.steps.length < 3 || q.steps.length > 6) issues.push(`${q.steps.length} steps`);
    if (q.figure.needed && !/^\s*<svg[\s>]/i.test(q.figure.svg)) issues.push('figure needed but no svg');
    if (issues.length) formatIssues.push({ id: q.id, issues });
  }
  const checkById = check ? new Map(check.answers.map((a) => [normId(a.id), a])) : null;
  const disagreements = [];
  let agree = 0, flagged = 0;
  if (checkById) for (const q of qs) {
    const c = checkById.get(normId(q.id));
    if (!c) { disagreements.push({ id: q.id, writer: q.answer, checker: '(missing)' }); continue; }
    const same = sameAnswer(q.type, c.answer, q.answer, []) || sameAnswer(q.type, q.answer, c.answer, q.accept);
    if (same) agree++;
    if (c.problem) flagged++;
    if (!same || c.problem) disagreements.push({ id: q.id, difficulty: q.difficulty, writer: q.answer, checker: c.answer, confidence: c.confidence, problem: c.problem });
  }
  const maxSimilarity = Math.max(0, ...qs.map((q) => Math.max(0, ...officialStems.map((s) => jaccard(q.stem, s)))));
  return {
    ...res,
    questions: qs.length,
    difficulty: count((q) => q.difficulty),
    type: count((q) => q.type),
    skill: count((q) => q.skill),
    figures: qs.filter((q) => q.figure.needed).length,
    formatIssues,
    checker: checkById ? { agree, of: qs.length, flagged } : null,
    disagreements,
    maxSimilarityToOfficial: +maxSimilarity.toFixed(2),
  };
}

// ---------- cost and time ----------
function money(calls) {
  return {
    usd: +calls.reduce((s, c) => s + (c.costUsd || 0), 0).toFixed(3),
    seconds: +calls.reduce((s, c) => s + (c.seconds || 0), 0).toFixed(0),
    inputTokens: calls.reduce((s, c) => s + (c.inputTokens || 0), 0),
    outputTokens: calls.reduce((s, c) => s + (c.outputTokens || 0), 0),
  };
}

const card = { runId: summary.runId, spentUsd: summary.spentUsd, budgetUsd: summary.budgetUsd, walkthrough: [], generate: [], cost: {}, perCall: [], failures: [] };
for (const w of WRITERS) for (const p of Object.keys(keys)) card.walkthrough.push(scoreWalk(p, w));
for (const w of WRITERS) for (const p of Object.keys(keys)) card.generate.push(scoreGen(p, w));
for (const w of WRITERS) {
  card.cost[w] = money(summary.calls.filter((c) => c.phase === 'writer' && c.writer === w));
  card.cost[`checker-on-${w}`] = money(summary.calls.filter((c) => c.phase === 'checker' && c.writer === w));
}
card.perCall = summary.calls.map((c) => ({ file: c.file, ok: c.ok, usd: c.costUsd, seconds: c.seconds, in: c.inputTokens, out: c.outputTokens, think: c.thinkingTokens, stop: c.stopReason, schemaMode: c.schemaMode, error: c.error }));
card.failures = summary.calls.filter((c) => !c.ok).map((c) => ({ file: c.file, error: c.error }));

if (outPath) fs.writeFileSync(outPath, JSON.stringify(card, null, 2));

// ---------- printout ----------
const lines = [];
lines.push(`Run ${card.runId}: spent $${card.spentUsd} of $${card.budgetUsd}`);
lines.push('\nWALKTHROUGH (answers vs official key)');
for (const r of card.walkthrough) {
  lines.push(`  ${r.writer.padEnd(7)} ${r.packet.padEnd(5)} found ${r.found}/${r.total}  type ${r.typeRight}/${r.total}  correct ${r.answerRight}/${r.total}` +
    (r.wrong.length ? `  wrong: ${r.wrong.map((x) => `${x.id}(${x.difficulty}) said ${x.writerAnswer}`).join(', ')}` : '') +
    (r.missing.length ? `  missing: ${r.missing.join(', ')}` : '') +
    (r.checker ? `\n          checker: right ${r.checker.rightVsKey}/${r.checker.solved}, agrees with writer ${r.checker.agreesWithWriter}, flagged ${r.checker.flagged}, caught writer errors ${r.checker.caughtWriterErrors}, missed ${r.checker.missedWriterErrors}` : ''));
}
lines.push('\nNEW QUESTIONS');
for (const r of card.generate) {
  if (!r.delivered) { lines.push(`  ${r.writer.padEnd(7)} ${r.packet.padEnd(5)} not delivered`); continue; }
  lines.push(`  ${r.writer.padEnd(7)} ${r.packet.padEnd(5)} ${r.questions} questions  difficulty ${JSON.stringify(r.difficulty)}  type ${JSON.stringify(r.type)}  figures ${r.figures}  format issues ${r.formatIssues.length}  max similarity to official ${r.maxSimilarityToOfficial}` +
    (r.checker ? `\n          checker agrees ${r.checker.agree}/${r.checker.of}, flagged ${r.checker.flagged}` : '') +
    (r.disagreements.length ? `\n          to review: ${r.disagreements.map((d) => `${d.id} writer ${d.writer} vs checker ${d.checker}${d.problem ? ` [${d.problem.slice(0, 80)}]` : ''}`).join(' | ')}` : ''));
}
lines.push('\nCOST AND TIME');
for (const [k, v] of Object.entries(card.cost)) lines.push(`  ${k.padEnd(18)} $${v.usd}  ${v.seconds}s  in ${v.inputTokens}  out+thinking ${v.outputTokens}`);
if (card.failures.length) {
  lines.push('\nFAILURES');
  for (const f of card.failures) lines.push(`  ${f.file}: ${f.error}`);
}
console.log(lines.join('\n'));
