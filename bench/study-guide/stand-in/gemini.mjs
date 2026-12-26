// The real builder makes pages with a stand-in for Gemini (fake-gemini.mjs): long pages in several answers, broken code, a
// busy Gemini, lost answers, and the spending limit. Costs nothing.
//   node gemini.mjs [part of a name]
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { request } from '../packet.mjs';
import { MARS, SPACE, fixed, marsEdit } from './facts.mjs';

const here = import.meta.dirname;
const UPLOADS = ['review.pdf', 'notes-1.jpg', 'quiz-1.jpg'];
const words = Array.from({ length: 400 }, (_, i) => `  { word: 'H₂O ${i}', icon: '🧪', meaning: 'Sam’s ${i}th drop: 10⁻${i % 9} L' },`).join('\n');
const PAGE = `<!DOCTYPE html>\n<html lang="en"><head><meta charset="utf-8"><title>Sam</title></head>\n<body><nav><button data-view="home" onclick="show('Your chemistry final is close')">Home</button><button data-view="words" onclick="show('Sixty words that you have to know')">Words</button></nav>\n<main id="main">Your chemistry final is close</main><button onclick="go()">Count the words</button>\n<script>\nconst words = [\n${words}\n];\nfunction go() { return words.length; }\nfunction show(text) { document.getElementById('main').textContent = text; }\n</script>\n</body></html>`;
const DEAD = PAGE.replace('function go()', 'function start()'); // it runs, but one of its buttons does nothing
const BROKEN = PAGE.replace('\n];\nfunction', '\n;\nfunction');
const full = { output: 65536, thinking: 6000, finish: 'MAX_TOKENS' };
const usd = (input, output) => (input * 3 + output * 15) / 1e6;

async function build(plays, { most, job = {}, files = [] } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gemini-'));
  const [play, seen] = [path.join(dir, 'play.json'), path.join(dir, 'seen.json')];
  fs.writeFileSync(play, JSON.stringify(plays));
  let error;
  const sheet = http.createServer(async (req, res) => {
    const name = new URL(req.url, 'http://x').searchParams.get('fileId');
    if (name) return res.end(JSON.stringify({ ok: true, name, mimeType: name.endsWith('.pdf') ? 'application/pdf' : 'image/jpeg', base64: fs.readFileSync(path.join(here, '../packet', name)).toString('base64') }));
    const chunks = [];
    for await (const c of req) chunks.push(c);
    error = JSON.parse(Buffer.concat(chunks)).error;
    return res.end('{"ok":true}');
  });
  await new Promise((r) => { sheet.listen(0, '127.0.0.1', r); });
  const payload = { ...request, provider: 'gemini', guide: true, slug: 'guide', outputPrefix: '', fileIds: files, webAppUrl: `http://127.0.0.1:${sheet.address().port}/`, sheetName: 'Test', row: 2, token: 'test', ...job };
  const env = { PATH: process.env.PATH, HOME: os.homedir(), NODE_OPTIONS: `--import=${path.join(here, 'fake-gemini.mjs')}`, PLAY: play, SEEN: seen, GEMINI_API_KEY: 'AIza-test', GEMINI_WAITS: '0.1,0.1,0.1,0.1', KEEP_DIR: dir, CLIENT_PAYLOAD: JSON.stringify(payload), ...(most && { GEMINI_MOST_USD: String(most) }) };
  const child = spawn(process.execPath, [path.join(here, '../../../scripts/build_hub.js')], { cwd: dir, env });
  let log = '';
  for (const stream of [child.stdout, child.stderr]) stream.on('data', (c) => { log += c; });
  await new Promise((r) => { child.on('close', r); });
  sheet.close();
  const read = (name) => { try { return fs.readFileSync(path.join(dir, name), 'utf8'); } catch { return ''; } };
  const asked = JSON.parse(read('seen.json') || '[]');
  // Whatever happens: at no moment could it have cost more than the limit.
  let sure = 0;
  for (const { input, output, generationConfig } of asked) {
    assert(sure + usd(input, generationConfig.maxOutputTokens) <= (most || 5) + 1e-9, 'this request could have gone over the limit');
    sure += output ? usd(input, output) : 0;
  }
  return { dir, log, error, asked, html: read('guide/index.html'), meta: JSON.parse(read('.build_result.json') || 'null'), kept: (n) => read(`answer-${n}.txt`) };
}

const tests = {
  async 'one answer: the page comes out as it was written'() {
    const { html, asked, meta } = await build([{ text: PAGE, output: 40000 }], { files: UPLOADS });
    assert.equal(html, PAGE);
    const { parts } = asked[0].contents[0];
    const text = parts.map((p) => p.text || (p.inline_data ? '[picture]' : `[${p.file_data.file_uri}]`));
    assert.equal(text.filter((t) => t === '[picture]').length, 8);
    assert.deepEqual(text.slice(16, 22), ['File 1: review.pdf', '[files/review.pdf]', 'File 2: notes-1.jpg', '[files/notes-1.jpg]', 'File 3: quiz-1.jpg', '[files/quiz-1.jpg]']);
    assert.equal(parts.length, 23);
    assert.match(text[22], /^Build a study app for Sam: Chemistry Fall Final[\s\S]*Sam got 3 out of 5 on the bonding quiz[\s\S]*"NEXT LEVEL EDUCATION"[\s\S]*Built by Next Level Education • nextleveleducate.com/);
    assert(!/\{\{|undefined/.test(text[22]));
    assert.deepEqual(asked[0].generationConfig, { maxOutputTokens: 65536, thinkingConfig: { thinkingLevel: 'HIGH' } });
    assert.equal(meta.costUsd.toFixed(4), usd(asked[0].input, 40000).toFixed(4));
  },
  async 'three answers: joined without a gap, and each time Gemini sees all it has written'() {
    const [a, b] = [Math.round(PAGE.length * 0.35), Math.round(PAGE.length * 0.8)];
    const parts = [PAGE.slice(0, a), PAGE.slice(a - 57, b), `\`\`\`html\n${PAGE.slice(b)}\n\`\`\``];
    const { html, asked, kept } = await build([{ text: parts[0], ...full }, { text: parts[1], ...full }, { text: parts[2], output: 20000 }]);
    assert.equal(html, PAGE);
    assert.deepEqual(asked.map(({ contents }) => contents.map(({ role }) => role).join(' ')), ['user', 'user model user', 'user model user model user']);
    assert.equal(asked[2].contents[1].parts[0].text, parts[0]);
    assert.equal(asked[2].contents[3].parts[0].text, parts[1]);
    assert.deepEqual(asked.map(({ generationConfig }) => generationConfig.thinkingConfig.thinkingLevel), ['HIGH', 'MEDIUM', 'MEDIUM']);
    assert(!/last answer/.test(asked[1].contents[2].parts[0].text));
    assert.match(asked[2].contents[4].parts[0].text, /This is your last answer\. There is room for about 170,000 characters/);
    assert.equal(kept(2), parts[1]);
  },
  async 'it starts over instead of going on: the new page counts'() {
    const { html } = await build([{ text: PAGE.slice(0, 3000), ...full }, { text: `\`\`\`html\n${PAGE}`, output: 30000 }]);
    assert.equal(html, PAGE);
  },
  async 'it stops early without a reason: asked for the rest'() {
    const { html, asked } = await build([{ text: PAGE.slice(0, 9000), finish: '' }, { text: PAGE.slice(9000) }]);
    assert.equal(html, PAGE);
    assert.equal(asked.length, 2);
  },
  async 'never finished: not used, but every answer is kept'() {
    const { html, error, asked, kept } = await build([{ text: PAGE.slice(0, 5000), ...full }, { text: 'let a = 1;\n', ...full }, { text: 'let b = 2;\n', ...full }]);
    assert.equal(html, '');
    assert.equal(asked.length, 3);
    assert.match(error, /cut off before its end/);
    assert.equal(kept(3), 'let b = 2;\n');
  },
  async 'a missing bracket: Gemini corrects it itself'() {
    const edits = JSON.stringify({ edits: [{ find: '\n;\nfunction go', replace: '\n];\nfunction go' }] });
    const { html, asked, meta } = await build([{ text: BROKEN, output: 30000 }, { text: edits, output: 3000 }]);
    assert.equal(html, PAGE);
    assert.equal(asked[1].generationConfig.responseMimeType, 'application/json');
    assert.deepEqual(asked[1].generationConfig.responseJsonSchema.required, ['edits']);
    assert.match(asked[1].contents[0].parts[0].text, /can't run this script[\s\S]*const words = \[/);
    assert.equal(meta.costUsd.toFixed(4), (usd(asked[0].input, 30000) + usd(asked[1].input, 3000)).toFixed(4));
  },
  async 'a mistake that it can\'t correct: two tries, then the page is not used'() {
    const { html, asked, error } = await build([{ text: BROKEN }, { text: '{"edits":[]}' }]);
    assert.equal(html, '');
    assert.equal(asked.length, 3);
    assert.match(error, /mistake that would stop it from working/);
  },
  async 'a button that does nothing: the browser finds it, and Gemini corrects it'() {
    const edits = JSON.stringify({ edits: [{ find: 'function start()', replace: 'function go()' }] });
    const { html, asked, meta } = await build([{ text: DEAD, output: 30000 }, { text: edits, output: 3000 }]);
    assert.equal(html, PAGE);
    assert.equal(asked.length, 2);
    assert.match(asked[1].contents[0].parts[0].text, /"Count the words" gives the mistake "Uncaught ReferenceError: go is not defined"[\s\S]*THE FILE:\n<!DOCTYPE html>/);
    assert.equal(meta.costUsd.toFixed(4), (usd(asked[0].input, 30000) + usd(asked[1].input, 3000)).toFixed(4));
  },
  async 'the gray text in an answer box: never an example, because that can be the answer'() {
    const box = (gray) => `<input ${gray}><script>const free = { placeholder: "${gray.includes('Search') ? 'Search 60 words' : 'e.g. 3.00 mol'}" };</script></body>`;
    const { html } = await build([{ text: PAGE.replace('</body>', box('placeholder="e.g. 4.50 L"')) }]);
    assert.equal(html, PAGE.replace('</body>', '<input placeholder="Your answer"><script>const free = { placeholder: "Your answer" };</script></body>'));
    const other = PAGE.replace('</body>', box('placeholder="Search a word" class="placeholder:text-slate-400"'));
    assert.equal((await build([{ text: other }])).html, other);
  },
  async 'our own script for the answers: it goes in before the page\'s first script, and each question is tried'() {
    const own = fs.readFileSync(path.join(here, '../../../scripts/guide/answers.js'), 'utf8');
    const asks = (number) => PAGE.replace('<script', `<script>const list = [{ id: 'w1', ask: 'How big is it?', number: '${number}', digits: 3 }]; hub.prepare(list);</script>\n<script`);
    const wanted = asks('4.27 L').replace('<script', () => `<script>\n${own}</script>\n<script`);
    const { html, asked } = await build([{ text: asks('4.27 L') }]);
    assert.equal(html, wanted);
    assert.equal(asked.length, 1);
    const again = await build([{ text: asks('4.3 L') }, { text: JSON.stringify({ edits: [{ find: "number: '4.3 L'", replace: "number: '4.27 L'" }] }) }]);
    assert.equal(again.html, wanted);
    assert.match(again.asked[1].contents[0].parts[0].text, /"How big is it\?" doesn't accept its own answer "4\.3 L"/);
  },
  async 'a wrong fact in a drawing: found, corrected, and noted for the review email'() {
    const { html, asked, meta } = await build([{ text: SPACE, output: 30000 }, { text: JSON.stringify({ mistakes: [MARS] }), output: 4000 }, { text: JSON.stringify({ rightAfterAll: [], edits: [marsEdit] }), output: 2000 }]);
    assert.equal(html, fixed);
    assert.equal(asked.length, 3);
    assert.match(asked[1].contents[0].parts[0].text, /ready for a test: Chemistry Fall Final[\s\S]*10 kg on: Mars/);
    assert.deepEqual(asked.slice(1).map(({ generationConfig: { thinkingConfig, responseJsonSchema } }) => [thinkingConfig.thinkingLevel, responseJsonSchema.required]), [['MEDIUM', ['mistakes']], ['MEDIUM', ['rightAfterAll', 'edits']]]);
    assert.deepEqual(asked.map(({ generationConfig }) => generationConfig.maxOutputTokens), [65536, 20000, 20000]);
    assert.equal(meta.note, 'Drawing check: 1 mistake found and corrected, in "Falling Everywhere".');
    assert.equal(meta.costUsd.toFixed(4), (usd(asked[0].input, 30000) + usd(asked[1].input, 4000) + usd(asked[2].input, 2000)).toFixed(4));
  },
  async 'no money left for the drawing check: the page is used, and the review email says so'() {
    const { html, asked, meta } = await build([{ text: SPACE, output: 64000 }], { most: 1.1 });
    assert.equal(html, SPACE);
    assert.equal(asked.length, 1);
    assert.match(meta.note, /it didn't work this time, so please look at the drawings yourself/);
  },
  async 'a correction that makes it worse: the page stays as it was'() {
    const edits = JSON.stringify({ edits: [{ find: 'function show(text) {', replace: 'function show(text) { nothing();' }] });
    const { html, asked } = await build([{ text: DEAD }, { text: edits }]);
    assert.equal(html, DEAD);
    assert.equal(asked.length, 2);
  },
  async 'no money left for the correction: the page stays as it was'() {
    const { html, asked } = await build([{ text: DEAD, ...full, finish: 'STOP' }], { most: 1.1 });
    assert.equal(html, DEAD);
    assert.equal(asked.length, 1);
  },
  async 'too busy: it waits, and that costs nothing'() {
    const { html, asked, meta, log } = await build([{ status: 503 }, { status: 429 }, { text: PAGE, output: 30000 }]);
    assert.equal(html, PAGE);
    assert.equal(meta.costUsd.toFixed(4), usd(asked[2].input, 30000).toFixed(4));
    assert.match(log, /too busy \(HTTP 503\); asking again in 0\.1s[\s\S]*HTTP 429/);
  },
  async 'a request it can\'t read: said at once'() {
    const { error, asked, log } = await build([{ status: 400 }]);
    assert.equal(asked.length, 1);
    assert.match(error, /HTTP 400/, log);
  },
  async 'an answer gets lost: asked once more, and counted at its highest price'() {
    const { html, asked, log } = await build([{ text: PAGE, lost: true }, { text: PAGE, output: 30000 }]);
    assert.equal(html, PAGE);
    const sofar = Number(log.match(/\$([\d.]+) so far/)[1]);
    assert.equal(sofar, Number((usd(asked[0].input, 65536) + usd(asked[1].input, 30000)).toFixed(2)));
  },
  async 'two answers get lost: it stops'() {
    const { html, asked, error } = await build([{ text: PAGE, lost: true }]);
    assert.equal(html, '');
    assert.equal(asked.length, 2);
    assert.match(error, /didn't answer, twice/);
  },
  async 'an empty answer: asked once more'() {
    const { html, asked } = await build([{ text: '' }, { text: PAGE }]);
    assert.equal(html, PAGE);
    assert.equal(asked.length, 2);
  },
  async 'the limit is close: the next answer is shorter, and Gemini knows it'() {
    const { html, asked } = await build([{ text: PAGE.slice(0, 9000), ...full }, { text: PAGE.slice(9000), output: 9000 }], { most: 1.5 });
    assert.equal(html, PAGE);
    assert(asked[1].generationConfig.maxOutputTokens < 40000);
    assert.match(asked[1].contents[2].parts[0].text, /This is your last answer/);
  },
  async 'the limit is reached: nothing more is asked'() {
    const { html, asked, error } = await build([{ text: PAGE.slice(0, 9000), ...full }], { most: 1.1 });
    assert.equal(html, '');
    assert.equal(asked.length, 1);
    assert.match(error, /has cost \$1\.\d\d so far, so nothing more was asked/);
  },
  async 'the subject form: Gemini gets the same instructions as before, and no style examples'() {
    const { html, asked } = await build([{ text: PAGE }], { files: UPLOADS, job: { guide: undefined } });
    assert.equal(html, PAGE);
    const { parts } = asked[0].contents[0];
    assert.deepEqual(parts.map((p) => (p.text ? 'text' : p.file_data.file_uri)), ['text', 'files/review.pdf', 'files/notes-1.jpg', 'files/quiz-1.jpg']);
    assert.match(parts[0].text, /^Sam has a Chemistry Fall Final[\s\S]*~35,000 to 65,000 characters max/);
  },
};

const wanted = Object.entries(tests).filter(([name]) => name.includes(process.argv[2] || ''));
let failed = 0;
await Promise.all(Array.from({ length: 4 }, async () => {
  while (wanted.length) {
    const [name, test] = wanted.shift();
    await test().then(() => console.log(`ok      ${name}`), (err) => { failed++; console.log(`FAILED  ${name}\n${String(err.stack).slice(0, 1500)}`); });
  }
}));
console.log(failed ? `${failed} failed` : 'all ok');
process.exitCode = failed ? 1 : 0;
