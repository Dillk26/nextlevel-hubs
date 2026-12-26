#!/usr/bin/env node
// Tests the whole path on this computer, for two companies: form -> script -> front door -> build job -> page ->
// report -> emails, and the tool that adds a company. The Google scripts and both builders are the real ones.
// Google Cloud, Gemini and Claude are stand-ins (fakes.mjs and gcloud), so nothing is spent and nothing live is touched.
//
//   npm ci --prefix sat-act && pip install pillow pillow-heif numpy opencv-python-headless pypdfium2      once
//   node cloud/test/end-to-end.mjs                     uses this computer's Node and Python
//   node cloud/test/end-to-end.mjs --image <name>      uses the container image instead
//   ... --hub-script <file>                            also runs the script of the study forms (it isn't in this repo)
//
// It names the temp folder it worked in at the end, so you can open the pages it made.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { spawn } from 'node:child_process';
import { isDeepStrictEqual as same } from 'node:util';
import { loadBrand } from '../../sat-act/build-page.mjs';
import { fetchUploads } from '../../sat-act/lib/uploads.mjs';
import { LANES } from '../lanes.mjs';
import { loadScript } from './google-script.mjs';

const ROOT = path.resolve(import.meta.dirname, '../..');
const opt = (name) => { const i = process.argv.indexOf(`--${name}`); return i > -1 ? process.argv[i + 1] : null; };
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
async function serve(answer) {
  const server = http.createServer(answer);
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  return { address: `http://127.0.0.1:${server.address().port}`, close: () => server.close() };
}
// A logo with light letters and empty margins: a round symbol, a gap, and a bar that stands for the name
const LOGO = '<svg xmlns="http://www.w3.org/2000/svg" width="400" height="200"><circle cx="100" cy="100" r="30" fill="#F2A33A"/><rect x="150" y="80" width="200" height="40" fill="#FFF"/></svg>';
const ICON = '<svg xmlns="http://www.w3.org/2000/svg" width="50" height="50"><circle cx="25" cy="25" r="25" fill="#0B5D4E"/></svg>';

// ---- The Google side: each script's web app. Like Google, it answers with a redirect to the reply.
const scripts = {};
const reports = []; // reports for requests sent straight to the front door, without a script
const replies = [];
const google = await serve(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  const [, name] = url.pathname.split('/');
  if (name === 'reply') return res.end(replies[url.searchParams.get('n')]);
  if (name === 'icon') return res.end(ICON);
  if (name !== 'direct' && !scripts[name]) return res.writeHead(404).end();
  const chunks = [];
  for await (const c of req) chunks.push(c);
  const body = Buffer.concat(chunks).toString('utf8');
  let text = '{"ok":true}';
  if (name === 'direct' && req.method === 'GET') text = JSON.stringify({ ok: true, name: 'Unit 2.docx', mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', base64: 'QUJD' });
  else if (name === 'direct') reports.push(JSON.parse(body));
  else text = req.method === 'POST' ? scripts[name].post(body) : scripts[name].get(Object.fromEntries(url.searchParams));
  res.writeHead(302, { Location: `/reply?n=${replies.push(text) - 1}` }).end();
});

// ---- Google Cloud: a folder for the bucket, one for the secrets, and the front door
const work = fs.mkdtempSync(path.join(os.tmpdir(), 'study-hubs-test-'));
const [bucket, secrets] = ['bucket', 'secrets'].map((name) => path.join(work, name));
for (const dir of [bucket, secrets]) fs.mkdirSync(dir);
fs.chmodSync(bucket, 0o777); // the container runs under another account
const stored = (start) => fs.readdirSync(bucket).map(decodeURIComponent).filter((f) => f.startsWith(start));
const read = (file) => fs.readFileSync(path.join(bucket, encodeURIComponent(file)), 'utf8');
const port = 18000 + (process.pid % 1000);
const door = `http://127.0.0.1:${port}`;
const settings = { PORT: port, PROJECT: 'p', REGION: 'r', JOB: 'j', BUCKET: 'pages' };
const image = opt('image');
const name = `front-door-${process.pid}`;
const server = image
  ? spawn('docker', ['run', '--rm', '--name', name, '--network', 'host', '-v', `${import.meta.dirname}:/fakes:ro`, '-v', `${bucket}:/bucket`,
    ...Object.entries({ ...settings, FAKE_BUCKET: '/bucket', NODE_OPTIONS: '--import=/fakes/fakes.mjs' }).flatMap(([k, v]) => ['-e', `${k}=${v}`]), image])
  : spawn(process.execPath, ['cloud/server.mjs'], { cwd: ROOT, env: { ...settings, PATH: process.env.PATH, FAKE_BUCKET: bucket, NODE_OPTIONS: `--import=${import.meta.dirname}/fakes.mjs` } });
let log = '';
for (const s of [server.stdout, server.stderr]) s.on('data', (d) => { log += d; });

// ---- The photo step on its own, in the container when there is one
const levelling = new Promise((done) => {
  const child = image
    ? spawn('docker', ['run', '--rm', '-v', `${import.meta.dirname}:/app/cloud/test:ro`, image, 'python3', 'cloud/test/level.py'])
    : spawn('python3', [path.join(import.meta.dirname, 'level.py')]);
  let text = '';
  for (const s of [child.stdout, child.stderr]) s.on('data', (d) => { text += d; });
  child.on('close', (code) => done({ ok: code === 0, text }));
});

// ---- The company tool, answered line by line like a person would
function company(args, answers = []) {
  const env = { ...process.env, PATH: `${import.meta.dirname}:${process.env.PATH}`, FAKE_BUCKET: bucket, FAKE_SECRETS: secrets, FAKE_DOOR: door, SETTLE_WAIT: '1' };
  const child = spawn(process.execPath, ['cloud/company.mjs', ...args], { cwd: ROOT, env });
  child.stdin.end(answers.map((answer) => `${answer}\n`).join(''));
  return new Promise((done) => {
    let text = '';
    for (const s of [child.stdout, child.stderr]) s.on('data', (d) => { text += d; });
    child.on('close', (code) => done({ ok: code === 0, text, key: text.match(/Builder key +(\S+)/)?.[1] }));
  });
}

const post = (key, body) => fetch(`${door}/repos/dillk26/nextlevel-hubs/dispatches`, { method: 'POST', headers: { Authorization: `Bearer ${key}` }, body: typeof body === 'string' ? body : JSON.stringify(body) });
const sent = [];
const direct = (key, type, slug, extra) => sent.push(slug) && post(key, { event_type: type, client_payload: { job: { sheetName: 'Form Responses 1', row: 2, token: slug, webAppUrl: `${google.address}/direct/exec`, slug, ...extra } } });
const open = async (address) => { const res = await fetch(address); return { status: res.status, headers: res.headers, text: await res.text() }; };
const dataOf = (html) => JSON.parse(html.match(/id="homework-data">(.*?)<\/script>/s)[1]);
const brandOf = (html) => dataOf(html).brand;
const questionsOf = (html) => { // they are scrambled with the assignment's ID
  const { questionsEncoded, assignment: { id } } = dataOf(html);
  return JSON.parse(Buffer.from(questionsEncoded, 'base64').map((byte, i) => byte ^ id.charCodeAt(i % id.length)).toString());
};
const namesNextLevel = (what) => /next ?level/i.test(typeof what === 'string' ? what : JSON.stringify(what));
let site; // stands in for a company's own web address on Vercel

try {
  let up = false;
  for (let i = 0; i < 100 && !up; i++) { up = await fetch(door).then((r) => r.ok, () => false); if (!up) await wait(100); }
  check('the front door starts', up, log);

  // ---- Adding two companies
  const logo = path.join(secrets, 'logo.svg');
  fs.writeFileSync(logo, LOGO);
  const [next, bright] = await Promise.all([
    company(['next-level'], ['not an email', 'approver@next.example', '']),
    company(['bright-path'], ['Bright Path <Tutoring>', '', 'Tutoring  that sticks', 'nonsense', 'brightpath.example/', 'green', '#FFD54F', '0b5d4e', '#2f6f8f', '#0C5E4F', '#F2A33A', '/no/such/logo.png', import.meta.filename, logo, `${google.address}/nothing`, `${google.address}/icon`, 'ann@bright.example, bo@bright.example', 'many', '2']),
  ]);
  check('Next Level: added, with a key and a sample page', next.ok && next.key && /ready \d+ seconds after/.test(next.text), next.text);
  check('Next Level: the sample page has the look of the live site', same(brandOf((await open(`${door}/next-level/hw/sample/`)).text), loadBrand()));

  check('Bright Path: added after a few wrong answers', bright.ok && bright.key && bright.key !== next.key, bright.text);
  const saved = JSON.parse(read('companies/bright-path/settings.json'));
  const { image: picture, ...bar } = saved.brand.logo;
  check('Bright Path: its logo is cut to size, and goes on the main color because its letters are light', same(bar, { width: 185, height: 40, on: 'main' }) && picture.startsWith('data:image/png') && bright.text.includes('Its letters are light, so it goes on a bar in the main color.'), [bar, bright.text]);
  check('Bright Path: its settings are saved as typed', saved.brand.icon.startsWith('data:image/png') && same(saved, {
    id: 'bright-path', address: '', approver: 'ann@bright.example, bo@bright.example', pagesPerMonth: 2, ownIcon: true,
    brand: {
      name: 'Bright Path <Tutoring>', shortName: 'Bright Path <Tutoring>', tagline: 'Tutoring that sticks', website: 'https://brightpath.example', logo: saved.brand.logo, icon: saved.brand.icon,
      colors: { primary: '#0B5D4E', secondary: '#2F6F8F', accent: '#F2A33A', accentSoft: '#FDEEDC', accentOnPrimary: '#F6BF75' },
    },
  }), saved);
  check('the keys are not in the bucket', !fs.readdirSync(bucket).some((f) => [next.key, bright.key].some((key) => f.includes(key) || read(decodeURIComponent(f)).includes(key))));

  // ---- What the front door accepts and refuses
  const hub = { event_type: 'build-study-hub', client_payload: { job: { slug: 'abc-123' } } };
  const waiting = () => stored('jobs/').filter((f) => f.endsWith('.json')).length;
  const pagesOf = (id) => stored(`companies/${id}/usage/`).length;
  check('wrong key is refused', (await post('nope', hub)).status === 401);
  check('missing key is refused', (await post('', hub)).status === 401);
  check('unknown request type is refused', (await post(next.key, { ...hub, event_type: 'constructor' })).status === 422);
  check('unsafe page name is refused', (await post(next.key, { ...hub, client_payload: { job: { slug: '../../etc' } } })).status === 422);
  check('broken request is refused', (await post(next.key, '{')).status === 400);
  check('refused requests start nothing, and sample pages don’t count', waiting() === 0 && pagesOf('next-level') === 0 && pagesOf('bright-path') === 0);
  const missing = await open(`${door}/next-level/hw/nobody-1234567/`);
  check('unknown page: friendly 404, never cached', missing.status === 404 && missing.headers.get('cache-control') === 'no-store' && /isn’t here/.test(missing.text));
  check('other methods are refused', (await fetch(`${door}/next-level/hw/abc/`, { method: 'DELETE' })).status === 405);
  check('settings need a key', (await open(`${door}/settings`)).status === 401);

  // ---- The same scripts for both companies; only their properties differ
  const files = { [PHOTO]: { name: 'IMG_0001.HEIC', type: 'image/heif', bytes: HEIC } };
  const photo = `https://drive.google.com/open?id=${PHOTO}`;
  const load = (file, who, key, sheet, more) => (scripts[who] = loadScript(fs.readFileSync(path.resolve(ROOT, file), 'utf8'), { ...sheet, files, properties: { BUILDER_URL: `${door}/`, BUILDER_KEY: key, WEB_APP_URL: `${google.address}/${who}/exec`, ...more } }));
  const satSheet = { tab: 'Requests', headers: ['Timestamp', 'Email Address', 'Tutor Name', 'Tutor Email', 'Student First Name', 'Student Email', 'Test Section', 'Homework Type', 'Topics', 'Difficulty', 'Number of Questions', 'Homework pages (photos or PDF)'] };
  const satRequest = { 'Email Address': 'tutor@example.com', 'Tutor Name': 'Alex', 'Tutor Email': 'tutor@example.com', 'Student First Name': 'sam', 'Student Email': 'sam@example.com', 'Test Section': 'SAT Math', 'Homework Type': 'Walk through uploaded homework (photos or PDF), New practice questions written by AI', Topics: '', Difficulty: 'Mixed', 'Number of Questions': '5', 'Homework pages (photos or PDF)': photo };
  const sat = load('apps-script/sat-act/Code.js', 'sat', next.key, satSheet);
  const brightSat = load('apps-script/sat-act/Code.js', 'brightSat', bright.key, satSheet);
  const setupOf = (script) => { script.call('checkSetup'); return script.notes.at(-1); };
  const about = 'Company: Bright Path <Tutoring>\nPages are approved by: ann@bright.example, bo@bright.example\nPages this month: 0 of 2';
  check('Bright Path SAT/ACT: "Check setup" shows the company, who approves and the pages', setupOf(brightSat).endsWith(about), brightSat.notes);
  const lost = load('apps-script/sat-act/Code.js', 'lost', 'not-a-key', satSheet);
  lost.submit(satRequest);
  check('a script with a wrong key: says so, and only its owner gets an email', lost.sheet.last().Status.startsWith('NOT STARTED: Wrong or missing builder key') && same(lost.mails.map((m) => m.to), ['owner@example.com']) && setupOf(lost).includes("The builder can't be used: Wrong or missing builder key"), [lost.sheet.last().Status, lost.mails, lost.notes]);
  const fresh = load('apps-script/sat-act/Code.js', 'fresh', bright.key, satSheet);
  fresh.call('setupSatActForm');
  check('Bright Path SAT/ACT: a new form has its name, and never names Next Level', fresh.forms.length === 1 && fresh.forms[0][0] === 'Bright Path <Tutoring> SAT/ACT Homework' && fresh.forms[0].includes('Tutor Email') && !namesNextLevel(fresh.forms), fresh.forms);
  check('Bright Path SAT/ACT: with two approvers, both may start builds', fresh.tab('Approved Tutors').rows.slice(1).join(' | ') === 'ann@bright.example | bo@bright.example', fresh.tab('Approved Tutors').rows);
  for (const [who, script] of [['Next Level', sat], ['Bright Path', brightSat]]) {
    script.submit(satRequest);
    check(`${who} SAT/ACT: the script starts the build`, script.sheet.last().Status === 'BUILDING...', script.sheet.last().Status);
  }

  // ---- Study guides and subject tutoring: the real script if given, and the builder on its own either way
  const guides = [];
  if (opt('hub-script')) {
    const sheet = { tab: 'Form Responses 1', headers: ['Timestamp', 'Tutor Name', 'Student First Name', 'Subject, Unit & Test Date', 'What should the Study Hub include?', 'Extra Notes / Prompt (Optional)', 'Upload Study Materials (Photos / PDFs)', 'Hub Status', 'Live Study Hub URL'] };
    guides.push(
      ['Next Level study guide', 'next-level', load(opt('hub-script'), 'guide', next.key, sheet), 'drafts', 'claude-opus-5-6 (medium)'],
      ['Bright Path study guide', 'bright-path', load(opt('hub-script'), 'brightGuide', bright.key, sheet), 'drafts', 'claude-opus-5-6 (medium)'],
      ['Next Level subject tutoring', 'next-level', load(opt('hub-script'), 'subject', next.key, sheet, { FORM: 'Subject' }), 'subjects', 'gemini-4-neon (HIGH)'],
    );
    check('Bright Path study guide: checkSetup shows the form, the company, who approves and the pages', setupOf(guides[1][2]) === `Setup looks complete.\n\nForm: study guides\n${about.replace('0 of 2', '1 of 2')}`, guides[1][2].notes);
    check('Next Level subject tutoring: checkSetup shows the form', setupOf(guides[2][2]).includes('\n\nForm: subject tutoring\nCompany: Next Level Education\n'), guides[2][2].notes);
    for (const [FORM, title] of [['', 'Bright Path <Tutoring> Study Guides'], ['subject', 'Bright Path <Tutoring> Subject Tutoring']]) {
      const { forms, call } = load(opt('hub-script'), 'freshGuide', bright.key, sheet, { FORM });
      call('setupTesterForm');
      check(`a new form is called "${title}", and never names Next Level`, forms.length === 1 && forms[0][0] === title && forms[0].includes('Tutor Name') && !namesNextLevel(forms), forms);
    }
    for (const [who, , guide] of guides) {
      guide.submit({ 'Tutor Name': 'Alex', 'Student First Name': 'Sam', 'Subject, Unit & Test Date': 'Biology Unit 2', 'What should the Study Hub include?': 'Practice tests', 'Upload Study Materials (Photos / PDFs)': photo });
      const { 'Hub Status': status, 'AI Model': model } = guide.sheet.last();
      check(`${who}: the script starts the build`, status === 'BUILDING...' && !model, [status, model]);
    }
  } else await direct(bright.key, 'build-study-hub', 'bright-guide', { studentName: 'Sam', subjectInfo: 'Cells' });
  const cells = { studentName: 'Sam', subjectInfo: 'Cells', provider: 'gemini' }; // the form's own AI counts, not this one
  await direct(next.key, 'build-study-hub', 'good-guide', cells);
  await direct(next.key, 'build-subject-hub', 'good-hub', cells);

  // ---- Bright Path has now asked for the 2 pages it may make this month
  const month = (n) => new Date(Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth() + n)).toLocaleString('en-US', { month: 'long', timeZone: 'UTC' });
  const mailsBefore = brightSat.mails.length;
  brightSat.submit({ ...satRequest, 'Student First Name': 'kim' });
  const refusal = `Bright Path <Tutoring> has used all 2 pages for ${month(0)}. New pages can be made again from ${month(1)} 1.`;
  check('one page too many: refused in plain words', brightSat.sheet.last().Status === `NOT STARTED: ${refusal}`, brightSat.sheet.last().Status);
  const notice = brightSat.mails.slice(mailsBefore);
  check('one page too many: the approvers and the script’s owner get an email', notice.length === 1 && notice[0].to === 'ann@bright.example, bo@bright.example,owner@example.com' && notice[0].body === refusal, notice);
  check('one page too many: not counted', pagesOf('bright-path') === 2, pagesOf('bright-path'));

  // ---- Things that go wrong, all at once
  for (const [slug, extra] of Object.entries({
    'long-guide': { extraNotes: 'LONG' }, 'typo-guide': { extraNotes: 'TYPO' }, 'lost-guide': { extraNotes: 'LOST' },
    'hopeless-guide': { extraNotes: 'HOPELESS' }, 'refused-guide': { extraNotes: 'REFUSE' }, 'word-guide': { fileIds: ['1'] }, 'nosave-guide': {},
    'poor-guide': { extraNotes: 'NOCREDIT' },
  })) await direct(next.key, 'build-study-hub', slug, extra);
  for (const [slug, extraNotes] of [['typo-hub', 'TYPO'], ['broken-hub', 'BREAK'], ['slow-hub', 'SLOW'], ['stuck-hub', 'STUCK']]) await direct(next.key, 'build-subject-hub', slug, { extraNotes });
  for (const [slug, aiNotes] of [['broken-homework', 'BREAK'], ['stuck-homework', 'STUCK'], ['silent-homework', 'SILENT']]) await direct(next.key, 'build-sat-act-hw', slug, { assignmentId: slug, submitToken: 's', modes: ['generate'], sections: [{ name: 'SAT Math', domains: [] }], count: 5, aiNotes });

  // ---- SAT/ACT pages and emails
  const row = (script, n) => Object.fromEntries(script.sheet.rows[0].map((h, i) => [h, script.sheet.rows[n][i] ?? '']));
  await until(() => [sat, brightSat].every((script) => row(script, 1).Status !== 'BUILDING...'));
  const pages = {};
  for (const [who, id, script, approver] of [['Next Level', 'next-level', sat, 'approver@next.example'], ['Bright Path', 'bright-path', brightSat, 'ann@bright.example, bo@bright.example']]) {
    const r = row(script, 1);
    check(`${who} SAT/ACT: ready, with the wrong answer keys flagged`, r.Status === 'READY: check flagged answers' && r.Questions === 8 && r.Checker === '6/8 agree (3 flagged)', [r.Status, r.Questions, r.Checker]);
    const reviews = script.mails.filter((m) => m.htmlBody?.includes(r['Page URL']));
    check(`${who} SAT/ACT: a drawing that differs from the uploaded page is in the review email, once`, reviews.length === 1 && reviews[0].htmlBody.split('Drawing: The line ends at 3, but at 4 on the original page. (Also on question 2, 3.)').length === 2, reviews.map((m) => m.htmlBody));
    check(`${who} SAT/ACT: one review email, to its approver`, reviews.length === 1 && reviews[0].to === approver, script.mails.map((m) => [m.to, m.subject]));
    check(`${who} SAT/ACT: the page link is the company’s own`, r['Page URL'] === `${door}/${id}/hw/${r['Page Slug']}/`, r['Page URL']);
    pages[id] = await open(r['Page URL']);
    script.call('approveAndSend', 'Requests', 2, r['Approval Token'], 'sam@example.com', 'tutor@example.com', 'Good luck');
    script.post(JSON.stringify({ action: 'submitHomework', assignmentId: r['Assignment ID'], token: r['Submit Token'], attempt: 1, totalTimeSec: 60, questions: [{ n: 1, response: 'A', correctAnswer: 'B', correct: false }] }));
    check(`${who} SAT/ACT: the student and then the tutor get their emails`, same(script.mails.slice(-2).map((m) => m.to), ['sam@example.com', 'tutor@example.com']), script.mails.map((m) => [m.to, m.subject]));
  }
  const levelled = await levelling;
  check('a photo taken at an angle is levelled, in a PDF too; a straight one and a blank one are left alone', levelled.ok, levelled.text);
  const page = pages['next-level'];
  check('the page opens, hidden from search engines and compressed', page.status === 200 && page.headers.get('content-type') === 'text/html; charset=utf-8' && page.headers.get('x-robots-tag') === 'noindex, nofollow' && page.headers.get('content-encoding') === 'gzip', page.status);
  check('the page also opens without the last slash', (await open(row(sat, 1)['Page URL'].slice(0, -1))).status === 200);
  check('Next Level: the page has the look of the live site', same(brandOf(page.text), loadBrand()));
  const figures = questionsOf(page.text).slice(0, 4).map((q) => (q.figure.svgs || [q.figure.svg]).map((svg) => svg.replace(/<[^>]*>/g, '')).join(' and '));
  check('every question on a shared passage shows the graph and the table it mentions', same(figures, ['Figure 1 and Table 1', 'Figure 1 and Table 1', 'Figure 1 and Table 1', '']), figures);
  check('Bright Path: the page has its own name, logo and colors', same(brandOf(pages['bright-path'].text), saved.brand));
  check('Bright Path: its page and emails never name Next Level', !namesNextLevel(pages['bright-path'].text) && !namesNextLevel(brightSat.mails) && brightSat.mails.at(-2).name === 'Bright Path <Tutoring>' && brightSat.mails.at(-2).htmlBody.includes('Bright Path &lt;Tutoring&gt;'), brightSat.mails.at(-2));

  const showsCost = (script) => /\$\d/.test(JSON.stringify(script.mails));
  check('the AI cost is in Next Level’s emails, but not in a client’s; its Sheet has it', showsCost(sat) && !showsCost(brightSat) && Number(row(brightSat, 1)['Cost ($)']) > 0, row(brightSat, 1)['Cost ($)']);

  // ---- Study guide and subject tutoring pages and emails
  for (const [who, id, guide, folder, model] of guides) {
    await until(() => guide.sheet.last()['Hub Status'] !== 'BUILDING...');
    const g = guide.sheet.last();
    check(`${who}: ready, one review email`, g['Hub Status'] === 'READY FOR REVIEW' && guide.mails.length === 1, [g['Hub Status'], guide.mails.map((m) => m.subject)]);
    check(`${who}: written by the form's own AI`, g['AI Model'] === model, g['AI Model']);
    const text = (await open(g['Live Study Hub URL'])).text;
    check(`${who}: the page opens at its link, with the company’s name`, g['Live Study Hub URL'].startsWith(`${door}/${id}/${folder}/`) && text.includes(id === 'next-level' ? 'Built by Next Level Education • nextleveleducate.com' : 'Built by Bright Path <Tutoring> • brightpath.example'), text);
    check(`${who}: ${id === 'next-level' ? 'no logo bar, as on the live site' : 'the company’s logo is above the page'}`, text.includes('data:image/png') === (id !== 'next-level') && (id === 'next-level' || (text.includes(picture) && text.includes('background:#0B5D4E;border-bottom:3px solid #F2A33A'))), text.slice(0, 600));
    check(`${who}: the link has a first name and a random code, nothing else`, /\/sam-[0-9a-f]{10}\/$/.test(g['Live Study Hub URL']), g['Live Study Hub URL']);
    guide.call('approveAndSendRow', 'Form Responses 1', 2, g['Approval Token'], 'family@example.com', '');
    const card = guide.get({ sheet: 'Form Responses 1', row: '2', token: g['Approval Token'] });
    if (id === 'bright-path') check(`${who}: the AI cost is only in the Sheet`, !showsCost(guide) && !/\$\d/.test(card) && /^\$\d/.test(g['Est. Cost ($)']), g['Est. Cost ($)']);
    if (id === 'bright-path') check(`${who}: its emails never name Next Level`, same(guide.mails.map((m) => m.name), ['Bright Path <Tutoring> Study Hubs', 'Bright Path <Tutoring>']) && !namesNextLevel(guide.mails) && !namesNextLevel(card), guide.mails);
  }

  check('the iPhone photos were converted, for both AIs', log.split('upload 1: IMG_0001.HEIC').length === 3 + guides.length && !/could not prepare/.test(log));

  // ---- What the job reported
  await until(() => reports.length >= sent.length);
  await wait(2000); // long enough for a second report to show up, if there were one
  const reportOf = (token) => reports.filter((r) => r.token === token);
  const only = (token) => (reportOf(token).length === 1 ? reportOf(token)[0] : {});
  const made = async (token, folder, model, cost) => {
    const { ok, liveUrl, modelUsed, costUsd } = only(token);
    return ok === true && liveUrl === `${door}/next-level/${folder}/${token}/` && modelUsed === model && costUsd.toFixed(2) === cost.toFixed(2) && /<h1>Cells.*const cards = \[\{ q: 'cell' \}\];.*<\/html>$/s.test((await open(liveUrl)).text);
  };
  const [claude, gemini] = ['claude-opus-5-6 (medium)', 'gemini-4-neon (HIGH)'];
  // A study guide takes five answers of $0.44: the plan, the screens, new questions, and drawings for the plan and for
  // these questions. Where there is a browser, Claude then sees both sets of drawings and the screens, and changes the title.
  const looks = log.includes('Opened the page');
  const [full, title] = [(looks ? 8 : 5) * 0.44, looks ? 'Cells up close' : 'Cells'];
  const guideText = (await open(only('good-guide').liveUrl)).text;
  check(`study guide: ${looks ? 'Claude saw its page, and what it changed is on it' : 'no browser here, so the page stays as Claude wrote it'}`, guideText.includes(`<h1>${title}</h1>`), guideText);
  check('study guide: written by Claude, whatever the request says, and reported once', await made('good-guide', 'drafts', claude, full), reportOf('good-guide'));
  check('study guide: the questions from the files, the new ones, the words and the drawings are in it', ['Which part makes energy?', 'What does the membrane do?', 'Which part is the city hall?', 'the smallest living thing', "hub.scene('1.2'", "hub.picture('q1'", "hub.picture('e1'"].every((part) => guideText.includes(part)), guideText);
  check('subject tutoring: written by Gemini and reported once', await made('good-hub', 'subjects', gemini, 0.063), reportOf('good-hub'));
  check('study guide with a step longer than one answer, and finished by a stand-in: joined without a gap, and every model’s work is in the cost', await made('long-guide', 'drafts', claude, full + 0.69), reportOf('long-guide'));
  check('connection to Claude lost halfway: asked once more', await made('lost-guide', 'drafts', claude, full), reportOf('lost-guide'));
  for (const [token, folder, model, cost] of [['typo-guide', 'drafts', claude, full + 0.44], ['typo-hub', 'subjects', gemini, 2 * 0.063]]) {
    const { costUsd, liveUrl } = only(token);
    const { text } = await open(liveUrl);
    check(`${token}: the mistake in its code is corrected, and nothing else is changed`, costUsd?.toFixed(2) === cost.toFixed(2) && only(token).modelUsed === model && liveUrl.includes(`/${folder}/`) && text.includes(`<h1>${folder === 'drafts' ? title : 'Cells'}</h1>`) && text.includes("<script>let cards = [{ q: 'cell' }] /* TYPO */;</script>"), reportOf(token));
  }
  check('study guide with a mistake that can’t be corrected: not used, and reported once with the place', /mistake that would stop it from working.*const cards/.test(only('hopeless-guide').error), reportOf('hopeless-guide'));
  // Only the plan and the plan's drawings were made before that. The other guide with kept steps is the hopeless one.
  const guidesWithSteps = () => new Set(stored('jobs/steps/next-level/').map((f) => f.split('/')[3])).size;
  check('Claude’s account is empty halfway: said in plain words, and the finished steps are kept', /no credit left.*goes on from there/.test(only('poor-guide').error) && guidesWithSteps() === 2, [reportOf('poor-guide'), stored('jobs/steps/')]);
  await direct(next.key, 'build-study-hub', 'paid-guide', { extraNotes: 'NOCREDIT' });
  await until(() => reportOf('paid-guide').length);
  check('the same form again: it goes on from there, and after that the kept steps are deleted', await made('paid-guide', 'drafts', claude, (looks ? 5 : 3) * 0.44) && guidesWithSteps() === 1, [reportOf('paid-guide'), stored('jobs/steps/')]);
  check('study guide stopped by Claude’s safety filter: reported once, in plain words', /safety filter stopped this page/.test(only('refused-guide').error), reportOf('refused-guide'));
  check('a Word file: refused before any AI is used, with what to do', only('word-guide').error === 'The AI can\'t read "Unit 2.docx". Save it as a PDF or a photo, then send the form again.', reportOf('word-guide'));
  check('no page came back: reported once as failed', /didn't write a page. It answered: "this is not a finished page/.test(only('broken-hub').error), reportOf('broken-hub'));
  check('failed homework: reported once as failed', only('broken-homework').ok === false && /invalid JSON/.test(only('broken-homework').error), reportOf('broken-homework'));
  check('Gemini gets stuck once: asked once more, and both kinds of page are built', only('stuck-hub').ok === true && only('stuck-homework').ok === true, [reportOf('stuck-hub'), reportOf('stuck-homework')]);
  check('Gemini never answers: asked twice, then reported once as failed', only('silent-homework').ok === false && /Gemini didn't answer, twice/.test(only('silent-homework').error) && log.split('asking once more').length === 5, reportOf('silent-homework'));
  check('build that never ends: stopped and reported once', /took longer than/.test(only('slow-hub').error), reportOf('slow-hub'));
  check('page that can’t be saved: reported once as failed', /Could not save companies\/next-level\/drafts\/nosave-guide/.test(only('nosave-guide').error), reportOf('nosave-guide'));
  check('failed pages are not shown', (await open(`${door}/next-level/subjects/broken-hub/`)).status === 404);
  check('finished requests are deleted, the 9 failed ones kept', waiting() === 9, waiting());
  check('failed pages don’t count', pagesOf('next-level') === (guides.length ? 12 : 10) && pagesOf('bright-path') === 2, [pagesOf('next-level'), pagesOf('bright-path')]);

  // ---- The list of companies
  const list = await company([]);
  const cost = stored('companies/bright-path/usage/').map((f) => JSON.parse(read(f))).reduce((sum, page) => sum + page.costUsd, 0);
  const line = (id) => list.text.split('\n').find((l) => l.startsWith(`${id} `)) || '';
  check('the list shows each company’s pages and AI cost', cost > 0 && line('bright-path').includes('2 of 2') && line('bright-path').includes(`$${cost.toFixed(2)}`) && line('next-level').includes('(no limit)'), list.text);

  // ---- Changing a company: Enter keeps what was there
  const off = await company(['bright-path'], ['', '', '', '', '', '', '', '', '', '', '0']);
  check('changing one setting keeps the others and the key', off.ok && off.key === bright.key && same(JSON.parse(read('companies/bright-path/settings.json')), { ...saved, pagesPerMonth: 0 }), off.text);
  brightSat.submit(satRequest);
  check('0 pages switches new pages off', brightSat.sheet.last().Status === 'NOT STARTED: New pages are switched off for Bright Path <Tutoring>.', brightSat.sheet.last().Status);
  const more = await company(['bright-path'], ['', '', '', '', '', '', '', '', '-', '', '-']);
  const now = JSON.parse(read('companies/bright-path/settings.json'));
  check('a dash removes the limit', more.ok && now.pagesPerMonth === null, more.text);
  check('without an icon of its own, the company gets one made from its logo', !now.ownIcon && now.brand.icon.startsWith('data:image/png') && now.brand.icon !== saved.brand.icon && same(now.brand.logo, saved.brand.logo), now);
  await company(['bright-path'], ['', '', '', '', '', '', '', '-', '', '', '']);
  const bare = JSON.parse(read('companies/bright-path/settings.json')).brand;
  check('without a logo too, it gets the first letter of its name', !bare.logo && Buffer.from(bare.icon.split('base64,')[1], 'base64').toString().includes('>B</text>'), bare);
  const renewed = await company(['bright-path', '--new-key']);
  check('a new key works and the old one stops', renewed.ok && renewed.key !== bright.key && (await post(bright.key, hub)).status === 401 && (await open(`${door}/bright-path/hw/sample/`)).status === 200, renewed.text);

  // ---- The company's own web address
  site = await serve(async (req, res) => {
    const shown = await open(`${door}/bright-path${req.url}`);
    res.writeHead(shown.status).end(shown.text);
  });
  const wrong = await company(['bright-path', '--address', google.address]);
  check('an address that doesn’t show the company’s pages is refused', !wrong.ok && JSON.parse(read('companies/bright-path/settings.json')).address === '', wrong.text);
  const moved = await company(['bright-path', '--address', `${site.address}/`]);
  await direct(renewed.key, 'build-study-hub', 'moved-hub', { studentName: 'Sam', subjectInfo: 'Cells' });
  await until(() => reportOf('moved-hub').length);
  check('new pages open at the company’s own address', moved.ok && only('moved-hub').liveUrl === `${site.address}/drafts/moved-hub/` && /<h1>Cells/.test((await open(only('moved-hub').liveUrl)).text), [moved.text, reportOf('moved-hub')]);

  const { rewrites } = JSON.parse(fs.readFileSync(path.join(ROOT, 'cloud/site/vercel.json'), 'utf8'));
  check('its Vercel site passes on every kind of page', [...LANES.values()].every(({ folder }) => rewrites.some((r) => r.source === `/${folder}/(.*)` && r.destination === `PAGES_ADDRESS/${folder}/$1`)), rewrites);

  // ---- Getting a photo ready takes seconds, and the first download after such a pause can fail
  const steps = [];
  const sheet = await serve((req, res) => res.end(JSON.stringify({ ok: true, name: 'photo.heic', mimeType: 'image/heic', base64: HEIC.toString('base64') })));
  await fetchUploads({ webAppUrl: sheet.address, fileIds: ['1', '2'] }, { log: (line) => steps.push(line) });
  sheet.close();
  check('every upload is fetched before the first photo is prepared', steps.length === 4 && steps.slice(0, 2).every((line) => line.endsWith(' KB)')), steps);

  // ---- Nothing private on the web
  const isPage = (file) => file.endsWith('/index.html');
  const secret = stored('').filter((file) => !isPage(file));
  const tries = secret.flatMap((file) => [file, file.replace('companies/', '')]);
  const statuses = await Promise.all(tries.map(async (file) => (await open(`${door}/${file}`)).status));
  check(`settings, page counts, keys and requests can’t be opened from the web (${secret.length} files)`, secret.length > 8 && statuses.every((status) => status === 404), statuses);
  const privateWords = ['approver@next.example', 'ann@bright.example', 'pagesPerMonth', next.key, bright.key, renewed.key];
  check('no page has an approver’s email, a limit or a key in it', stored('').filter(isPage).every((file) => privateWords.every((word) => !read(file).includes(word))));
  check('no private codes in the logs', ![row(sat, 1)['Approval Token'], row(sat, 1)['Submit Token'], next.key, bright.key, renewed.key].some((code) => log.includes(code)));
} catch (err) {
  check('the test ran to its end', false, err.stack);
} finally {
  if (image) spawn('docker', ['stop', '-t', '1', name], { stdio: 'ignore' });
  else server.kill();
  google.close();
  site?.close();
}
if (failures) console.log(`\n--- log ---\n${log}`);
console.log(`\n${failures ? `${failures} check(s) failed` : 'All checks passed'}. The pages are in ${bucket}`);
process.exitCode = failures ? 1 : 0;
