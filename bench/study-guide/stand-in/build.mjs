// The real builder (scripts/build_hub.js) makes a guide with the stand-in: a small one, or with full the one for 20 pages.
//   node build.mjs      makes the big one and says where it is
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { small, standIn } from './claude.mjs';
import { request } from '../packet.mjs';

const packet = path.join(import.meta.dirname, '../packet/');
const UPLOADS = ['review.pdf', 'notes-1.jpg', 'notes-2.jpg', 'notes-3.jpg', 'vocabulary-1.jpg', 'vocabulary-2.jpg', 'lab.jpg', 'quiz-1.jpg', 'quiz-2.jpg'];

export async function build({ play, bad, full, files = full ? UPLOADS : ['review.pdf', 'quiz-1.jpg'], env = {}, job = {} } = {}) {
  const claude = await standIn(play, { bad, ...(!full && { content: small }) });
  let error;
  const sheet = http.createServer(async (req, res) => {
    const name = new URL(req.url, 'http://x').searchParams.get('fileId');
    if (name) return res.end(JSON.stringify({ ok: true, name, mimeType: name.endsWith('.pdf') ? 'application/pdf' : 'image/jpeg', base64: fs.readFileSync(packet + name).toString('base64') }));
    const chunks = [];
    for await (const c of req) chunks.push(c);
    error = JSON.parse(Buffer.concat(chunks)).error;
    return res.end('{"ok":true}');
  });
  await new Promise((r) => { sheet.listen(0, '127.0.0.1', r); });
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'guide-'));
  const payload = { ...request, provider: 'claude', effort: 'medium', slug: 'guide', outputPrefix: '', fileIds: files, webAppUrl: `http://127.0.0.1:${sheet.address().port}/`, sheetName: 'Test', row: 2, token: 'test', ...job };
  const started = Date.now();
  let log = '';
  const child = spawn(process.execPath, [path.join(import.meta.dirname, '../../../scripts/build_hub.js')], { cwd: dir, env: { ...process.env, ANTHROPIC_API_KEY: 'sk-test-123', ANTHROPIC_BASE_URL: claude.address, CLIENT_PAYLOAD: JSON.stringify(payload), CLAUDE_WAITS: '0.2,0.2,0.2,0.2', ...env } });
  for (const s of [child.stdout, child.stderr]) s.on('data', (c) => { log += c; });
  const code = await new Promise((r) => { child.on('close', r); });
  claude.close();
  sheet.close();
  const page = path.join(dir, 'guide/index.html');
  const result = path.join(dir, '.build_result.json');
  return { code, error, log, dir, seen: claude.seen, seconds: (Date.now() - started) / 1000, html: fs.existsSync(page) ? fs.readFileSync(page, 'utf8') : '', meta: fs.existsSync(result) ? JSON.parse(fs.readFileSync(result, 'utf8')) : null };
}

if (process.argv[1] === import.meta.filename) {
  const { code, error, log, seen, seconds, html, meta, dir } = await build({ full: true });
  console.log(log);
  console.log({ code, error, seconds, characters: html.length, billed: seen.billed.toFixed(2), told: meta?.costUsd.toFixed(2), most: seen.most });
  console.table(seen.asked);
  console.log(path.join(dir, 'guide/index.html'));
}
