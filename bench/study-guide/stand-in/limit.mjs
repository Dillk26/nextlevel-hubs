// Does the spending limit of the paid test (../run.mjs) hold, with several requests at the same time?
//   node limit.mjs [part of a name]      about a minute for all of them
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { standIn } from './claude.mjs';

const RUN = path.join(import.meta.dirname, '../run.mjs');
async function run({ budgetUsd, play, levels = ['medium'], dir = fs.mkdtempSync(path.join(os.tmpdir(), 'limit-')), name = 'run-1' }) {
  const claude = await standIn(play);
  const request = path.join(dir, 'request.json');
  fs.writeFileSync(request, JSON.stringify({ levels, budgetUsd }));
  let log = '';
  const child = spawn(process.execPath, [RUN, path.join(dir, name)], { env: { ...process.env, ANTHROPIC_API_KEY: 'sk-test-123', CLAUDE_ADDRESS: claude.address, RUN_REQUEST: request } });
  for (const s of [child.stdout, child.stderr]) s.on('data', (c) => { log += c; });
  const code = await new Promise((r) => { child.on('close', r); });
  claude.close();
  fs.writeFileSync(path.join(dir, `${name}.log`), log);
  const file = path.join(dir, name, 'results.json');
  return { code, log, dir, seen: claude.seen, results: fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : null };
}
const slow = (seconds) => [{ on: /^(drawings|practice|screens)$/, once: false, do: { wait: seconds * 1000 } }];
const cases = {
  'enough for all': async () => { const r = await run({ budgetUsd: 20, play: slow(2) }); return [r.results.results[0].ok && r.seen.most >= 7 && !r.log.includes('waits for the others'), r]; },
  'they have to wait for each other': async () => { const r = await run({ budgetUsd: 8, play: slow(2) }); return [r.results.results[0].ok && r.log.includes('waits for the others') && r.seen.most < 7, r]; },
  'too little': async () => { const r = await run({ budgetUsd: 3, play: slow(1) }); return [r.seen.billed <= 3, r]; },
  'stops at the limit, then goes on with more': async () => {
    const a = await run({ budgetUsd: 2, play: slow(1) });
    const b = await run({ budgetUsd: 20, play: [], dir: a.dir, name: 'run-2' });
    return [!a.results.results[0].ok && a.seen.billed <= 2 && b.results.results[0].ok && !b.seen.asked.some(({ step }) => step === 'plan') && b.log.includes('already there'), b, a];
  },
  'every answer as long as allowed': async () => { const r = await run({ budgetUsd: 6, play: [{ on: /^(?!plan$)/, once: false, do: { tokens: 999999, whole: true } }] }); return [r.seen.billed <= 6, r]; },
};
await Promise.all(Object.entries(cases).filter(([name]) => !process.argv[2] || name.includes(process.argv[2])).map(async ([name, check]) => {
  const [fine, r, before] = await check();
  const held = r.seen.billed <= r.results.budgetUsd && r.results.spentUsd + 1e-3 >= r.seen.billed;
  console.log(`${fine && held && !r.log.includes('sk-test-123') ? 'ok ' : 'BAD'} ${name}: billed $${r.seen.billed.toFixed(2)}, meter $${r.results.spentUsd} of $${r.results.budgetUsd}, up to ${r.seen.most} at once, ${r.seen.asked.length} requests, ${r.results.results[0].seconds} s${before ? ` (before that: $${before.seen.billed.toFixed(2)}, ${before.results.results[0].error})` : ''}${r.results.results[0].ok ? '' : `\n      ${r.results.results[0].error}`}\n      ${r.dir}`);
}));
