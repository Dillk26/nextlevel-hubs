#!/usr/bin/env node
// SAT/ACT homework builder. Runs in GitHub Actions on repository_dispatch "build-sat-act-hw".
//
//   node sat-act/worker.mjs              build from CLIENT_PAYLOAD; writes hw/<slug>/index.html and .build_result.json
//   node sat-act/worker.mjs --callback   posts .build_result.json back to the Apps Script web app
//   node sat-act/worker.mjs --local job.json --fake writer.json [--out dir]
//                                        offline test: no Apps Script, no API calls; the writer's JSON comes from a file
//
// Flow: get the questions (Gemini writes them from uploads or from a topic list, or they come from the
// approved bank) -> make sure none were skipped and every one is valid -> Haiku solves each one blind and
// disagreements are flagged for review -> the questions go into the fixed template -> one page per assignment.
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { buildPage, loadBrand, checkQuestions } from './build-page.mjs';
import { callGemini, callClaude, geminiUploadFile, costOf, providerOf } from './lib/models.mjs';
import * as P from './lib/prompts.mjs';
import { sectionInfo } from './lib/taxonomy.mjs';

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

function readJob() {
  if (opt('local')) return JSON.parse(fs.readFileSync(opt('local'), 'utf8'));
  const raw = process.env.CLIENT_PAYLOAD || '{}';
  const payload = JSON.parse(raw);
  return payload.job || payload;
}

function checkJob(job) {
  const need = ['assignmentId', 'slug', 'mode', 'sectionName'];
  if (!opt('local')) need.push('webAppUrl', 'token', 'sheetName', 'row', 'submitToken');
  const missing = need.filter((k) => job[k] === undefined || job[k] === null || job[k] === '');
  if (missing.length) throw new Error(`Job is missing: ${missing.join(', ')}`);
  if (!['walkthrough', 'generate', 'bank'].includes(job.mode)) throw new Error(`Unknown mode "${job.mode}"`);
  if (!/^[a-z0-9-]{3,60}$/.test(job.slug)) throw new Error(`Unsafe slug "${job.slug}"`);
  if (!sectionInfo(job.sectionName)) throw new Error(`Unknown section "${job.sectionName}"`);
  if (job.mode === 'walkthrough' && !(job.fileIds || []).length && !opt('local')) throw new Error('Walkthrough needs at least one uploaded file.');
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
    if (mimeType.startsWith('image/')) {
      // Rotate, convert (HEIC -> JPEG) and size-cap photos; Claude needs JPEG/PNG, and both models read them better upright.
      const src = path.join(dir, `in-${i + 1}.${ext || 'img'}`);
      const dst = path.join(dir, `out-${i + 1}.jpg`);
      fs.writeFileSync(src, buffer);
      try {
        execFileSync('python3', [path.join(here, 'tools', 'prep_images.py'), src, dst], { stdio: ['ignore', 'pipe', 'pipe'] });
        file.jpeg = fs.readFileSync(dst);
      } catch (err) {
        log(`  could not convert ${file.name} (${String(err.stderr || err.message).trim().slice(0, 120)}); sending the original`);
      }
    } else if (mimeType !== 'application/pdf') {
      throw new Error(`Unsupported upload type for ${file.name}: ${mimeType}. Upload photos or PDFs.`);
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
function writerSession(job, files, usage) {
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
      res = await callGemini({ model: WRITER_MODEL, thinkingLevel: THINKING, system: P.SYSTEM_WRITER, contents: history, schema: P.WRITER_SCHEMA, log });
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

async function writeQuestions(job, files, usage) {
  const turn = writerSession(job, files, usage);
  const first = await turn(job.mode === 'walkthrough' ? P.walkthroughPrompt(job) : P.generatePrompt(job));
  let inventory = first.inventory;
  let questions = first.questions;
  let missing = [];

  if (job.mode === 'walkthrough') {
    // Completeness: every question the writer saw must have an item.
    const missingOf = () => {
      const have = new Set(questions.map((q) => norm(q.id)));
      return inventory.filter((label) => !have.has(norm(label)));
    };
    missing = missingOf();
    if (missing.length) {
      log(`  writer skipped ${missing.length} of ${inventory.length}: ${missing.join(', ')}; asking for them`);
      const more = await turn(P.missingPrompt(missing));
      const byId = new Map([...questions, ...more.questions].map((q) => [norm(q.id), q]));
      questions = inventory.map((label) => byId.get(norm(label))).filter(Boolean);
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

async function fetchBank(job) {
  const url = `${job.webAppUrl}?action=getBank&sheet=${encodeURIComponent(job.sheetName)}&row=${encodeURIComponent(job.row)}&token=${encodeURIComponent(job.token)}`;
  const res = await fetch(url, { redirect: 'follow' });
  const body = await res.json().catch(() => ({}));
  if (!body.ok) throw new Error(`Could not load bank questions: ${body.error || `HTTP ${res.status}`}`);
  if (!Array.isArray(body.questions) || !body.questions.length) throw new Error('The question bank has no approved questions for these settings yet.');
  return checkQuestions(body.questions);
}

// ---------------------------------------------------------------- checker

const letterOf = (v) => { const m = String(v ?? '').toUpperCase().replace(/CHOICE/g, '').match(/[A-E]/); return m ? m[0] : null; };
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

async function checkAnswers(job, questions, files, usage) {
  const blind = questions.map((q) => ({ id: q.id, type: q.type, stem: q.stem, choices: q.choices, figureSvg: q.figure && q.figure.needed ? q.figure.svg : '' }));
  const content = job.mode === 'walkthrough' ? claudeFileBlocks(files) : [];
  content.push({ type: 'text', text: `${job.mode === 'walkthrough' ? P.CHECK_WALK : P.CHECK_GEN}\n\nQUESTIONS:\n${JSON.stringify(blind, null, 1)}` });
  try {
    const res = await callClaude({ model: CHECKER_MODEL, effort: 'high', system: P.SYSTEM_CHECKER, messages: [{ role: 'user', content }], schema: P.CHECK_SCHEMA });
    usage.push({ role: 'checker', model: CHECKER_MODEL, inputTokens: res.inputTokens, outputTokens: res.outputTokens, seconds: res.seconds, stop: res.stop });
    log(`  checker ${CHECKER_MODEL}: ${res.stop} | ${res.seconds.toFixed(0)}s`);
    if (!res.ok) return { ran: false, reason: `checker stopped early (${res.stop})`, flags: [] };
    const answers = new Map(parseJson(res.text, 'The checker').answers.map((a) => [norm(a.id), a]));
    const flags = [];
    let agree = 0;
    questions.forEach((q, i) => {
      const a = answers.get(norm(q.id));
      const same = a ? sameAnswer(q, a.answer) : false;
      if (same) agree++;
      if (!a || !same || a.problem) flags.push({ n: i + 1, id: q.id, writerAnswer: q.answer, checkerAnswer: a ? a.answer : '(no answer)', confidence: a ? a.confidence : '', problem: a ? a.problem : 'checker skipped this question' });
    });
    return { ran: true, agree, total: questions.length, flags };
  } catch (err) {
    log(`  checker failed: ${err.message}`);
    return { ran: false, reason: err.message.slice(0, 200), flags: [] };
  }
}

// ---------------------------------------------------------------- build

function siteBase(job) {
  if (job.siteBase) return String(job.siteBase).replace(/\/+$/, '');
  const [owner, repo] = String(process.env.GITHUB_REPOSITORY || 'dillk26/nextlevel-hubs').split('/');
  return `https://${owner.toLowerCase()}.github.io/${repo}`;
}

async function build() {
  const t0 = Date.now();
  const job = readJob();
  const usage = [];
  const base = { action: 'buildResult', sheetName: job.sheetName, row: job.row, token: job.token, webAppUrl: job.webAppUrl, assignmentId: job.assignmentId };
  try {
    checkJob(job);
    const info = sectionInfo(job.sectionName);
    log(`assignment ${job.assignmentId} | ${job.mode} | ${job.sectionName} | writer ${WRITER_MODEL} | checker ${CHECKER_MODEL}`);

    let files = [];
    let written = { inventory: [], questions: [], missing: [] };
    let checker = { ran: false, reason: 'not needed for bank questions', flags: [] };

    if (job.mode === 'bank') {
      written.questions = await fetchBank(job);
    } else if (opt('fake')) {
      const fake = JSON.parse(fs.readFileSync(opt('fake'), 'utf8'));
      written = { inventory: fake.inventory || [], questions: checkQuestions(fake.questions || fake), missing: [] };
      checker = { ran: false, reason: 'offline test', flags: [] };
    } else {
      if (job.mode === 'walkthrough') files = await fetchUploads(job);
      written = await writeQuestions(job, files, usage);
      checker = await checkAnswers(job, written.questions, files, usage);
    }

    const questions = written.questions.map((q) => ({ ...q, exam: q.exam || info.exam, section: q.section || info.section }));
    const html = buildPage({
      brand: loadBrand(),
      assignment: {
        id: job.assignmentId,
        title: job.title || `${info.exam} ${info.section} homework`,
        exam: info.exam,
        section: info.section,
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
      mode: job.mode,
      liveUrl: `${siteBase(job)}/hw/${job.slug}/`,
      pagePath: rel,
      modelUsed: job.mode === 'bank' ? 'question bank (no AI)' : `${WRITER_MODEL} (${THINKING}) + ${CHECKER_MODEL} check`,
      inputTokens,
      outputTokens,
      costUsd: +costUsd.toFixed(4),
      durationSec: Math.round((Date.now() - t0) / 1000),
      questionCount: questions.length,
      inventoryCount: written.inventory.length,
      missing: written.missing,
      checker,
      // New questions go to the bank as "pending" until the homework is approved; uploaded ones never do.
      bankQuestions: job.mode === 'generate' ? questions.map((q) => ({ ...q, model: WRITER_MODEL })) : [],
      commitMessage: `SAT/ACT homework: ${job.studentFirstName || 'student'} - ${job.title || job.sectionName} (${job.assignmentId})`,
    };
    fs.writeFileSync(opt('out') ? path.join(outRoot, '.build_result.json') : RESULT_FILE, JSON.stringify(result, null, 2));
    log(`built ${rel}: ${questions.length} questions | missing ${written.missing.length} | checker ${checker.ran ? `${checker.agree}/${checker.total} agree` : `not run (${checker.reason})`} | $${costUsd.toFixed(3)}`);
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
