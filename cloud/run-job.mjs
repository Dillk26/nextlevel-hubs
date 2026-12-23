#!/usr/bin/env node
// One build (a Cloud Run job). Takes the request the front door saved, runs the same builder program the live site
// uses, puts the finished page in the bucket and reports back to the Google Sheet's script.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { readObject, writeObject, deleteObject } from './google.mjs';
import { LANES } from './lanes.mjs';

const ROOT = path.resolve(import.meta.dirname, '..');
const RESULT_FILE = path.join(ROOT, '.build_result.json');
const SITE = (process.env.SITE_BASE || process.env.FRONT_URL || '').replace(/\/+$/, '');
const LIMIT_MINUTES = Number(process.env.BUILD_LIMIT_MINUTES || 55); // the Cloud Run job itself stops at 60
const requestFile = `jobs/${process.env.BUILD_ID}.json`;

// Runs the builder. Returns why it was stopped ('' if it ended by itself) and whether it already reported its own
// failure: the study hub builder does that, and a second report would send a second email.
function runBuilder(program, job) {
  const eventFile = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'build-')), 'event.json');
  fs.writeFileSync(eventFile, JSON.stringify({ client_payload: { job } }));
  fs.rmSync(RESULT_FILE, { force: true });
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [program], { cwd: ROOT, env: { ...process.env, GITHUB_EVENT_PATH: eventFile }, stdio: ['ignore', 'pipe', 'pipe'] });
    let output = '';
    let stopped = '';
    const stop = (why) => { stopped ||= why; child.kill('SIGKILL'); };
    const timer = setTimeout(stop, LIMIT_MINUTES * 60000, `The build took longer than ${LIMIT_MINUTES} minutes and was stopped.`);
    process.once('SIGTERM', stop.bind(null, 'Google Cloud stopped the build before it finished.'));
    for (const stream of ['stdout', 'stderr']) {
      child[stream].on('data', (chunk) => {
        process[stream].write(chunk);
        output = (output + chunk).slice(-20000);
      });
    }
    child.on('error', reject);
    child.on('close', () => {
      clearTimeout(timer);
      resolve({ stopped, reported: /Callback response: 2\d\d/.test(output) });
    });
  });
}

// Sends the result to the Sheet's script, which records it and emails the review. Tried again if Google doesn't answer.
async function report(url, result) {
  for (let i = 1; ; i++) {
    let problem;
    try {
      const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(result), redirect: 'follow' });
      const text = (await res.text()).slice(0, 200);
      if (res.ok) {
        console.log(`reported back: ${text}`);
        return /"ok"\s*:\s*true/.test(text);
      }
      problem = `HTTP ${res.status} ${text}`;
    } catch (err) {
      problem = err.message;
    }
    console.error(`report ${i} failed: ${problem}`);
    if (i === 4) return false;
    await new Promise((r) => setTimeout(r, 5000 * i));
  }
}

const saved = await readObject(requestFile);
if (!saved) throw new Error(`There is no saved request ${requestFile}.`);
const { event_type: type, job } = JSON.parse(saved);
const { folder, program } = LANES.get(type);
Object.assign(job, { siteBase: SITE, customDomain: SITE, outputPrefix: folder }); // page links use this site's address

let result;
let reported = false;
const failed = (error) => ({ action: 'buildResult', ok: false, error, sheetName: job.sheetName, row: job.row, token: job.token, assignmentId: job.assignmentId });
try {
  const run = await runBuilder(program, job);
  reported = run.reported;
  try { result = JSON.parse(fs.readFileSync(RESULT_FILE, 'utf8')); } catch { /* it never got that far */ }
  if (run.stopped || !result) result = failed(run.stopped || 'The builder stopped before it finished. See the build\'s log in Google Cloud.');
  if (result.ok) {
    const page = path.join(folder, job.slug, 'index.html');
    await writeObject(page, fs.readFileSync(path.join(ROOT, page)), 'text/html; charset=utf-8');
    console.log(`page saved: ${result.liveUrl}`);
  }
} catch (err) {
  result = failed(err.message);
}
if (!result.ok) console.error(`BUILD FAILED: ${result.error}`);
if (!reported) reported = !job.webAppUrl || await report(job.webAppUrl, result);

// A finished request is deleted. A failed one stays (the bucket removes it after 7 days) so it can be run again.
if (result.ok && reported) await deleteObject(requestFile);
else process.exitCode = 1;
