// The real builder makes a study guide from the made-up 20-page request in packet.mjs, with real AI calls. Runs on GitHub
// (bench-study-guide.yml), never on main.
//
//   node run.mjs <results folder>
//
// run-request.json says what to run:
//   ai          "gemini": one guide, as the form makes it | "claude" (without this line)
//   levels      Claude's thinking levels, one guide each, in this order: "low" | "medium" | "high" | "xhigh" | "max"
//   budgetUsd   the limit for all of them together. Claude's is held by meter.mjs: each guide gets an equal share, and what
//               the ones before it left over. Gemini's is held by the builder itself (MOST_USD in scripts/build_hub.js)
//
// Gemini's answers are kept as they came, so nothing that was paid for is lost if the builder can't use them. If a guide
// by Claude stops halfway, its finished steps stay in the results folder's neighbor "steps", so the next run goes on from
// there, as long as nothing in scripts/guide was changed.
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
const { ai = 'claude', levels, budgetUsd } = JSON.parse(fs.readFileSync(process.env.RUN_REQUEST || path.join(here, 'run-request.json'), 'utf8'));
const LIMIT = 45; // minutes per guide
const UPLOADS = ['review.pdf', 'notes-1.jpg', 'notes-2.jpg', 'notes-3.jpg', 'vocabulary-1.jpg', 'vocabulary-2.jpg', 'lab.jpg', 'quiz-1.jpg', 'quiz-2.jpg'];
const log = (text) => console.log(`[${new Date().toISOString().slice(11, 19)}] ${text}`);
const [keyName, guides] = ai === 'gemini' ? ['GEMINI_API_KEY', ['gemini']] : ['ANTHROPIC_API_KEY', levels];
const noKey = (text) => text.split(process.env[keyName].trim()).join('(key)'); // the results are public

// Claude gets to see its page, for which this computer needs a browser. Without one, the test stops here, before it costs anything.
if (ai === 'claude') {
  if (!canLook) throw new Error('There is no browser here.');
  await lookAt('<!DOCTYPE html><title>Try-out</title><p>Can this computer open a page?</p>');
}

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
for (const [i, name] of guides.entries()) {
  log(`--- ${name}`);
  meter.limitUsd = (budgetUsd * (i + 1)) / guides.length;
  error = undefined;
  const [spent, calls] = [meter.spentUsd, meter.calls.length];
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'guide-'));
  const folder = path.join(out, name);
  fs.mkdirSync(folder, { recursive: true });
  const [how, settings] = ai === 'gemini'
    ? [{ guide: true }, { GEMINI_MOST_USD: String(budgetUsd), GEMINI_QUIET_MINUTES: '15', KEEP_DIR: folder }]
    : [{ effort: name }, { ANTHROPIC_BASE_URL: meter.address, KEEP_DIR: path.join(out, '../steps') }];
  const job = { ...form, provider: ai, ...how, slug: 'guide', outputPrefix: '', fileIds: UPLOADS, webAppUrl: `http://127.0.0.1:${sheet.address().port}/`, sheetName: 'Test', row: 2, token: 'test' };
  const standIn = JSON.parse(process.env.STAND_IN || '{}'); // for a free try-out
  const env = { PATH: process.env.PATH, HOME: os.homedir(), [keyName]: process.env[keyName], CLIENT_PAYLOAD: JSON.stringify(job), ...settings, ...standIn };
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
  if (ai === 'gemini') meter.spentUsd = Number([...text.matchAll(/\$([\d.]+) so far/g)].pop()?.[1] || 0);
  fs.writeFileSync(path.join(folder, 'log.txt'), noKey(text));
  if (ok) fs.copyFileSync(page, path.join(folder, 'guide.html'));
  results.push({
    name,
    ok,
    error: ok ? undefined : error || (code === null ? `stopped after ${LIMIT} minutes` : `stopped with code ${code}`),
    characters: ok ? fs.readFileSync(page, 'utf8').length : 0,
    costUsd: Math.round((meter.spentUsd - spent) * 1e4) / 1e4,
    seconds: Math.round((Date.now() - started) / 1000),
    calls: meter.calls.slice(calls),
  });
  fs.writeFileSync(path.join(out, 'results.json'), noKey(JSON.stringify({ budgetUsd, spentUsd: Math.round(meter.spentUsd * 1e4) / 1e4, results }, null, 1)));
}
for (const r of results) log(`${r.name}: ${r.ok ? `${r.characters} characters` : `FAILED (${r.error})`}, $${r.costUsd}, ${r.seconds} s`);
log(`$${meter.spentUsd.toFixed(2)} of $${budgetUsd} spent`);
meter.close();
sheet.close();
