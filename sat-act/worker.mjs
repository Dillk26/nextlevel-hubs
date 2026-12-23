#!/usr/bin/env node
// SAT/ACT homework builder. Runs in GitHub Actions on repository_dispatch "build-sat-act-hw".
//
//   node sat-act/worker.mjs              build from CLIENT_PAYLOAD; writes hw/<slug>/index.html and .build_result.json
//   node sat-act/worker.mjs --callback   posts .build_result.json back to the Apps Script web app
//   node sat-act/worker.mjs --local job.json --fake writer.json [--fake-bank bank.json] [--out dir]
//                                        offline test: no Apps Script, no API calls; every writer answer comes from
//                                        writer.json and bank questions from bank.json
//
// A request has one or more sections (job.sections) and one or more homework types (job.modes):
//   walkthrough  every question on the uploaded pages, first on the page
//   bank         approved questions from the question bank (no AI)
//   generate     new questions written by the AI
// "count" is the number of bank + new questions, split evenly across the sections. With both bank and
// new picked, about half come from the bank and the AI writes the rest (plus any the bank is short).
//
// Flow: get the questions -> make sure none were skipped and every one is valid -> Haiku solves the
// walkthrough and new ones blind and disagreements are flagged for review -> the questions go into the
// fixed template -> one page per assignment.
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { buildPage, loadBrand, checkQuestions, positionLetter } from './build-page.mjs';
import { callGemini, callClaude, geminiUploadFile, costOf, providerOf } from './lib/models.mjs';
import * as P from './lib/prompts.mjs';
import { sectionInfo } from './lib/taxonomy.mjs';
import { drawingsOf, shareFigures } from './lib/figures.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(here, '..');
const RESULT_FILE = path.join(ROOT, '.build_result.json');
const PUBLISH_MARKER = path.join(ROOT, '.publish_ok');
const WRITER_MODEL = (process.env.SATACT_WRITER_MODEL || 'gemini-4-neon').trim();
const CHECKER_MODEL = (process.env.SATACT_CHECKER_MODEL || 'claude-haiku-5-5').trim();
const THINKING = (process.env.SATACT_THINKING || 'HIGH').trim();
const INLINE_LIMIT = 14 * 1024 * 1024;

const argv = process.argv.slice(2);
const flag = (name) => argv.includes(`--${name}`);
const opt = (name) => { const i = argv.indexOf(`--${name}`); return i > -1 ? argv[i + 1] : null; };
const log = (msg) => console.log(`[${new Date().toISOString().slice(11, 19)}] ${msg}`);

// ---------------------------------------------------------------- job

// The request comes from the event file GitHub writes on the runner (GITHUB_EVENT_PATH), so its private
// codes never appear in the build log, which anyone can read on a public repository.
// CLIENT_PAYLOAD (an environment variable) still works for local runs and older workflow files.
function readJob() {
  if (opt('local')) return JSON.parse(fs.readFileSync(opt('local'), 'utf8'));
  let payload = {};
  if (process.env.CLIENT_PAYLOAD) payload = JSON.parse(process.env.CLIENT_PAYLOAD);
  else if (process.env.GITHUB_EVENT_PATH && fs.existsSync(process.env.GITHUB_EVENT_PATH)) payload = JSON.parse(fs.readFileSync(process.env.GITHUB_EVENT_PATH, 'utf8')).client_payload || {};
  return payload.job || payload;
}

const MODES = ['walkthrough', 'bank', 'generate'];

// Accepts the current shape ({ modes: [...], sections: [{ name, domains }] }) and the older
// single-choice one ({ mode, sectionName, domains }).
function normalizeJob(job) {
  const modes = (Array.isArray(job.modes) && job.modes.length ? job.modes : job.mode ? [job.mode] : []).map(String);
  const raw = Array.isArray(job.sections) && job.sections.length ? job.sections : job.sectionName ? [{ name: job.sectionName, domains: job.domains || [] }] : [];
  const sections = raw.map((s) => (typeof s === 'string' ? { name: s, domains: [] } : { name: String(s.name || ''), domains: Array.isArray(s.domains) ? s.domains.map(String) : [] }));
  return { ...job, modes, sections };
}

function checkJob(job) {
  const need = ['assignmentId', 'slug'];
  if (!opt('local')) need.push('webAppUrl', 'token', 'sheetName', 'row', 'submitToken');
  const missing = need.filter((k) => job[k] === undefined || job[k] === null || job[k] === '');
  if (missing.length) throw new Error(`Job is missing: ${missing.join(', ')}`);
  if (!job.modes.length) throw new Error('No homework type was picked.');
  const badMode = job.modes.find((m) => !MODES.includes(m));
  if (badMode) throw new Error(`Unknown homework type "${badMode}"`);
  if (!job.sections.length) throw new Error('No test section was picked.');
  const badSection = job.sections.find((s) => !sectionInfo(s.name));
  if (badSection) throw new Error(`Unknown section "${badSection.name}"`);
  if (!/^[a-z0-9-]{3,60}$/.test(job.slug)) throw new Error(`Unsafe slug "${job.slug}"`);
  if (job.modes.includes('walkthrough') && !(job.fileIds || []).length && !opt('local')) throw new Error('Walkthrough needs at least one uploaded file.');
}

// Splits n into k near-equal whole parts, larger parts first: 10 over 3 -> [4, 3, 3].
function splitEvenly(n, k) {
  const base = Math.floor(n / k);
  return Array.from({ length: k }, (_, i) => base + (i < n % k ? 1 : 0));
}

// How many bank and new questions each section gets.
function practicePlan(job) {
  const wantNew = job.modes.includes('generate');
  const wantBank = job.modes.includes('bank');
  if (!wantNew && !wantBank) return [];
  const total = Math.max(1, Math.min(30, Number(job.count) || 10));
  const shares = splitEvenly(total, job.sections.length);
  return job.sections
    .map((s, i) => {
      const bank = wantBank ? (wantNew ? Math.floor(shares[i] / 2) : shares[i]) : 0;
      return { name: s.name, domains: [...s.domains], bank, fresh: shares[i] - bank, bankQuestions: [], newQuestions: [] };
    })
    .filter((p) => p.bank + p.fresh > 0);
}

// The request section a walkthrough question belongs to, from the exam and section the writer gave it.
function sectionOf(job, q) {
  const infos = job.sections.map((s) => sectionInfo(s.name));
  if (infos.length === 1) return infos[0];
  const exam = String(q.exam || '').toLowerCase();
  const section = String(q.section || '').toLowerCase();
  let best = infos[0];
  let bestScore = -1;
  for (const info of infos) {
    const s = info.section.toLowerCase();
    const score = (exam === info.exam.toLowerCase() ? 2 : 0) + (section && (section === s || section.includes(s) || s.includes(section)) ? 1 : 0);
    if (score > bestScore) { best = info; bestScore = score; }
  }
  return best;
}

// With a walkthrough and no topics picked, practice questions follow the homework's own topics and skills.
function walkthroughFocus(walk, name) {
  const info = sectionInfo(name);
  const mine = walk.filter((q) => q.exam === info.exam && q.section === info.section);
  return {
    domains: [...new Set(mine.map((q) => q.domain).filter((d) => info.domains[d] !== undefined))],
    skills: [...new Set(mine.map((q) => q.skill).filter(Boolean))].slice(0, 8),
  };
}

// ---------------------------------------------------------------- uploads (walkthrough)

const MIME_BY_EXT = { pdf: 'application/pdf', jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', gif: 'image/gif', heic: 'image/heic', heif: 'image/heif' };

async function fetchUploads(job) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'satact-'));
  const files = [];
  for (let i = 0; i < job.fileIds.length; i++) {
    const fileId = job.fileIds[i];
    const url = `${job.webAppUrl}?action=getFile&sheet=${encodeURIComponent(job.sheetName)}&row=${encodeURIComponent(job.row)}&token=${encodeURIComponent(job.token)}&fileId=${encodeURIComponent(fileId)}`;
    const res = await fetch(url, { redirect: 'follow' });
    const body = await res.json().catch(() => ({}));
    if (!body.ok) throw new Error(`Could not fetch uploaded file ${i + 1}: ${body.error || `HTTP ${res.status}`}`);
    const buffer = Buffer.from(body.base64, 'base64');
    const ext = String(body.name || '').split('.').pop().toLowerCase();
    const mimeType = (body.mimeType && body.mimeType !== 'application/octet-stream') ? body.mimeType : (MIME_BY_EXT[ext] || 'application/octet-stream');
    const file = { n: i + 1, name: body.name || `upload-${i + 1}`, mimeType, buffer };
    const isPdf = mimeType === 'application/pdf';
    if (!isPdf && !mimeType.startsWith('image/')) throw new Error(`Unsupported upload type for ${file.name}: ${mimeType}. Upload photos or PDFs.`);
    // Photos: rotate, level, convert (HEIC -> JPEG) and size-cap; Claude needs JPEG/PNG. PDFs: level the pages that are photos.
    const src = path.join(dir, `in-${i + 1}.${isPdf ? 'pdf' : ext || 'img'}`);
    const dst = path.join(dir, `out-${i + 1}.${isPdf ? 'pdf' : 'jpg'}`);
    fs.writeFileSync(src, buffer);
    try {
      const did = execFileSync('python3', [path.join(here, 'tools', 'prep_images.py'), src, dst], { stdio: ['ignore', 'pipe', 'pipe'] });
      if (!isPdf) file.jpeg = fs.readFileSync(dst);
      else if (fs.existsSync(dst)) file.buffer = fs.readFileSync(dst);
      log(`  upload ${file.n}: ${String(did).trim()}`);
    } catch (err) {
      log(`  could not prepare ${file.name} (${String(err.stderr || err.message).trim().slice(0, 120)}); sending the original`);
    }
    log(`  upload ${file.n}: ${file.name} (${mimeType}, ${(buffer.length / 1024).toFixed(0)} KB)`);
    files.push(file);
  }
  return files;
}

async function geminiFileParts(files) {
  const total = files.reduce((s, f) => s + (f.jpeg || f.buffer).length, 0);
  const parts = [];
  for (const f of files) {
    const data = f.jpeg || f.buffer;
    const mimeType = f.jpeg ? 'image/jpeg' : f.mimeType;
    parts.push({ text: `Upload ${f.n}:` });
    if (total <= INLINE_LIMIT) parts.push({ inlineData: { mimeType, data: data.toString('base64') } });
    else parts.push({ fileData: { mimeType, fileUri: await geminiUploadFile(data, mimeType, f.name) } });
  }
  return parts;
}

function claudeFileBlocks(files) {
  const blocks = [];
  for (const f of files) {
    if (f.mimeType === 'application/pdf') blocks.push({ type: 'document', source: { type: 'base64', media_type: 'application/pdf', data: f.buffer.toString('base64') } });
    else if (f.jpeg) blocks.push({ type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: f.jpeg.toString('base64') } });
    else if (['image/jpeg', 'image/png', 'image/webp', 'image/gif'].includes(f.mimeType) && f.buffer.length < 5e6) blocks.push({ type: 'image', source: { type: 'base64', media_type: f.mimeType, data: f.buffer.toString('base64') } });
  }
  return blocks;
}

// ---------------------------------------------------------------- writer

function parseJson(text, who) {
  try { return JSON.parse(text); } catch (err) { throw new Error(`${who} returned invalid JSON (${err.message})`); }
}

// One conversation with the writer model; follow-up turns reuse the history so the model keeps its context.
// In an offline test (--fake) every turn answers with the same saved writer output.
function writerSession(job, files, usage) {
  if (opt('fake')) {
    const fake = JSON.parse(fs.readFileSync(opt('fake'), 'utf8'));
    return async () => ({ inventory: (fake.inventory || []).map(String), questions: structuredClone(fake.questions || fake) });
  }
  const provider = providerOf(WRITER_MODEL);
  const history = [];
  let fileParts = null;
  return async function turn(text) {
    let res;
    if (provider === 'gemini') {
      if (!history.length) {
        fileParts = files.length ? await geminiFileParts(files) : [];
        history.push({ role: 'user', parts: [...fileParts, { text }] });
      } else history.push({ role: 'user', parts: [{ text }] });
      for (let attempt = 1; ; attempt++) {
        res = await callGemini({ model: WRITER_MODEL, thinkingLevel: THINKING, system: P.SYSTEM_WRITER, contents: history, schema: P.WRITER_SCHEMA, log });
        if (res.stop !== 'RECITATION' || attempt === 3) break;
        // Gemini's recitation filter sometimes stops an answer that looks too close to published text; a fresh try usually passes.
        usage.push({ role: 'writer', model: WRITER_MODEL, inputTokens: res.inputTokens, outputTokens: res.outputTokens, seconds: res.seconds, stop: res.stop });
        log(`  writer ${WRITER_MODEL}: RECITATION after ${res.seconds.toFixed(0)}s (output too close to published text); trying again`);
      }
      history.push({ role: 'model', parts: [{ text: res.text }] });
    } else {
      history.push({ role: 'user', content: history.length ? [{ type: 'text', text }] : [...claudeFileBlocks(files), { type: 'text', text }] });
      res = await callClaude({ model: WRITER_MODEL, effort: 'high', system: P.SYSTEM_WRITER, messages: history, schema: P.WRITER_SCHEMA });
      history.push({ role: 'assistant', content: res.assistantContent });
    }
    usage.push({ role: 'writer', model: WRITER_MODEL, inputTokens: res.inputTokens, outputTokens: res.outputTokens, seconds: res.seconds, stop: res.stop });
    log(`  writer ${WRITER_MODEL}: ${res.stop} | in ${res.inputTokens} out ${res.outputTokens} | ${res.seconds.toFixed(0)}s`);
    if (!res.ok) throw new Error(`The writer stopped early (${res.stop}).`);
    const json = parseJson(res.text, 'The writer');
    return { inventory: Array.isArray(json.inventory) ? json.inventory.map(String) : [], questions: Array.isArray(json.questions) ? json.questions : [] };
  };
}

const norm = (s) => String(s || '').trim().toLowerCase().replace(/^(question|q|#)\s*/i, '');

// kind "walkthrough": every question on the uploads. kind "generate": job.count new questions for job.sectionName.
async function writeQuestions(kind, job, files, usage) {
  const turn = writerSession(job, files, usage);
  const first = await turn(kind === 'walkthrough' ? P.walkthroughPrompt(job) : P.generatePrompt(job));
  let inventory = first.inventory;
  let questions = first.questions;
  let missing = [];

  if (kind === 'walkthrough') {
    // Completeness: every question the writer saw must have an item.
    const missingOf = () => {
      const have = new Set(questions.map((q) => norm(q.id)));
      return inventory.filter((label) => !have.has(norm(label)));
    };
    missing = missingOf();
    if (missing.length) {
      log(`  writer skipped ${missing.length} of ${inventory.length}: ${missing.join(', ')}; asking for them`);
      const more = await turn(P.missingPrompt(missing));
      // Add only the requested items and keep the inventory's order; repeated labels are never merged.
      const asked = new Set(missing.map(norm));
      const order = new Map(inventory.map((label, i) => [norm(label), i]));
      questions = [...questions, ...more.questions.filter((q) => asked.has(norm(q.id)))]
        .sort((a, b) => (order.get(norm(a.id)) ?? Infinity) - (order.get(norm(b.id)) ?? Infinity));
      missing = missingOf();
    }
  } else {
    const want = Math.max(1, Math.min(30, Number(job.count) || 10));
    if (questions.length < want) {
      log(`  writer returned ${questions.length} of ${want}; asking for the rest`);
      const more = await turn(P.morePrompt(want - questions.length, questions.length + 1, questions));
      questions = questions.concat(more.questions);
    }
    questions = questions.slice(0, want);
    questions.forEach((q, i) => { q.id = `q${i + 1}`; });
    if (questions.length < want) missing = [`${want - questions.length} of ${want} questions`];
    inventory = questions.map((q) => q.id);
  }

  // Validity: one repair round if any question can't be shown or graded.
  try {
    questions = checkQuestions(questions);
  } catch (err) {
    if (!err.problems) throw err;
    log(`  ${err.problems.length} problem(s) found; asking the writer to fix them`);
    const fixed = await turn(P.repairPrompt(err.problems));
    questions = checkQuestions(fixed.questions.length >= questions.length ? fixed.questions : questions);
  }
  return { inventory, questions, missing };
}

// ---------------------------------------------------------------- bank

// Up to p.bank approved questions for one section; fewer (even none) when the bank doesn't have enough yet.
async function fetchBank(job, p) {
  let list;
  if (opt('fake-bank')) {
    const info = sectionInfo(p.name);
    const all = JSON.parse(fs.readFileSync(opt('fake-bank'), 'utf8'));
    list = (all.questions || all).filter((q) => q.exam === info.exam && q.section === info.section && (!p.domains.length || p.domains.includes(q.domain))).slice(0, p.bank);
  } else {
    const params = new URLSearchParams({ action: 'getBank', sheet: job.sheetName, row: String(job.row), token: job.token, section: p.name, count: String(p.bank), domains: p.domains.join('|') });
    const res = await fetch(`${job.webAppUrl}?${params}`, { redirect: 'follow' });
    const body = await res.json().catch(() => ({}));
    if (!body.ok) throw new Error(`Could not load bank questions: ${body.error || `HTTP ${res.status}`}`);
    list = Array.isArray(body.questions) ? body.questions.slice(0, p.bank) : [];
  }
  return list.length ? checkQuestions(list) : [];
}

// ---------------------------------------------------------------- checker

// The checker's letter by position (ACT's F, G, H, J, K count as A, B, C, D, E).
const letterOf = (v) => positionLetter(v) || null;
function numberOf(v) {
  let s = String(v ?? '').trim().replace(/\\\(|\\\)|\\\[|\\\]|\$/g, '').replace(/\\[dt]?frac\{([^{}]*)\}\{([^{}]*)\}/g, '$1/$2');
  s = s.replace(/\\left|\\right|\\,|\s|,/g, '').replace(/\^\{?\\circ\}?|\\circ|°/g, '').replace(/[()]/g, '').replace(/\u2212/g, '-');
  const m = s.match(/^([-+]?)(\d*\.?\d+)(?:\/(\d*\.?\d+))?$/);
  if (!m) return null;
  const v2 = parseFloat(m[2]) / (m[3] ? parseFloat(m[3]) : 1);
  return Number.isFinite(v2) ? (m[1] === '-' ? -v2 : v2) : null;
}
function sameAnswer(q, other) {
  if (q.type !== 'grid_in') return letterOf(other) !== null && letterOf(other) === letterOf(q.answer);
  const o = numberOf(other);
  if (o === null) return [q.answer, ...q.accept].some((a) => String(a).trim().toLowerCase() === String(other).trim().toLowerCase());
  return [q.answer, ...q.accept].map(numberOf).some((t) => t !== null && Math.abs(t - o) <= 1e-6 * Math.max(1, Math.abs(t)));
}

// The checker solves one group of questions blind. Returns its answers by id, or why it couldn't.
// When it can see the uploaded pages, it isn't given the writer's drawings: a value misread there would lead it to the
// same wrong answer. checkDrawings compares the drawings with the pages instead.
async function askChecker(kind, questions, files, usage) {
  const content = kind === 'walkthrough' ? claudeFileBlocks(files) : [];
  const seesPages = content.length > 0;
  const blind = questions.map((q) => ({ id: q.id, type: q.type, stem: q.stem, choices: q.choices, ...(seesPages ? {} : { figureSvg: drawingsOf(q).join('\n') }) }));
  content.push({ type: 'text', text: `${seesPages ? P.CHECK_WALK : P.CHECK_GEN}\n\nQUESTIONS:\n${JSON.stringify(blind, null, 1)}` });
  try {
    const res = await callClaude({ model: CHECKER_MODEL, effort: 'high', system: P.SYSTEM_CHECKER, messages: [{ role: 'user', content }], schema: P.CHECK_SCHEMA });
    usage.push({ role: 'checker', model: CHECKER_MODEL, inputTokens: res.inputTokens, outputTokens: res.outputTokens, seconds: res.seconds, stop: res.stop });
    log(`  checker ${CHECKER_MODEL} (${kind}): ${res.stop} | ${res.seconds.toFixed(0)}s`);
    if (!res.ok) return { ok: false, reason: `checker stopped early (${res.stop})` };
    return { ok: true, answers: new Map(parseJson(res.text, 'The checker').answers.map((a) => [norm(a.id), a])) };
  } catch (err) {
    log(`  checker failed (${kind}): ${err.message}`);
    return { ok: false, reason: err.message.slice(0, 200) };
  }
}

// Compares the drawings of uploaded questions with the pages they were copied from. Returns the wrong ones as
// [{ questions: those that show the drawing, problem }], or why it couldn't.
async function checkDrawings(questions, files, usage) {
  const shownBy = new Map(); // each drawing once, though questions on one passage share theirs
  for (const q of questions) for (const svg of drawingsOf(q)) shownBy.set(svg, [...(shownBy.get(svg) || []), q]);
  const drawings = [...shownBy].map(([svg, qs], i) => ({ id: `drawing-${i + 1}`, usedBy: qs.map((q) => q.id), svg }));
  const content = claudeFileBlocks(files);
  if (!drawings.length || !content.length) return { ok: true, wrong: [] };
  content.push({ type: 'text', text: `${P.CHECK_DRAWINGS}\n\nDRAWINGS:\n${JSON.stringify(drawings, null, 1)}` });
  try {
    const res = await callClaude({ model: CHECKER_MODEL, effort: 'high', system: P.SYSTEM_DRAWINGS, messages: [{ role: 'user', content }], schema: P.DRAWINGS_SCHEMA });
    usage.push({ role: 'checker', model: CHECKER_MODEL, inputTokens: res.inputTokens, outputTokens: res.outputTokens, seconds: res.seconds, stop: res.stop });
    if (!res.ok) throw new Error(`checker stopped early (${res.stop})`);
    const replies = parseJson(res.text, 'The checker').drawings;
    const wrong = [...shownBy.values()].map((qs, i) => ({ questions: qs, problem: replies.filter((d) => norm(d.id) === drawings[i].id).map((d) => d.problem.trim()).filter(Boolean).join(' ') })).filter((d) => d.problem);
    log(`  checker ${CHECKER_MODEL} (drawings): ${wrong.length} of ${drawings.length} differ from the page | ${res.seconds.toFixed(0)}s`);
    return { ok: true, wrong };
  } catch (err) {
    log(`  checker failed (drawings): ${err.message}`);
    return { ok: false, reason: err.message.slice(0, 200), wrong: [] };
  }
}

// Haiku checks the walkthrough questions (against the uploads) and the new ones. Bank questions were
// checked before they were approved. Flags carry page numbers, so the review email matches the page.
async function checkAnswers(final, files, usage) {
  if (opt('fake')) return { ran: false, reason: 'offline test', flags: [] };
  const groups = [
    { kind: 'walkthrough', questions: final.filter((q) => q.origin === 'walkthrough') },
    { kind: 'generate', questions: final.filter((q) => q.origin === 'new') },
  ].filter((g) => g.questions.length);
  if (!groups.length) return { ran: false, reason: 'not needed for bank questions', flags: [] };
  const drawingCheck = checkDrawings(final.filter((q) => q.origin === 'walkthrough'), files, usage);
  const replies = await Promise.all(groups.map(async (g) => {
    const reply = await askChecker(g.kind, g.questions, files, usage);
    if (reply.ok || g.kind !== 'walkthrough' || !files.length) return reply;
    // Long PDFs can be too big to attach; then check the written-out questions on their own.
    log(`  checker could not take the uploads (${reply.reason}); checking the written questions without them`);
    const retry = await askChecker('generate', g.questions, [], usage);
    return retry.ok ? { ...retry, note: 'The walkthrough answers were checked from the written-out questions, because the uploads were too large to send to the checker.' } : reply;
  }));
  const pageNo = (q) => final.indexOf(q) + 1;
  const flags = [];
  const reasons = [];
  let agree = 0;
  let total = 0;
  groups.forEach((g, i) => {
    const reply = replies[i];
    if (!reply.ok) {
      // Questions the checker never saw are flagged, so they get reviewed and never go into the bank unchecked.
      reasons.push(reply.reason);
      g.questions.forEach((q) => flags.push({ n: pageNo(q), id: q.id, writerAnswer: q.answer, checkerAnswer: '(not checked)', confidence: '', problem: `The answer check did not run: ${reply.reason}` }));
      return;
    }
    total += g.questions.length;
    g.questions.forEach((q) => {
      const a = reply.answers.get(norm(q.id));
      const same = a ? sameAnswer(q, a.answer) : false;
      if (same) agree++;
      if (!a || !same || a.problem) flags.push({ n: pageNo(q), id: q.id, writerAnswer: q.answer, checkerAnswer: a ? a.answer : '(no answer)', confidence: a ? a.confidence : '', problem: a ? a.problem : 'checker skipped this question' });
    });
  });
  // A wrong drawing is noted once, on the first question that shows it.
  const drawn = await drawingCheck;
  for (const { questions: [q, ...others], problem } of drawn.wrong) {
    const text = `Drawing: ${problem}${others.length ? ` (Also on question ${others.map(pageNo).join(', ')}.)` : ''}`;
    const flag = flags.find((f) => f.n === pageNo(q));
    if (flag) flag.problem = [flag.problem, text].filter(Boolean).join(' ');
    else flags.push({ n: pageNo(q), id: q.id, writerAnswer: q.answer, checkerAnswer: q.answer, confidence: '', problem: text });
  }
  if (!total) return { ran: false, reason: reasons.join('; '), flags: [] };
  flags.sort((a, b) => a.n - b.n);
  const note = [...replies.map((r) => r.note), drawn.ok ? '' : `The drawings were not compared with the uploaded pages (${drawn.reason}).`].filter(Boolean).join(' ');
  return { ran: true, agree, total, flags, ...(note ? { note } : {}) };
}

// ---------------------------------------------------------------- build

function siteBase(job) {
  if (job.siteBase) return String(job.siteBase).replace(/\/+$/, '');
  const [owner, repo] = String(process.env.GITHUB_REPOSITORY || 'dillk26/nextlevel-hubs').split('/');
  return `https://${owner.toLowerCase()}.github.io/${repo}`;
}

async function build() {
  const t0 = Date.now();
  const job = normalizeJob(readJob());
  const usage = [];
  const base = { action: 'buildResult', sheetName: job.sheetName, row: job.row, token: job.token, webAppUrl: job.webAppUrl, assignmentId: job.assignmentId };
  try {
    checkJob(job);
    const names = job.sections.map((s) => s.name);
    log(`assignment ${job.assignmentId} | ${job.modes.join(' + ')} | ${names.join(', ')} | count ${job.count} | writer ${WRITER_MODEL} | checker ${CHECKER_MODEL}`);

    let files = [];
    let walk = [];
    let inventory = [];
    const missing = [];

    // 1. Walkthrough: every question on the uploaded pages, tagged with the request section it belongs to.
    if (job.modes.includes('walkthrough')) {
      if (!opt('fake')) files = await fetchUploads(job);
      const w = await writeQuestions('walkthrough', job, files, usage);
      inventory = w.inventory;
      missing.push(...w.missing);
      walk = shareFigures(w.questions).map((q) => {
        const info = sectionOf(job, q);
        return { ...q, exam: info.exam, section: info.section, origin: 'walkthrough' };
      });
      const shared = walk.filter((q) => q.figure.svgs).length;
      if (shared) log(`  added graphs or tables from the same passage to ${shared} question(s) whose text mentions them`);
    }

    // 2. Practice: bank questions first, since a short bank means more new ones; then new ones, one writer per section.
    const plan = practicePlan(job);
    for (const p of plan) {
      const focus = walk.length ? walkthroughFocus(walk, p.name) : { domains: [], skills: [] };
      if (!p.domains.length) p.domains = focus.domains;
      p.skills = String(job.skills || '').trim() || focus.skills.join('; ');
      if (!p.bank) continue;
      p.bankQuestions = await fetchBank(job, p);
      const short = p.bank - p.bankQuestions.length;
      log(`  bank ${p.name}: ${p.bankQuestions.length} of ${p.bank}`);
      if (short > 0) {
        if (job.modes.includes('generate')) p.fresh += short;
        else missing.push(`${short} of ${p.bank} ${p.name} bank questions (the bank doesn't have enough approved ones yet)`);
      }
    }
    await Promise.all(plan.filter((p) => p.fresh > 0).map(async (p) => {
      const w = await writeQuestions('generate', { ...job, sectionName: p.name, domains: p.domains, skills: p.skills, count: p.fresh }, [], usage);
      p.newQuestions = w.questions;
      missing.push(...w.missing.map((m) => `${p.name}: ${m}`));
    }));

    // 3. Page order: the walkthrough, then each section's practice questions from easy to hard.
    const RANK = { Easy: 0, Medium: 1, Hard: 2 };
    const used = new Set(walk.map((q) => norm(q.id)));
    const counter = { bank: 0, new: 0 };
    const nextId = (kind) => {
      let id;
      do { id = `${kind}-${++counter[kind]}`; } while (used.has(norm(id)));
      used.add(norm(id));
      return id;
    };
    const practice = plan.flatMap((p) => {
      const info = sectionInfo(p.name);
      const fromBank = p.bankQuestions.map((q) => ({ ...q, id: nextId('bank'), origin: 'bank' }));
      const fresh = p.newQuestions.map((q) => ({ ...q, id: nextId('new'), exam: info.exam, section: info.section, origin: 'new' }));
      return [...fromBank, ...fresh].sort((a, b) => (RANK[a.difficulty] ?? 1) - (RANK[b.difficulty] ?? 1));
    });
    const final = [...walk, ...practice];
    if (!final.length) throw new Error(job.modes.length === 1 && job.modes[0] === 'bank' ? 'The question bank has no approved questions for these settings yet.' : 'No questions were produced.');
    const counts = { walkthrough: walk.length, bank: practice.filter((q) => q.origin === 'bank').length, new: practice.filter((q) => q.origin === 'new').length };

    // 4. Answer check, then the page.
    const checker = await checkAnswers(final, files, usage);
    const questions = final.map(({ origin, ...q }) => q);
    const infos = job.sections.map((s) => sectionInfo(s.name));
    const html = buildPage({
      brand: loadBrand(process.env.BRAND_FILE), // set by the test builder (cloud/) for each company; Next Level without it
      assignment: {
        id: job.assignmentId,
        title: job.title || `${names.join(' + ')} homework`,
        exam: [...new Set(infos.map((i) => i.exam))].join(' & '),
        section: infos.length === 1 ? infos[0].section : '',
        studentFirstName: job.studentFirstName || '',
        tutorFirstName: job.tutorFirstName || '',
        note: job.studentNote || '',
        dueDate: job.dueDate || '',
        submit: { url: job.webAppUrl || '', token: job.submitToken || '' },
      },
      questions,
      encode: true,
    });
    const outRoot = opt('out') ? path.resolve(opt('out')) : ROOT;
    const rel = path.join('hw', job.slug, 'index.html');
    fs.mkdirSync(path.dirname(path.join(outRoot, rel)), { recursive: true });
    fs.writeFileSync(path.join(outRoot, rel), html);

    const inputTokens = usage.reduce((s, u) => s + u.inputTokens, 0);
    const outputTokens = usage.reduce((s, u) => s + u.outputTokens, 0);
    const costUsd = usage.reduce((s, u) => s + costOf(u.model, u.inputTokens, u.outputTokens), 0);
    const result = {
      ...base,
      ok: true,
      mode: job.modes.join('+'),
      liveUrl: `${siteBase(job)}/hw/${job.slug}/`,
      pagePath: rel,
      modelUsed: counts.walkthrough + counts.new ? `${WRITER_MODEL} (${THINKING}) + ${CHECKER_MODEL} check${counts.bank ? ' + question bank' : ''}` : 'question bank (no AI)',
      inputTokens,
      outputTokens,
      costUsd: +costUsd.toFixed(4),
      durationSec: Math.round((Date.now() - t0) / 1000),
      questionCount: questions.length,
      questionSources: counts,
      inventoryCount: inventory.length,
      missing,
      checker,
      // New questions go to the bank as "pending" until the homework is approved; uploaded and bank ones never do.
      bankQuestions: final.filter((q) => q.origin === 'new').map(({ origin, ...q }) => ({ ...q, model: WRITER_MODEL })),
      commitMessage: `SAT/ACT homework: ${job.studentFirstName || 'student'} - ${job.title || names.join(' + ')} (${job.assignmentId})`,
    };
    fs.writeFileSync(opt('out') ? path.join(outRoot, '.build_result.json') : RESULT_FILE, JSON.stringify(result, null, 2));
    log(`built ${rel}: ${questions.length} questions (walkthrough ${counts.walkthrough}, bank ${counts.bank}, new ${counts.new}) | missing ${missing.length} | checker ${checker.ran ? `${checker.agree}/${checker.total} agree` : `not run (${checker.reason})`} | $${costUsd.toFixed(3)}`);
  } catch (err) {
    const error = (err && err.message) || String(err);
    log(`BUILD FAILED: ${error}`);
    fs.writeFileSync(opt('out') ? path.join(path.resolve(opt('out')), '.build_result.json') : RESULT_FILE, JSON.stringify({ ...base, ok: false, error, durationSec: Math.round((Date.now() - t0) / 1000) }, null, 2));
    process.exitCode = 1;
  }
}

// ---------------------------------------------------------------- callback

async function callback() {
  let result;
  try { result = JSON.parse(fs.readFileSync(RESULT_FILE, 'utf8')); } catch { result = null; }
  const job = (() => { try { return readJob(); } catch { return {}; } })();
  if (!result) result = { action: 'buildResult', ok: false, error: 'The build stopped before it produced a result. See the GitHub Actions log.', sheetName: job.sheetName, row: job.row, token: job.token, webAppUrl: job.webAppUrl, assignmentId: job.assignmentId };
  if (result.ok && !fs.existsSync(PUBLISH_MARKER)) result = { ...result, ok: false, error: 'The page was built but could not be published to GitHub Pages. See the GitHub Actions log.' };
  const url = result.webAppUrl || job.webAppUrl;
  if (!url) { console.error('No web app URL to report to.'); process.exitCode = 1; return; }
  const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(result), redirect: 'follow' });
  const text = await res.text();
  log(`callback: HTTP ${res.status} ${text.slice(0, 200)}`);
  if (!res.ok) process.exitCode = 1;
}

if (flag('callback')) await callback();
else await build();
