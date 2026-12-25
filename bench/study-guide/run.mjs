// The real builder makes a study guide from the made-up 20-page request in packet.mjs, with real AI calls. Runs on GitHub
// (bench-study-guide.yml), never on main.
//
//   node run.mjs <results folder>
//
// run-request.json says what to run:
//   levels      thinking levels, one guide each, in this order: "low" | "medium" | "high" | "xhigh" | "max"
//   budgetUsd   the limit for all of them together; meter.mjs holds it
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { canLook, lookAt } from '../../sat-act/lib/look.mjs';
import { request as form } from './packet.mjs';
import { startMeter } from './meter.mjs';

const here = import.meta.dirname;
const out = path.resolve(process.argv[2]);
const { levels, budgetUsd } = JSON.parse(fs.readFileSync(process.env.RUN_REQUEST || path.join(here, 'run-request.json'), 'utf8'));
const KEPT_FOR_NEXT = 2.3; // dollars; enough for an answer of 110,000 tokens, about twice a long guide
const LIMIT = 50; // minutes per guide; the longest answers take Claude about 40
const UPLOADS = ['review.pdf', 'notes-1.jpg', 'notes-2.jpg', 'notes-3.jpg', 'vocabulary-1.jpg', 'vocabulary-2.jpg', 'lab.jpg', 'quiz-1.jpg', 'quiz-2.jpg'];
const log = (text) => console.log(`[${new Date().toISOString().slice(11, 19)}] ${text}`);
const noKey = (text) => text.split(process.env.ANTHROPIC_API_KEY.trim()).join('(key)'); // the results are public

// Claude gets to see its page, for which this computer needs a browser. Without one, the test stops here, before it costs anything.
if (!canLook) throw new Error('There is no browser here.');
await lookAt('<!DOCTYPE html><title>Try-out</title><p>Can this computer open a page?</p>');

// Hands the builder its uploads and takes its error message, as the Sheet's script would.
let error;
const sheet = http.createServer(async (req, res) => {
  const name = new URL(req.url, 'http://x').searchParams.get('fileId');
  if (name) return res.end(JSON.stringify({ ok: true, name, mimeType: name.endsWith('.pdf') ? 'application/pdf' : 'image/jpeg', base64: fs.readFileSync(path.join(here, 'packet', name)).toString('base64') }));
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  error = JSON.parse(Buffer.concat(chunks)).error;
  return res.end('{"ok":true}');
});
await new Promise((resolve) => sheet.listen(0, '127.0.0.1', resolve));

const meter = await startMeter(log);
const results = [];
for (const [i, effort] of levels.entries()) {
  log(`--- ${effort}`);
  meter.limitUsd = budgetUsd - (levels.length - 1 - i) * KEPT_FOR_NEXT;
  error = undefined;
  const [spent, calls] = [meter.spentUsd, meter.calls.length];
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'guide-'));
  const job = { ...form, provider: 'claude', effort, slug: 'guide', outputPrefix: '', fileIds: UPLOADS, webAppUrl: `http://127.0.0.1:${sheet.address().port}/`, sheetName: 'Test', row: 2, token: 'test' };
  const first = path.join(dir, 'first.html'); // the guide before Claude looked at it
  const env = { PATH: process.env.PATH, HOME: os.homedir(), ANTHROPIC_API_KEY: process.env.ANTHROPIC_API_KEY, ANTHROPIC_BASE_URL: meter.address, CLIENT_PAYLOAD: JSON.stringify(job), KEEP_FIRST: first };
  const started = Date.now();
  let text = '';
  const child = spawn(process.execPath, [path.join(here, '../../scripts/build_hub.js')], { cwd: dir, env, timeout: LIMIT * 60000 });
  for (const stream of [child.stdout, child.stderr]) {
    stream.on('data', (chunk) => {
      text += chunk;
      process.stdout.write(noKey(String(chunk)));
    });
  }
  const code = await new Promise((resolve) => child.on('close', resolve));

  const page = path.join(dir, 'guide/index.html');
  const ok = fs.existsSync(page);
  const folder = path.join(out, effort);
  fs.mkdirSync(folder, { recursive: true });
  fs.writeFileSync(path.join(folder, 'log.txt'), noKey(text));
  if (ok) fs.copyFileSync(page, path.join(folder, 'guide.html'));
  if (fs.existsSync(first)) fs.copyFileSync(first, path.join(folder, 'first.html'));
  results.push({
    effort,
    ok,
    error: ok ? undefined : error || (code === null ? `stopped after ${LIMIT} minutes` : `stopped with code ${code}`),
    characters: ok ? fs.readFileSync(page, 'utf8').length : 0,
    costUsd: Math.round((meter.spentUsd - spent) * 1e4) / 1e4,
    seconds: Math.round((Date.now() - started) / 1000),
    calls: meter.calls.slice(calls),
  });
  fs.writeFileSync(path.join(out, 'results.json'), noKey(JSON.stringify({ budgetUsd, spentUsd: Math.round(meter.spentUsd * 1e4) / 1e4, results }, null, 1)));
}
for (const r of results) log(`${r.effort}: ${r.ok ? `${r.characters} characters` : `FAILED (${r.error})`}, $${r.costUsd}, ${r.seconds} s`);
log(`$${meter.spentUsd.toFixed(2)} of $${budgetUsd} spent`);
meter.close();
sheet.close();
