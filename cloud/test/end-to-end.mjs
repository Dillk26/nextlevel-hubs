#!/usr/bin/env node
// Tests the whole path on this computer: form -> script -> front door -> build job -> page -> report -> review email.
// The Google scripts and both builders are the real ones. Google Cloud, Gemini and Claude are stand-ins (fakes.mjs),
// so nothing is spent and nothing live is touched.
//
//   npm ci --prefix sat-act                            once
//   node cloud/test/end-to-end.mjs                     uses this computer's Node and Python
//   node cloud/test/end-to-end.mjs --image <name>      uses the container image instead
//   ... --hub-script <file>                            also runs the large study guide script (it isn't in this repo)
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { spawn } from 'node:child_process';
import { loadScript } from './google-script.mjs';

const ROOT = path.resolve(import.meta.dirname, '../..');
const opt = (name) => { const i = process.argv.indexOf(`--${name}`); return i > -1 ? process.argv[i + 1] : null; };
const KEY = 'test-builder-key';
const PHOTO = '1PhotoPhotoPhotoPhotoPhotoPhoto1';
// a very small iPhone-format (HEIC) photo
const HEIC = Buffer.from('AAAAHGZ0eXBoZWljAAAAAG1pZjFoZWljbWlhZgAAAX1tZXRhAAAAAAAAACFoZGxyAAAAAAAAAABwaWN0AAAAAAAAAAAAAAAAAAAAACJpbG9jAAAAAERAAAEAAQAAAAABoQABAAAAAAAAAREAAAAjaWluZgAAAAAAAQAAABVpbmZlAgAAAAABAABodmMxAAAAAA5waXRtAAAAAAABAAAA/WlwcnAAAADdaXBjbwAAAHZodmNDAQNwAAAAkAAAAAAAHvAA/P34+AAADwNgAAEAGEABDAH//wNwAAADAJAAAAMAAAMAHroCQGEAAQAqQgEBA3AAAAMAkAAAAwAAAwAeoCCBBZbq5Ka5uAhoMCAAAAMDIAAAAwAhYgABAAZEAcFzwIkAAAATY29scm5jbHgAAQANAAaAAAAAFGlzcGUAAAAAAAAAQAAAAEAAAAAoY2xhcAAAAEAAAAABAAAAMAAAAAEAAAAAAAAAAv////AAAAACAAAAEHBpeGkAAAAAAwgICAAAABhpcG1hAAAAAAAAAAEAAQWBAgMFhAAAARltZGF0AAABDSgBrxmA9wGpN97t2NOoRhgEY1HZfZ5yRiYu5ZzvGnAD0pJQSI8KVHSKRxZE6ZgAeBaRQ+mEBWDr7sBFwbhVKlQ2R2qzKdLX5pS+2X2lUawxz32Mb///WoQPOIvlXqqESKC86GIBcQlm6FYwvbM8X6DlQ8rfQsHgofZvJF9JkxSR8/UumPKRsy/nlxVbw9A6hAv9XsZ4To8JrSYkIi8Qr+KgqXTBoJh8rutysLG4eM+kZfkKbJAQzJS7zOuiJ1duyn+XTEhp/f0vXM70MGAsXRB6HATKDhQorXTPfzbEt/issmXoIxWneS0zWF1W0WgqjkVR01FpK7eQYgpcb+ltBV29HPoWaovx45Aq6kww', 'base64');

let failures = 0;
function check(name, ok, info) {
  if (!ok) failures++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok || info === undefined ? '' : `  -> ${JSON.stringify(info)}`}`);
}
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(test, seconds = 40) {
  for (const end = Date.now() + seconds * 1000; Date.now() < end; await wait(100)) if (test()) return true;
  return false;
}

// ---- The Google side: each script's web app. Like Google, it answers with a redirect to the reply.
const scripts = {};
const reports = []; // reports for requests sent straight to the front door, without a script
const replies = [];
const webApp = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  const [, name] = url.pathname.split('/');
  if (name === 'reply') return res.end(replies[url.searchParams.get('n')]);
  const chunks = [];
  for await (const c of req) chunks.push(c);
  const body = Buffer.concat(chunks).toString('utf8');
  let text = '{"ok":true}';
  if (name === 'direct') reports.push(JSON.parse(body));
  else text = req.method === 'POST' ? scripts[name].post(body) : scripts[name].get(Object.fromEntries(url.searchParams));
  res.writeHead(302, { Location: `/reply?n=${replies.push(text) - 1}` }).end();
});
await new Promise((r) => webApp.listen(0, '127.0.0.1', r));
const google = `http://127.0.0.1:${webApp.address().port}`;

// ---- The front door
const bucket = fs.mkdtempSync(path.join(os.tmpdir(), 'bucket-'));
fs.chmodSync(bucket, 0o777);
const port = 18000 + (process.pid % 1000);
const door = `http://127.0.0.1:${port}`;
const settings = { PORT: port, PROJECT: 'p', REGION: 'r', JOB: 'j', BUCKET: 'pages', BUILD_KEY: KEY };
const image = opt('image');
const name = `front-door-${process.pid}`;
const server = image
  ? spawn('docker', ['run', '--rm', '--name', name, '--network', 'host', '-v', `${import.meta.dirname}:/fakes:ro`, '-v', `${bucket}:/bucket`,
    ...Object.entries({ ...settings, FAKE_BUCKET: '/bucket', NODE_OPTIONS: '--import=/fakes/fakes.mjs' }).flatMap(([k, v]) => ['-e', `${k}=${v}`]), image])
  : spawn(process.execPath, ['cloud/server.mjs'], { cwd: ROOT, env: { ...settings, PATH: process.env.PATH, FAKE_BUCKET: bucket, NODE_OPTIONS: `--import=${import.meta.dirname}/fakes.mjs` } });
let log = '';
for (const s of [server.stdout, server.stderr]) s.on('data', (d) => { log += d; });

const post = (body, key = KEY) => fetch(`${door}/repos/dillk26/nextlevel-hubs/dispatches`, { method: 'POST', headers: { Authorization: `Bearer ${key}` }, body: typeof body === 'string' ? body : JSON.stringify(body) });
const direct = (type, slug, extra) => post({ event_type: type, client_payload: { job: { sheetName: 'Form Responses 1', row: 2, token: slug, webAppUrl: `${google}/direct/exec`, slug, ...extra } } });
const waiting = () => fs.readdirSync(bucket).filter((f) => f.startsWith('jobs')).length;

try {
  let up = false;
  for (let i = 0; i < 100 && !up; i++) { up = await fetch(door).then((r) => r.ok, () => false); if (!up) await wait(100); }
  check('the front door starts', up, log);

  // ---- What the front door accepts and refuses
  const hub = { event_type: 'build-study-hub', client_payload: { job: { slug: 'abc-123' } } };
  check('wrong key is refused', (await post(hub, 'nope')).status === 401);
  check('missing key is refused', (await post(hub, '')).status === 401);
  check('unknown request type is refused', (await post({ ...hub, event_type: 'constructor' })).status === 422);
  check('unsafe page name is refused', (await post({ ...hub, client_payload: { job: { slug: '../../etc' } } })).status === 422);
  check('broken request is refused', (await post('{')).status === 400);
  check('refused requests start nothing', waiting() === 0);
  const missing = await fetch(`${door}/hw/nobody-1234567/`);
  check('unknown page: friendly 404, never cached', missing.status === 404 && missing.headers.get('cache-control') === 'no-store' && /isn’t here/.test(await missing.text()));
  check('other methods are refused', (await fetch(`${door}/hw/abc/`, { method: 'DELETE' })).status === 405);

  // ---- SAT/ACT: the real script, with only the address replaced
  const code = fs.readFileSync(path.join(ROOT, 'apps-script/sat-act/Code.js'), 'utf8');
  check('SAT/ACT script: the address to replace appears once', code.split('https://api.github.com').length === 2);
  const files = { [PHOTO]: { name: 'IMG_0001.HEIC', type: 'image/heif', bytes: HEIC } };
  const photo = `https://drive.google.com/open?id=${PHOTO}`;
  const sat = scripts.sat = loadScript(code.replace('https://api.github.com', door), {
    properties: { GITHUB_TOKEN: KEY, WEB_APP_URL: `${google}/sat/exec`, REVIEW_EMAIL: 'owner@example.com' }, tab: 'Requests', files,
    headers: ['Timestamp', 'Email Address', 'Tutor Name', 'Tutor Email', 'Student First Name', 'Student Email', 'Test Section', 'Homework Type', 'Topics', 'Difficulty', 'Number of Questions', 'Homework pages (photos or PDF)'],
  });
  sat.submit({ 'Email Address': 'tutor@example.com', 'Tutor Name': 'Alex', 'Tutor Email': 'tutor@example.com', 'Student First Name': 'sam', 'Student Email': 'sam@example.com', 'Test Section': 'SAT Math', 'Homework Type': 'Walk through uploaded homework (photos or PDF), New practice questions written by AI', Topics: '', Difficulty: 'Mixed', 'Number of Questions': '5', 'Homework pages (photos or PDF)': photo });
  check('SAT/ACT: the script starts the build', /^BUILDING/.test(sat.sheet.last().Status), sat.sheet.last().Status);
  // ---- Large study guides: the real script if given, and the builder on its own either way
  let guide = null;
  if (opt('hub-script')) {
    const hubCode = fs.readFileSync(opt('hub-script'), 'utf8');
    check('study guide script: the address to replace appears once', hubCode.split('https://api.github.com').length === 2);
    guide = scripts.guide = loadScript(hubCode.replace('https://api.github.com', door), {
      properties: { GITHUB_TOKEN: KEY, WEB_APP_URL: `${google}/guide/exec`, REVIEW_EMAIL: 'owner@example.com' }, tab: 'Form Responses 1', files,
      // the low tier form's questions, which this script can run too
      headers: ['Timestamp', 'Tutor Name', 'Student First Name', 'Subject, Unit & Test Date', 'What should the Study Hub include?', 'Extra Notes / Prompt (Optional)', 'Upload Study Materials (Photos / PDFs)', 'Hub Status', 'Live Study Hub URL'],
    });
    guide.submit({ 'Tutor Name': 'Alex', 'Student First Name': 'Sam', 'Subject, Unit & Test Date': 'Biology Unit 2', 'What should the Study Hub include?': 'Practice tests', 'Upload Study Materials (Photos / PDFs)': photo });
    check('study guide: the script starts the build', /^BUILDING/.test(guide.sheet.last()['Hub Status']), guide.sheet.last()['Hub Status']);
  }
  await direct('build-study-hub', 'good-hub', { studentName: 'Sam', subjectInfo: 'Cells' });
  // ---- The free check that cloud/setup.sh ends with
  if (image) await post({ event_type: 'check', client_payload: { job: { slug: 'setup-check', number: 7 } } });
  // ---- Things that go wrong, all at once
  await direct('build-study-hub', 'broken-hub', { extraNotes: 'BREAK' });
  await direct('build-study-hub', 'slow-hub', { extraNotes: 'SLOW' });
  await direct('build-study-hub', 'nosave-hub', {});
  await direct('build-sat-act-hw', 'broken-homework', { assignmentId: 'hw_1', submitToken: 's', modes: ['generate'], sections: [{ name: 'SAT Math', domains: [] }], count: 5, aiNotes: 'BREAK' });

  await until(() => !/^BUILDING/.test(sat.sheet.last().Status));
  const row = sat.sheet.last();
  check('SAT/ACT: ready, with the wrong answer keys flagged', row.Status === 'READY: check flagged answers' && row.Questions === 8 && row.Checker === '6/8 agree (2 flagged)', [row.Status, row.Questions, row.Checker]);
  if (image) check('SAT/ACT: the iPhone photo was converted', /upload 1: IMG_0001\.HEIC/.test(log) && !/could not convert/.test(log));
  check('SAT/ACT: one review email', sat.mails.length === 1 && sat.mails[0].to === 'owner@example.com' && sat.mails[0].htmlBody.includes(row['Page URL']), sat.mails.map((m) => m.subject));
  check('SAT/ACT: the page link uses the new site', row['Page URL'] === `${door}/hw/${row['Page Slug']}/`, row['Page URL']);
  const page = await fetch(row['Page URL']);
  const html = await page.text();
  check('SAT/ACT: the page opens', page.status === 200 && page.headers.get('content-type') === 'text/html; charset=utf-8' && html.includes('id="homework-data"'), page.status);
  check('SAT/ACT: the page is hidden from search engines and compressed', page.headers.get('x-robots-tag') === 'noindex, nofollow' && page.headers.get('content-encoding') === 'gzip');
  check('the page also opens without the last slash', (await fetch(row['Page URL'].slice(0, -1))).status === 200);

  if (guide) {
    await until(() => !/^BUILDING/.test(guide.sheet.last()['Hub Status']));
    const g = guide.sheet.last();
    check('study guide: ready, one review email', g['Hub Status'] === 'READY FOR REVIEW' && guide.mails.length === 1, [g['Hub Status'], guide.mails.map((m) => m.subject)]);
    check('study guide: the page opens at its link', g['Live Study Hub URL'].startsWith(`${door}/drafts/`) && /<h1>Cells/.test(await (await fetch(g['Live Study Hub URL'])).text()), g['Live Study Hub URL']);
  }

  if (image) {
    await until(() => /page saved: \S+\/hw\/setup-check\//.test(log));
    check('setup check: its page opens', /Check 7\./.test(await (await fetch(`${door}/hw/setup-check/`)).text()));
  }

  await until(() => reports.length >= 5);
  await wait(2000); // long enough for a second report to show up, if there were one
  const reportOf = (token) => reports.filter((r) => r.token === token);
  const only = (token) => (reportOf(token).length === 1 ? reportOf(token)[0] : {});
  check('study hub: built and reported once', only('good-hub').ok === true && only('good-hub').liveUrl === `${door}/drafts/good-hub/`, reportOf('good-hub'));
  check('study hub: the page opens', /<h1>Cells/.test(await (await fetch(`${door}/drafts/good-hub/`)).text()));
  check('unfinished study hub: reported once as failed', /truncated/.test(only('broken-hub').error), reportOf('broken-hub'));
  check('failed homework: reported once as failed', only('broken-homework').ok === false && /invalid JSON/.test(only('broken-homework').error), reportOf('broken-homework'));
  check('build that never ends: stopped and reported once', /took longer than/.test(only('slow-hub').error), reportOf('slow-hub'));
  check('page that can’t be saved: reported once as failed', /Could not save drafts\/nosave-hub/.test(only('nosave-hub').error), reportOf('nosave-hub'));
  check('failed pages are not shown', (await fetch(`${door}/drafts/broken-hub/`)).status === 404);
  check('finished requests are deleted, the 4 failed ones kept', waiting() === 4, waiting());
  check('a waiting request can’t be opened from the web', (await fetch(`${door}/${fs.readdirSync(bucket).find((f) => f.startsWith('jobs'))}`)).status === 404 && (await fetch(`${door}/jobs/x.json`)).status === 404);
  check('no private codes in the logs', !log.includes(row['Approval Token']) && !log.includes(row['Submit Token']) && !log.includes(KEY));
} finally {
  if (image) spawn('docker', ['stop', '-t', '1', name], { stdio: 'ignore' });
  else server.kill();
  webApp.close();
  fs.rmSync(bucket, { recursive: true, force: true });
}
if (failures) console.log(`\n--- log ---\n${log}`);
console.log(failures ? `\n${failures} check(s) failed` : '\nAll checks passed');
process.exitCode = failures ? 1 : 0;
