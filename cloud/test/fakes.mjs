// Loaded into the front door and the build job during a test (NODE_OPTIONS=--import). It answers for Google Cloud,
// Gemini and Claude, so a test runs the real code from start to finish without calling AI or spending anything.
//   storage    files in FAKE_BUCKET; the first save of every page fails once, to prove that saving is tried again
//   job start  runs cloud/run-job.mjs in its own copy of the app (each real job gets its own container), with only
//              the settings cloud/setup.sh gives the real job
//   Gemini     writes simple sums (the second one of each set has a wrong answer key) or a small study page with the
//              footer it was asked for; the uploaded sums share a passage with a graph and a table, and each is drawn for
//              only one of them. It corrects the code of its own pages. A study guide's page says so if it was asked for
//              with the instructions and the style examples for study guides
//   Claude     works the sums out, so it disagrees with the wrong answer keys; compared with the uploaded page, it finds
//              the graph drawn wrong. It refuses a request that hands it the writer's drawings along with the page
// A request can ask for a problem with a word in its notes or page name: BREAK (no page comes back), TYPO (its code has a
// mistake), HOPELESS (a mistake that can't be corrected), LONG (the page is longer than one answer), LOST (the first
// answer stops halfway), BUSY (the first time it has too much to do), STUCK (it doesn't answer the first time) and SILENT
// (it never answers; both with a quiet limit of half a second), SLOW, nosave.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import https from 'node:https';
import { spawn } from 'node:child_process';
import { EventEmitter } from 'node:events';
import { PassThrough } from 'node:stream';

const { FAKE_BUCKET, NODE_OPTIONS, PATH } = process.env;
const file = (name) => path.join(FAKE_BUCKET, encodeURIComponent(name));
const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const failedOnce = new Set();
const realFetch = globalThis.fetch;

function storage(url, options) {
  if (options.headers.Authorization !== 'Bearer fake-token') return json({ error: 'not signed in' }, 401);
  if (options.method === 'POST') {
    const name = url.searchParams.get('name');
    if (name.includes('nosave')) return json({ error: 'permission denied' }, 403);
    if (!name.startsWith('jobs/') && !failedOnce.has(name)) { failedOnce.add(name); return json({ error: 'try again' }, 503); }
    fs.writeFileSync(file(name), options.body);
    return json({ name });
  }
  if (url.pathname.endsWith('/o')) {
    // A list comes in parts of two, so a count is only right if every part is read.
    const names = fs.readdirSync(FAKE_BUCKET).map(decodeURIComponent).filter((name) => name.startsWith(url.searchParams.get('prefix')));
    const from = Number(url.searchParams.get('pageToken'));
    const items = names.slice(from, from + 2).map((name) => ({ name }));
    return json({ ...(items.length && { items }), ...(names.length > from + 2 && { nextPageToken: String(from + 2) }) });
  }
  const target = file(decodeURIComponent(url.pathname.split('/o/')[1]));
  if (!fs.existsSync(target)) return json({ error: 'not found' }, 404);
  if (options.method === 'DELETE') { fs.unlinkSync(target); return new Response(null, { status: 204 }); }
  return new Response(fs.readFileSync(target));
}

function startJob(options) {
  const { name, value } = JSON.parse(options.body).overrides.containerOverrides[0].env[0];
  const request = fs.readFileSync(file(`jobs/${value}.json`), 'utf8');
  const app = fs.mkdtempSync(path.join(os.tmpdir(), 'app-'));
  for (const dir of ['cloud', 'scripts', 'sat-act']) fs.cpSync(dir, path.join(app, dir), { recursive: true, filter: (f) => path.basename(f) !== 'node_modules' });
  fs.symlinkSync(path.resolve('sat-act/node_modules'), path.join(app, 'sat-act/node_modules'));
  const env = { [name]: value, FAKE_BUCKET, NODE_OPTIONS, PATH, BUCKET: 'pages', FRONT_URL: `http://127.0.0.1:${process.env.PORT}`, GEMINI_API_KEY: 'fake', ANTHROPIC_API_KEY: 'fake', ...(request.includes('SLOW') && { BUILD_LIMIT_MINUTES: '0.05' }), ...(/STUCK|SILENT/.test(request) && { GEMINI_QUIET_MINUTES: '0.01' }), GEMINI_WAITS: '0.2,0.2' };
  spawn(process.execPath, [path.join(app, 'cloud/run-job.mjs')], { env, stdio: 'inherit' });
  return json({ name: 'operations/1' });
}

// The answer checker
function claudeChecks({ messages: [{ content }] }) {
  const text = content.map((c) => c.text || '').join('\n');
  const pages = content.some((c) => c.type === 'image');
  let reply;
  if (text.includes('DRAWINGS:\n')) {
    if (!pages) return json({ error: { message: 'no page to compare with' } }, 400);
    reply = { drawings: JSON.parse(text.split('DRAWINGS:\n')[1]).map((d) => ({ id: d.id, original: '', drawing: '', problem: d.svg.includes('Figure 1') ? 'The line ends at 3, but at 4 on the original page.' : '' })) };
  } else {
    const questions = JSON.parse(text.split('QUESTIONS:\n')[1]);
    if (questions.some((q) => ('figureSvg' in q) === pages)) return json({ error: { message: 'drawings and page do not go together' } }, 400);
    reply = { answers: questions.map((q) => {
      const [a, b] = q.stem.split('\n\n').at(-1).match(/\d+/g).map(Number);
      return { id: q.id, answer: 'ABCD'[q.choices.indexOf(String(a + b))], confidence: 'high', problem: '' };
    }) };
  }
  const usage = { input_tokens: 500, output_tokens: 100 };
  const events = [
    { type: 'message_start', message: { id: 'msg_1', type: 'message', role: 'assistant', model: 'claude-haiku-5-5', content: [], stop_reason: null, stop_sequence: null, usage } },
    { type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } },
    { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: JSON.stringify(reply) } },
    { type: 'content_block_stop', index: 0 },
    { type: 'message_delta', delta: { stop_reason: 'end_turn', stop_sequence: null }, usage },
    { type: 'message_stop' },
  ];
  return new Response(events.map((e) => `event: ${e.type}\ndata: ${JSON.stringify(e)}\n\n`).join(''), { headers: { 'Content-Type': 'text/event-stream' } });
}

globalThis.fetch = async (input, options = {}) => {
  const url = new URL(input.url || input);
  if (url.hostname === 'metadata.google.internal') return json({ access_token: 'fake-token', expires_in: 3600 });
  if (url.hostname === 'storage.googleapis.com') return storage(url, options);
  if (url.hostname === 'run.googleapis.com') return startJob(options);
  if (url.hostname === 'api.anthropic.com') return claudeChecks(JSON.parse(options.body));
  if (url.pathname.endsWith(':countTokens')) return json({ totalTokens: 1000 });
  if (url.hostname === 'generativelanguage.googleapis.com') return url.searchParams.has('done') ? json({ file: { uri: 'files/1' } }) : new Response('', { headers: { 'x-goog-upload-url': `${url.origin}/upload?done=1` } });
  return realFetch(input, options);
};

const sums = (n, from) => Array.from({ length: n }, (_, i) => {
  const total = from + i + 7;
  return { id: String(i + 1), exam: 'SAT', section: 'Math', domain: 'Algebra', skill: 'Adding', difficulty: 'Easy', type: 'multiple_choice', stem: `What is ${from + i} + 7?`, choices: [total - 1, total, total + 1, total + 2].map(String), answer: i === 1 ? 'A' : 'B', accept: [], steps: ['Add the two numbers.'], whyWrong: [], commonMistake: '', figure: { needed: false, svg: '' } };
});

const onOnePassage = ([first, second, third]) => {
  const draw = (name) => ({ needed: true, svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 90 20"><text y="15">${name}</text></svg>` });
  return [{ ...first, figure: draw('Table 1') }, second, { ...third, figure: draw('Figure 1') }]
    .map((q) => ({ ...q, stem: `A class counted marbles in jars (see Figure 1 and Table 1).\n\n${q.stem}` }));
};

// The page the prompt asks for. With TYPO or HOPELESS in the notes, a bracket is missing from its code.
function studyPage(prompt, examples) {
  if (prompt.includes('BREAK')) return 'this is not a finished page';
  const guide = prompt.includes('Build a study app for') && examples === 8;
  const lesson = prompt.includes('DRAWING') ? '<main><button data-unit="1">Unit 1</button><h2>Falling</h2><svg viewBox="0 0 600 400" width="600" height="400"><text x="40" y="90" font-size="30">10 kg weigh 980 N</text></svg></main>' : '';
  return `<!DOCTYPE html><html><head><title>Study page</title></head><body><h1>Cells${guide ? ' up close' : ''}</h1>${lesson}<script>const cards = [{ q: 'cell' }${prompt.match(/TYPO|HOPELESS/)?.[0].replace(/.+/, ' /* $& */') || ']'};</script><footer>${prompt.match(/(?:clean footer:|last line of the page is) "(.+?)"/)[1]}</footer></body></html>`;
}

function gemini(body) {
  const prompt = body.contents[0].parts.map((p) => p.text || '').join('\n');
  if (prompt.includes('1.0 [all the time] Falling | 10 kg weigh 980 N')) return JSON.stringify({ mistakes: [{ where: ['1.0'], shows: '10 kg weigh 980 N', why: '10 × 9.8 = 98.', right: '10 kg weigh 98 N' }] });
  if (prompt.includes('rightAfterAll')) return JSON.stringify({ rightAfterAll: [], edits: [{ find: 'weigh 980 N', replace: 'weigh 98 N' }] });
  if (prompt.includes("A browser can't run this script")) return JSON.stringify({ edits: prompt.includes('HOPELESS') ? [{ find: 'something else', replace: '' }] : [{ find: 'const', replace: 'let' }, { find: "'cell' }", replace: "'cell' }]" }] });
  if (prompt.includes('BREAK') || body.generationConfig.responseMimeType !== 'application/json') return studyPage(prompt, body.contents[0].parts.filter((p) => p.inline_data).length);
  const wanted = prompt.match(/Write (\d+) new, original/);
  const questions = wanted ? sums(Number(wanted[1]), 50) : onOnePassage(sums(3, 10));
  return JSON.stringify({ inventory: questions.map((q) => q.id), questions });
}

const did = new Set();
const once = (word, request) => request.includes(word) && !did.has(word) && Boolean(did.add(word));
const realRequest = https.request;
https.request = (options, onResponse) => {
  if (options.hostname !== 'generativelanguage.googleapis.com') return realRequest(options, onResponse);
  const chunks = [];
  let quiet;
  return Object.assign(new EventEmitter(), {
    setTimeout(ms, act) { quiet = setTimeout(act, ms); },
    destroy() {},
    write: (chunk) => chunks.push(Buffer.from(chunk)),
    end() {
      const request = Buffer.concat(chunks).toString('utf8');
      if (request.includes('SLOW')) return void setInterval(() => {}, 1000); // never answers
      if (request.includes('SILENT') || once('STUCK', request)) return;
      clearTimeout(quiet);
      const busy = once('BUSY', request);
      const res = Object.assign(new PassThrough(), { statusCode: busy ? 503 : 200 });
      onResponse(res);
      if (busy) return void res.end('{"error":{"message":"The model is overloaded."}}');
      const body = JSON.parse(request);
      let [text, finishReason] = [gemini(body), 'STOP'];
      if (request.includes('LONG')) {
        const [start, before] = [text.slice(0, 150), body.contents[1]?.parts[0].text];
        if (!before) [text, finishReason] = [start, 'MAX_TOKENS'];
        else text = before === start ? text.slice(150) : 'the earlier answer was changed';
      }
      const answer = `data: ${JSON.stringify({ candidates: [{ content: { parts: [{ text }] }, finishReason }], usageMetadata: { promptTokenCount: 1000, totalTokenCount: 5000 } })}\n\n`;
      if (!once('LOST', request)) return void res.end(answer);
      res.write(answer.slice(0, 90));
      setImmediate(() => res.destroy(new Error('socket hang up')));
    },
  });
};
