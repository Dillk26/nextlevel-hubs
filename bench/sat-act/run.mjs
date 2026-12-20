// SAT/ACT model test: the two writer models in config.json each turn the test packets into
// homework data and write new questions; the checker model then solves every question blind.
//
//   node run.mjs          real run (needs ANTHROPIC_API_KEY and GEMINI_API_KEY)
//   node run.mjs --dry    builds every request and writes it to results/dry-run/ without calling any API
//
// Spending guard: before each call the worst case (estimated input + max output tokens)
// is reserved against config.budgetUsd; a call that could push past the cap is skipped.
import fs from 'node:fs';
import path from 'node:path';
import https from 'node:https';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import Anthropic from '@anthropic-ai/sdk';
import { jsonSchemaOutputFormat } from '@anthropic-ai/sdk/helpers/json-schema';
import * as P from './prompts.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const DRY = process.argv.includes('--dry');
const config = JSON.parse(fs.readFileSync(path.join(here, 'config.json'), 'utf8'));
const runId = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-');
const outDir = path.join(here, 'results', DRY ? 'dry-run' : runId);
fs.mkdirSync(outDir, { recursive: true });

const TASKS = [
  { id: 'walk-math', kind: 'walkthrough', packet: 'math', prompt: P.WALKTHROUGH },
  { id: 'walk-rw', kind: 'walkthrough', packet: 'rw', prompt: P.WALKTHROUGH },
  { id: 'gen-math', kind: 'generate', packet: 'math', prompt: P.GEN_MATH },
  { id: 'gen-rw', kind: 'generate', packet: 'rw', prompt: P.GEN_RW },
  // Sample sets written from a description only (no packet attached), for the showcase page.
  { id: 'show-sat-math', kind: 'generate', packet: null, prompt: P.SHOW_SAT_MATH },
  { id: 'show-sat-rw', kind: 'generate', packet: null, prompt: P.SHOW_SAT_RW },
  { id: 'show-act', kind: 'generate', packet: null, prompt: P.SHOW_ACT },
  // ACT Science (run 5): official questions from ACT Practice Test 2, and a new-question set for the showcase page.
  { id: 'walk-sci-a', kind: 'walkthrough', packet: 'sci', prompt: P.WALK_SCIENCE_A },
  { id: 'walk-sci-b', kind: 'walkthrough', packet: 'sci', prompt: P.WALK_SCIENCE_B },
  { id: 'walk-sci-c', kind: 'walkthrough', packet: 'sci', prompt: P.WALK_SCIENCE_C },
  { id: 'show-act-science', kind: 'generate', packet: null, prompt: P.SHOW_ACT_SCIENCE },
];

// Per-run plan from run-request.json:
//   { "budgetUsd": 9, "jobs": [ { "writers": ["carbon"], "tasks": ["walk-math"], "repeats": 1 }, ... ] }
// A job can add "reuse": "<earlier run id>" to check that run's writer output instead of writing it again.
// Older form still works: { "tasks": [...], "repeats": 2 } runs those tasks for every writer.
const request = (() => {
  try { return JSON.parse(fs.readFileSync(path.join(here, 'run-request.json'), 'utf8')); } catch { return {}; }
})();
const BUDGET = Number(request.budgetUsd) > 0 ? Math.min(Number(request.budgetUsd), config.budgetUsd) : config.budgetUsd;
const DEFAULT_TASKS = ['walk-math', 'walk-rw', 'gen-math', 'gen-rw'];
const JOBS = Array.isArray(request.jobs) && request.jobs.length
  ? request.jobs
  : [{ writers: config.writers.map((w) => w.id), tasks: Array.isArray(request.tasks) ? request.tasks : DEFAULT_TASKS, repeats: request.repeats }];
// lanes: one per writer, each a list of { task, r, repeats } run in order
const LANES = new Map();
for (const job of JOBS) {
  const repeats = Math.max(1, Math.min(5, Number(job.repeats) || 1));
  for (const wid of job.writers || []) {
    const writer = config.writers.find((w) => w.id === wid);
    if (!writer) throw new Error(`Unknown writer "${wid}" in run-request.json`);
    if (!LANES.has(wid)) LANES.set(wid, { writer, items: [] });
    for (const tid of job.tasks || []) {
      const task = TASKS.find((t) => t.id === tid);
      if (!task) throw new Error(`Unknown task "${tid}" in run-request.json`);
      for (let r = 1; r <= repeats; r++) LANES.get(wid).items.push({ task, r, repeats, reuse: job.reuse || null });
    }
  }
}
const suffix = (r, repeats) => (repeats > 1 ? `.r${r}` : '');

// ---------- logging, budget, summary ----------
const logLines = [];
function log(msg) {
  const line = `[${new Date().toISOString().slice(11, 19)}] ${msg}`;
  console.log(line);
  logLines.push(line);
}

let spent = 0;
let reserved = 0;
const calls = [];

function costOf(model, inTok, outTok) {
  const p = config.prices[model];
  if (!p) throw new Error(`No price configured for ${model}`);
  return (inTok / 1e6) * p.in + (outTok / 1e6) * p.out;
}

function writeSummary(finished = false) {
  const summary = {
    runId,
    dryRun: DRY,
    finished,
    budgetUsd: BUDGET,
    spentUsd: +spent.toFixed(4),
    writers: [...LANES.values()].map((l) => l.writer.model),
    checker: config.checker.model,
    calls,
  };
  fs.writeFileSync(path.join(outDir, 'summary.json'), JSON.stringify(summary, null, 2));
  fs.writeFileSync(path.join(outDir, 'log.txt'), logLines.join('\n') + '\n');
}

// ---------- inputs ----------
const pdfCache = {};
function pdfBase64(packet) {
  if (!pdfCache[packet]) pdfCache[packet] = fs.readFileSync(path.join(here, config.packets[packet].file)).toString('base64');
  return pdfCache[packet];
}

function preflight() {
  for (const [key, packet] of Object.entries(config.packets)) {
    const file = path.join(here, packet.file);
    if (!fs.existsSync(file)) throw new Error(`Missing ${packet.file}. Run "node fetch-pdfs.mjs" first.`);
    if (fs.readFileSync(file).subarray(0, 5).toString('latin1') !== '%PDF-') throw new Error(`${packet.file} is not a PDF.`);
    log(`packet ${key}: ${packet.label}`);
  }
  if (!DRY) {
    if (!process.env.ANTHROPIC_API_KEY) throw new Error('ANTHROPIC_API_KEY is not set.');
    if (!process.env.GEMINI_API_KEY) throw new Error('GEMINI_API_KEY is not set.');
  }
}

function dryResult(name, body) {
  const clipped = JSON.stringify(body, (k, v) => (typeof v === 'string' && v.length > 300 ? `${v.slice(0, 120)}...[${v.length} chars]` : v), 2);
  fs.writeFileSync(path.join(outDir, `${name}.request.json`), clipped);
  return { text: '{"questions":[],"answers":[]}', inputTokens: 0, outputTokens: 0, thinkingTokens: null, seconds: 0, stopReason: 'dry_run' };
}

// ---------- Claude (official SDK, streaming) ----------
const anthropic = DRY ? null : new Anthropic({ maxRetries: 6, timeout: 40 * 60 * 1000 });

async function callClaude({ name, model, effort, system, content, schema }) {
  const params = {
    model,
    max_tokens: config.maxOutputTokens,
    system,
    messages: [{ role: 'user', content }],
    output_config: { effort, format: jsonSchemaOutputFormat(schema) },
  };
  if (DRY) return dryResult(name, params);
  const t0 = Date.now();
  const stream = anthropic.messages.stream(params);
  const msg = await stream.finalMessage();
  const text = msg.content.filter((b) => b.type === 'text').map((b) => b.text).join('');
  const u = msg.usage || {};
  return {
    text,
    stopReason: msg.stop_reason,
    stopDetails: msg.stop_details || null,
    inputTokens: (u.input_tokens || 0) + (u.cache_creation_input_tokens || 0) + (u.cache_read_input_tokens || 0),
    outputTokens: u.output_tokens || 0, // includes thinking
    thinkingTokens: null,
    seconds: (Date.now() - t0) / 1000,
    servedModel: msg.model,
  };
}

// ---------- Gemini (REST, SSE streaming over node:https, same approach as scripts/build_hub.js) ----------
function toOpenApiSchema(s) {
  if (Array.isArray(s)) return s.map(toOpenApiSchema);
  if (!s || typeof s !== 'object') return s;
  const out = {};
  for (const [k, v] of Object.entries(s)) {
    if (k === 'additionalProperties') continue;
    if (k === 'type') out.type = String(v).toUpperCase();
    else if (k === 'properties') out.properties = Object.fromEntries(Object.entries(v).map(([pk, pv]) => [pk, toOpenApiSchema(pv)]));
    else if (k === 'items') out.items = toOpenApiSchema(v);
    else out[k] = v;
  }
  return out;
}

function geminiStreamOnce(model, body) {
  return new Promise((resolve, reject) => {
    const bodyStr = JSON.stringify(body);
    const t0 = Date.now();
    const req = https.request(
      {
        hostname: 'generativelanguage.googleapis.com',
        path: `/v1beta/models/${model}:streamGenerateContent?alt=sse`,
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Content-Length': Buffer.byteLength(bodyStr),
          'x-goog-api-key': process.env.GEMINI_API_KEY,
        },
      },
      (res) => {
        if (res.statusCode !== 200) {
          let errBody = '';
          res.on('data', (c) => { errBody += c.toString('utf8'); });
          res.on('end', () => {
            const err = new Error(`Gemini HTTP ${res.statusCode}: ${errBody.slice(0, 600)}`);
            err.status = res.statusCode;
            reject(err);
          });
          return;
        }
        let buf = '';
        const chunks = [];
        let usage = {};
        let finishReason = '';
        const handleLine = (raw) => {
          const line = raw.trim();
          if (!line.startsWith('data:')) return;
          const json = line.slice(5).trim();
          if (!json || json === '[DONE]') return;
          let parsed;
          try { parsed = JSON.parse(json); } catch { return; }
          if (parsed.usageMetadata) usage = parsed.usageMetadata;
          const cand = parsed.candidates && parsed.candidates[0];
          if (cand && cand.finishReason) finishReason = cand.finishReason;
          const parts = cand && cand.content && cand.content.parts;
          if (Array.isArray(parts)) for (const p of parts) if (!p.thought && p.text) chunks.push(p.text);
          if (parsed.promptFeedback && parsed.promptFeedback.blockReason) finishReason = `BLOCKED_${parsed.promptFeedback.blockReason}`;
        };
        res.on('data', (c) => {
          buf += c.toString('utf8');
          const lines = buf.split('\n');
          buf = lines.pop() || '';
          lines.forEach(handleLine);
        });
        res.on('end', () => {
          if (buf) handleLine(buf);
          const prompt = usage.promptTokenCount || 0;
          const out = usage.totalTokenCount ? Math.max(0, usage.totalTokenCount - prompt) : (usage.candidatesTokenCount || 0) + (usage.thoughtsTokenCount || 0);
          resolve({
            text: chunks.join(''),
            stopReason: finishReason || 'STOP',
            inputTokens: prompt,
            outputTokens: out, // includes thinking
            thinkingTokens: usage.thoughtsTokenCount || 0,
            seconds: (Date.now() - t0) / 1000,
            servedModel: model,
          });
        });
        res.on('error', reject);
      },
    );
    req.setTimeout(0);
    req.on('error', reject);
    req.write(bodyStr);
    req.end();
  });
}

async function geminiStream(model, body) {
  for (let attempt = 1; ; attempt++) {
    try {
      return await geminiStreamOnce(model, body);
    } catch (err) {
      const retryable = [429, 500, 502, 503, 504].includes(err.status);
      if (!retryable || attempt >= 6) throw err;
      const wait = Math.min(120, 10 * 2 ** (attempt - 1));
      log(`  gemini HTTP ${err.status}, retrying in ${wait}s (attempt ${attempt})`);
      await new Promise((r) => setTimeout(r, wait * 1000));
    }
  }
}

async function callGemini({ name, model, thinkingLevel, system, parts, schema }) {
  let lastErr;
  let useThinking = true;
  const modes = ['responseJsonSchema', 'responseSchema', 'promptOnly'];
  for (let i = 0; i < modes.length; i++) {
    const mode = modes[i];
    const generationConfig = {
      maxOutputTokens: 65536,
      responseMimeType: 'application/json',
    };
    if (useThinking && thinkingLevel) generationConfig.thinkingConfig = { thinkingLevel };
    if (mode === 'responseJsonSchema') generationConfig.responseJsonSchema = schema;
    if (mode === 'responseSchema') generationConfig.responseSchema = toOpenApiSchema(schema);
    const systemText = mode === 'promptOnly' ? `${system}\n\nReturn only JSON that matches this JSON Schema:\n${JSON.stringify(schema)}` : system;
    const body = {
      systemInstruction: { parts: [{ text: systemText }] },
      contents: [{ role: 'user', parts }],
      generationConfig,
    };
    if (DRY) return dryResult(name, body);
    try {
      let res = await geminiStream(model, body);
      // Gemini's recitation filter sometimes stops a long answer part-way. Try again (3 tries in all),
      // adding every try's tokens and time to the result so the cost guard and summary stay right.
      for (let tries = 1; res.stopReason === 'RECITATION' && tries < 3; tries++) {
        log(`  ${name}: stopped by Gemini's recitation filter; trying again (${tries + 1} of 3)`);
        const again = await geminiStream(model, body);
        again.inputTokens += res.inputTokens;
        again.outputTokens += res.outputTokens;
        again.thinkingTokens = (again.thinkingTokens || 0) + (res.thinkingTokens || 0);
        again.seconds += res.seconds;
        again.tries = tries + 1;
        res = again;
      }
      res.schemaMode = mode;
      return res;
    } catch (err) {
      lastErr = err;
      if (err.status === 400 && useThinking && /thinking/i.test(err.message)) {
        log(`  gemini rejected thinkingLevel: ${err.message.slice(0, 200)}; retrying without it`);
        useThinking = false;
        i--;
        continue;
      }
      if (err.status === 400 && /schema/i.test(err.message)) {
        log(`  gemini rejected ${mode}: ${err.message.slice(0, 200)}; trying the next structured-output mode`);
        continue;
      }
      throw err;
    }
  }
  throw lastErr;
}

// ---------- one guarded call ----------
async function guardedCall(meta, fn) {
  const estIn = meta.provider === 'gemini' ? config.estInputTokens.gemini : config.estInputTokens.anthropic;
  const worst = costOf(meta.model, estIn, config.maxOutputTokens);
  const rec = { ...meta };
  if (spent + reserved + worst > BUDGET) {
    rec.ok = false;
    rec.error = `skipped: could exceed the $${BUDGET} cap`;
    calls.push(rec);
    writeSummary();
    log(`SKIP  ${meta.file}: ${rec.error}`);
    return null;
  }
  reserved += worst;
  log(`START ${meta.file} (${meta.model})`);
  try {
    const res = await fn();
    const cost = costOf(meta.model, res.inputTokens, res.outputTokens);
    spent += cost;
    Object.assign(rec, {
      ok: true,
      costUsd: +cost.toFixed(4),
      inputTokens: res.inputTokens,
      outputTokens: res.outputTokens,
      thinkingTokens: res.thinkingTokens,
      seconds: +res.seconds.toFixed(1),
      stopReason: res.stopReason,
      stopDetails: res.stopDetails || null,
      servedModel: res.servedModel || null,
      schemaMode: res.schemaMode || null,
    });
    if (!DRY) fs.writeFileSync(path.join(outDir, `${meta.file}.raw.txt`), res.text);
    const goodStop = ['end_turn', 'STOP', 'dry_run'].includes(res.stopReason);
    if (!goodStop) {
      rec.ok = false;
      rec.error = `stopped early: ${res.stopReason}`;
    }
    let parsed = null;
    try {
      parsed = JSON.parse(res.text);
      if (!DRY) fs.writeFileSync(path.join(outDir, `${meta.file}.json`), JSON.stringify(parsed, null, 2));
    } catch (err) {
      rec.ok = false;
      rec.error = `${rec.error ? `${rec.error}; ` : ''}invalid JSON: ${err.message}`;
    }
    const n = parsed && (parsed.questions || parsed.answers || []).length;
    log(`DONE  ${meta.file}: ${rec.ok ? 'ok' : rec.error} | items ${n ?? '-'} | in ${res.inputTokens} out ${res.outputTokens} | $${cost.toFixed(3)} | ${rec.seconds}s | spent $${spent.toFixed(2)}`);
    return parsed;
  } catch (err) {
    rec.ok = false;
    rec.error = (err.message || String(err)).slice(0, 600);
    log(`FAIL  ${meta.file}: ${rec.error}`);
    return null;
  } finally {
    reserved -= worst;
    calls.push(rec);
    writeSummary();
  }
}

// ---------- writers ----------
function writerCall(writer, task, r = 1, repeats = 1) {
  const name = `${task.id}.${writer.id}${suffix(r, repeats)}`;
  const meta = { phase: 'writer', task: task.id, kind: task.kind, packet: task.packet, writer: writer.id, provider: writer.provider, model: writer.model, file: name };
  const data = task.packet ? pdfBase64(task.packet) : null;
  if (writer.provider === 'gemini') {
    return guardedCall(meta, () => callGemini({
      name,
      model: writer.model,
      thinkingLevel: writer.thinkingLevel,
      system: P.SYSTEM_WRITER,
      parts: data ? [{ inlineData: { mimeType: 'application/pdf', data } }, { text: task.prompt }] : [{ text: task.prompt }],
      schema: P.WRITER_SCHEMA,
    }));
  }
  return guardedCall(meta, () => callClaude({
    name,
    model: writer.model,
    effort: writer.effort,
    system: P.SYSTEM_WRITER,
    content: data
      ? [{ type: 'document', source: { type: 'base64', media_type: 'application/pdf', data } }, { type: 'text', text: task.prompt }]
      : [{ type: 'text', text: task.prompt }],
    schema: P.WRITER_SCHEMA,
  }));
}

// A job with "reuse": "<earlier run id>" takes that run's writer output instead of calling the writer
// again (no cost), so it can be checked in this run.
function reuseOutput(writer, task, r, repeats, reuse) {
  const name = `${task.id}.${writer.id}${suffix(r, repeats)}`;
  const rec = { phase: 'writer', task: task.id, kind: task.kind, packet: task.packet, writer: writer.id, provider: writer.provider, model: writer.model, file: name, reusedFrom: reuse };
  const src = path.join(here, 'results', reuse, `${name}.json`);
  let parsed = null;
  if (DRY) parsed = { questions: [] };
  else if (fs.existsSync(src)) parsed = JSON.parse(fs.readFileSync(src, 'utf8'));
  if (!parsed) {
    Object.assign(rec, { ok: false, error: `no ${name}.json in results/${reuse}` });
    log(`FAIL  ${name}: ${rec.error}`);
  } else {
    if (!DRY) fs.writeFileSync(path.join(outDir, `${name}.json`), JSON.stringify(parsed, null, 2));
    Object.assign(rec, { ok: true, costUsd: 0, seconds: 0, stopReason: 'reused' });
    log(`REUSE ${name} from results/${reuse} | items ${(parsed.questions || []).length}`);
  }
  calls.push(rec);
  writeSummary();
  return parsed;
}

// ---------- checker (Haiku solves without the key) ----------
function checkerCall(writer, task, parsed, r = 1, repeats = 1) {
  const name = `check.${task.id}.${writer.id}${suffix(r, repeats)}`;
  const meta = { phase: 'checker', task: task.id, kind: task.kind, packet: task.packet, writer: writer.id, provider: config.checker.provider, model: config.checker.model, file: name };
  const blind = parsed.questions.map((q) => ({
    id: q.id,
    type: q.type,
    stem: q.stem,
    choices: q.choices,
    figureSvg: q.figure && q.figure.needed ? q.figure.svg : '',
  }));
  const content = [];
  if (task.kind === 'walkthrough') {
    content.push({ type: 'document', source: { type: 'base64', media_type: 'application/pdf', data: pdfBase64(task.packet) } });
  }
  content.push({ type: 'text', text: `${task.kind === 'walkthrough' ? P.CHECK_WALK : P.CHECK_GEN}\n\nQUESTIONS:\n${JSON.stringify(blind, null, 1)}` });
  return guardedCall(meta, () => callClaude({ name, model: config.checker.model, effort: config.checker.effort, system: P.SYSTEM_CHECKER, content, schema: P.CHECK_SCHEMA }));
}

// ---------- page images (for checking figures against the original) ----------
function renderPages() {
  if (DRY || !Array.isArray(config.renderPages) || !config.renderPages.length) return;
  try {
    const dir = path.join(outDir, 'pages');
    fs.mkdirSync(dir, { recursive: true });
    for (const key of config.renderPages) {
      execFileSync('pdftoppm', ['-r', '80', '-png', path.join(here, config.packets[key].file), path.join(dir, key)], { stdio: 'ignore' });
    }
    log(`page images: ${fs.readdirSync(dir).length} saved`);
  } catch (err) {
    log(`page images skipped: ${err.message}`);
  }
}

// ---------- main ----------
async function main() {
  preflight();
  const plan = [...LANES.values()].map((l) => `${l.writer.id}: ${l.items.map((it) => it.task.id + (it.repeats > 1 ? `.r${it.r}` : '')).join(',')}`).join(' | ');
  log(`run ${runId}${DRY ? ' (dry run)' : ''} | cap $${BUDGET} | ${plan} | checker ${config.checker.model}`);
  writeSummary();

  // Each writer works through its own list in order; writers run side by side.
  const outputs = [];
  await Promise.all([...LANES.values()].map(async ({ writer, items }) => {
    for (const { task, r, repeats, reuse } of items) {
      const parsed = reuse ? reuseOutput(writer, task, r, repeats, reuse) : await writerCall(writer, task, r, repeats);
      outputs.push({ writer, task, parsed, r, repeats });
    }
  }));

  // Blind answer checks, one at a time.
  for (const { writer, task, parsed, r, repeats } of outputs) {
    if (DRY || (parsed && Array.isArray(parsed.questions) && parsed.questions.length)) {
      await checkerCall(writer, task, DRY ? { questions: [{ id: 'x', type: 'grid_in', stem: 's', choices: [], figure: { needed: false, svg: '' } }] } : parsed, r, repeats);
    }
  }

  renderPages();
  log(`finished | spent $${spent.toFixed(2)} of the $${BUDGET} cap`);
  writeSummary(true);
}

main().catch((err) => {
  log(`FATAL ${err.message}`);
  writeSummary();
  process.exit(1);
});
