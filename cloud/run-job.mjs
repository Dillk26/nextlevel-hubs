#!/usr/bin/env node
// One build (a Cloud Run job). Takes the request the front door saved, runs the same builder program the live site
// uses with the company's name, logo and colors, puts the finished page in the bucket and reports back to the Google
// Sheet's script.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { deleteObject, listObjects, readObject, writeObject } from './google.mjs';
import { readCompany } from './companies.mjs';
import { LANES } from './lanes.mjs';

const ROOT = path.resolve(import.meta.dirname, '..');
const RESULT_FILE = path.join(ROOT, '.build_result.json');
const LIMIT_MINUTES = Number(process.env.BUILD_LIMIT_MINUTES || 55); // the Cloud Run job itself stops at 60
const STEPS = fs.mkdtempSync(path.join(os.tmpdir(), 'steps-'));
const requestFile = `jobs/${process.env.BUILD_ID}.json`;

// Runs the builder. Returns why it was stopped ('' if it ended by itself) and whether it already reported its own
// failure: the study hub builder does that, and a second report would send a second email.
function runBuilder(program, job, brand) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'build-'));
  const settings = { GITHUB_EVENT_PATH: path.join(dir, 'event.json'), KEEP_DIR: STEPS };
  fs.writeFileSync(settings.GITHUB_EVENT_PATH, JSON.stringify({ client_payload: { job } }));
  if (brand) {
    // Only this part of the settings may appear on a page. The approver's email and the page limit stay out.
    settings.BRAND_FILE = path.join(dir, 'brand.json');
    fs.writeFileSync(settings.BRAND_FILE, JSON.stringify(brand));
  }
  fs.rmSync(RESULT_FILE, { force: true });
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [program], { cwd: ROOT, env: { ...process.env, ...settings }, stdio: ['ignore', 'pipe', 'pipe'] });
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

// Claude makes study guides in steps, and the builder keeps the finished ones in STEPS until the guide is done. If it
// stops halfway, they go to the bucket. When the same form is sent again, the builder finds them and goes on from there.
// The bucket deletes them after 7 days. "folder" is the company's place for them; fetchSteps returns what was in it.
async function fetchSteps(folder) {
  const names = await listObjects(folder);
  await Promise.all(names.map(async (name) => {
    const file = path.join(STEPS, name.slice(folder.length));
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, await readObject(name));
  }));
  return names;
}
async function saveSteps(folder, before) {
  const files = fs.readdirSync(STEPS, { recursive: true }).filter((file) => fs.statSync(path.join(STEPS, file)).isFile());
  const now = files.map((file) => folder + file);
  await Promise.all([
    ...files.filter((file) => !before.includes(folder + file)).map((file) => writeObject(folder + file, fs.readFileSync(path.join(STEPS, file)), 'text/plain; charset=utf-8')),
    ...before.filter((name) => !now.includes(name)).map((name) => deleteObject(name)),
  ]);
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
const { event_type: type, company: companyId, usage, job } = JSON.parse(saved);
const { folder, program, ai } = LANES.get(type);

let result;
let reported = false;
const failed = (error) => ({ action: 'buildResult', ok: false, error, sheetName: job.sheetName, row: job.row, token: job.token, assignmentId: job.assignmentId });
try {
  const company = await readCompany(companyId);
  const site = company.address || `${process.env.FRONT_URL}/${companyId}`;
  Object.assign(job, { siteBase: site, customDomain: site, outputPrefix: folder, ...ai }); // page links use the company's address
  const [stepsFolder, noSteps] = [`jobs/steps/${companyId}/`, (err) => console.error(`the finished steps: ${err.message}`)];
  const steps = ai?.provider === 'claude' && await fetchSteps(stepsFolder).catch(noSteps);
  const run = await runBuilder(program, job, company.brand);
  reported = run.reported;
  if (steps) await saveSteps(stepsFolder, steps).catch(noSteps);
  try { result = JSON.parse(fs.readFileSync(RESULT_FILE, 'utf8')); } catch { /* it never got that far */ }
  if (run.stopped || !result) result = failed(run.stopped || 'The builder stopped before it finished. See the build\'s log in Google Cloud.');
  if (result.ok) {
    const page = path.join(folder, job.slug, 'index.html');
    await writeObject(`companies/${companyId}/${page}`, fs.readFileSync(path.join(ROOT, page)), 'text/html; charset=utf-8');
    console.log(`page saved: ${result.liveUrl}`);
  }
} catch (err) {
  result = failed(err.message);
}
if (!result.ok) console.error(`BUILD FAILED: ${result.error}`);
if (usage) {
  // A page that was made keeps its place in the month's count, now with what it cost. A failed one gives it back.
  const record = `${JSON.stringify({ company: companyId, type, costUsd: result.costUsd, seconds: Math.round(result.durationSec) })}\n`;
  await (result.ok ? writeObject(usage, record, 'application/json') : deleteObject(usage)).catch((err) => console.error(err.message));
}
if (!reported) reported = !job.webAppUrl || await report(job.webAppUrl, result);

// A finished request is deleted. A failed one stays (the bucket removes it after 7 days) so it can be run again.
if (result.ok && reported) await deleteObject(requestFile);
else process.exitCode = 1;
