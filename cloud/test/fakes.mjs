// Loaded into the front door and the build job during a test (NODE_OPTIONS=--import). It answers for Google Cloud,
// Gemini and Claude, so a test runs the real code from start to finish without calling AI or spending anything.
//   storage    files in FAKE_BUCKET; the first save of every page fails once, to prove that saving is tried again
//   job start  runs cloud/run-job.mjs in its own copy of the app (each real job gets its own container), with only
//              the settings cloud/setup.sh gives the real job
//   Gemini     writes simple sums (the second one of each set has a wrong answer key) or a small study page with the
//              footer it was asked for; the uploaded sums share a passage with a graph and a table, and each is drawn for
//              only one of them. It corrects the code of its own pages
//   Claude     works the sums out, so it disagrees with the wrong answer keys; compared with the uploaded page, it finds
//              the graph drawn wrong. It refuses a request that hands it the writer's drawings along with the page.
//              It also makes study guides, step by step (fake-guide.mjs), corrects the code of pages, changes a title when
//              it's shown pictures of its page, and answers with an error if a request breaks one of its rules
// A request can ask for a problem with a word in its notes or page name: BREAK (no page comes back), TYPO (its code has a
// mistake), HOPELESS (a mistake that can't be corrected), SLOW, nosave; for Gemini STUCK (it doesn't answer the first
// time) and SILENT (it never answers; both with a quiet limit of half a second); for Claude LOST (the first answer stops
// halfway), REFUSE (the safety filter stops it), LONG (another model takes over halfway, and then the page is longer than
// one answer) and NOCREDIT (the account is empty after the first step, until the form is sent again).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import https from 'node:https';
import { spawn } from 'node:child_process';
import { EventEmitter } from 'node:events';
import { PassThrough } from 'node:stream';
import { answers, stepOf } from './fake-guide.mjs';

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
  const env = { [name]: value, FAKE_BUCKET, NODE_OPTIONS, PATH, BUCKET: 'pages', FRONT_URL: `http://127.0.0.1:${process.env.PORT}`, GEMINI_API_KEY: 'fake', ANTHROPIC_API_KEY: 'fake', ...(request.includes('SLOW') && { BUILD_LIMIT_MINUTES: '0.05' }), ...(/STUCK|SILENT/.test(request) && { GEMINI_QUIET_MINUTES: '0.01' }) };
  spawn(process.execPath, [path.join(app, 'cloud/run-job.mjs')], { env, stdio: 'inherit' });
  return json({ name: 'operations/1' });
}

// Claude's answer comes in pieces. cut: the connection is lost before the end.
function answer({ model, blocks, stop = 'end_turn', usage, cut }) {
  const events = [{ type: 'message_start', message: { id: 'msg_1', type: 'message', role: 'assistant', model, content: [], stop_reason: null, stop_sequence: null, usage } }];
  for (const [index, { text, signature, ...block }] of blocks.entries()) {
    events.push({ type: 'content_block_start', index, content_block: { ...block, ...(text && { text: '' }), ...(signature && { signature: '' }) } });
    if (text) events.push({ type: 'content_block_delta', index, delta: { type: 'text_delta', text } });
    if (signature) events.push({ type: 'content_block_delta', index, delta: { type: 'signature_delta', signature } });
    events.push({ type: 'content_block_stop', index });
  }
  events.push({ type: 'message_delta', delta: { stop_reason: stop, stop_sequence: null }, usage }, { type: 'message_stop' });
  const sent = events.slice(0, cut ? -2 : undefined).map((e) => `event: ${e.type}\ndata: ${JSON.stringify(e)}\n\n`);
  const body = new ReadableStream({
    pull(stream) {
      if (sent.length) stream.enqueue(new TextEncoder().encode(sent.shift()));
      else if (cut) stream.error(new TypeError('terminated'));
      else stream.close();
    },
  });
  return new Response(body, { headers: { 'Content-Type': 'text/event-stream' } });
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
  return answer({ model: 'claude-haiku-5-5', blocks: [{ type: 'text', text: JSON.stringify(reply) }], usage: { input_tokens: 500, output_tokens: 100 } });
}

// The study guide writer (fake-guide.mjs has the guide), and the correction of any page's code. It refuses what the real
// one would refuse.
const LONGEST = { plan: 128000, 'drawings, second look': 48000, 'screens, second look': 40000 };
let lost = false;
function claudeWrites(body, headers) {
  const { model, stream, max_tokens: room, messages, output_config: { effort, format }, fallbacks, ...rest } = body;
  const standIn = 'claude-opus-4-8';
  const usage = { input_tokens: 10000, output_tokens: 20000 }; // $0.44, or $0.55 for the stand-in
  const words = typeof messages[0].content === 'string' ? messages[0].content : messages[0].content.map((c) => c.text || '').join('\n');
  const step = stepOf(words);
  const photos = messages.flatMap((m) => m.content).filter((c) => c.type === 'image').map((c) => c.source.media_type);
  const wrong = Object.keys(rest).length ? `not allowed here: ${Object.keys(rest)}`
    : headers.get('anthropic-beta') !== 'server-side-fallback-2026-07-01' || fallbacks !== 'default' ? 'no stand-in asked for'
    : !step ? 'an unknown step'
    : !stream || room !== (LONGEST[step] || 64000) || effort !== 'medium' ? 'wrong length or thinking level'
    : Boolean(format) !== ['correction', 'screens, second look'].includes(step) ? 'edits come as a list, everything else as text'
    : photos.some((type) => type !== 'image/jpeg') ? 'unreadable photo'
    : messages.at(-1).role !== 'user' ? 'the last message has to be the user\'s' : '';
  const refuse = (message) => json({ type: 'error', error: { type: 'invalid_request_error', message } }, 400);
  if (wrong) return refuse(wrong);
  if (words.includes('NOCREDIT') && step !== 'plan' && !sentAgain('NOCREDIT')) return refuse('Your credit balance is too low to access the Anthropic API.');
  if (words.includes('REFUSE')) return answer({ model, blocks: [], stop: 'refusal', usage });
  const text = answers[step](words);
  const thought = { type: 'thinking', thinking: '', signature: 's1' };
  if (step === 'plan' && words.includes('LOST') && !lost) {
    lost = true;
    return answer({ model, blocks: [thought, { type: 'text', text: text.slice(0, 90) }], usage, cut: true });
  }
  if (step !== 'screens' || !words.includes('LONG')) return answer({ model, blocks: [thought, { type: 'text', text }], usage });
  // The start of the page by the first model, a bit more by the stand-in, and the rest in a second answer
  const [first, second, third] = [text.slice(0, 40), text.slice(40, 90), text.slice(90)];
  const change = { type: 'fallback', from: { model }, to: { model: standIn }, trigger: { type: 'refusal' } };
  if (messages.length === 1) {
    const iterations = [{ type: 'message', model, input_tokens: 10000, output_tokens: 5000 }, { type: 'fallback_message', model: standIn, ...usage }];
    return answer({ model, blocks: [thought, { type: 'text', text: first }, change, { type: 'thinking', thinking: '', signature: 's2' }, { type: 'text', text: second }], stop: 'max_tokens', usage: { ...usage, iterations } });
  }
  const before = messages[1].content.map((c) => c.signature || c.text || c.type);
  if (before.join('|') !== [first, 'fallback', 's2', second].join('|')) return refuse(`the earlier answer was changed: ${before}`);
  return answer({ model, blocks: [{ type: 'text', text: third }], usage });
}
// The request of a failed build stays in the bucket, so there are two when the form is sent again.
const sentAgain = (word) => fs.readdirSync(FAKE_BUCKET).filter((name) => /^jobs%2F[^%]+\.json$/.test(name) && fs.readFileSync(path.join(FAKE_BUCKET, name), 'utf8').includes(word)).length > 1;

function claude(options) {
  const body = JSON.parse(options.body);
  return body.model.includes('haiku') ? claudeChecks(body) : claudeWrites(body, new Headers(options.headers));
}

globalThis.fetch = async (input, options = {}) => {
  const url = new URL(input.url || input);
  if (url.hostname === 'metadata.google.internal') return json({ access_token: 'fake-token', expires_in: 3600 });
  if (url.hostname === 'storage.googleapis.com') return storage(url, options);
  if (url.hostname === 'run.googleapis.com') return startJob(options);
  if (url.hostname === 'api.anthropic.com') return claude(options);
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

// The page the prompt asks for. With TYPO in the notes, a bracket is missing from its code.
function studyPage(prompt) {
  if (prompt.includes('BREAK')) return 'this is not a finished page';
  return `<!DOCTYPE html><html><head><title>Study page</title></head><body><h1>Cells</h1><script>const cards = [{ q: 'cell' }${prompt.includes('TYPO') ? ' /* TYPO */' : ']'};</script><footer>${prompt.match(/clean footer: "(.+?)"/)[1]}</footer></body></html>`;
}

function gemini(body) {
  const prompt = body.contents[0].parts.map((p) => p.text || '').join('\n');
  if (stepOf(prompt) === 'correction') return answers.correction(prompt);
  if (prompt.includes('BREAK') || body.generationConfig.responseMimeType !== 'application/json') return studyPage(prompt);
  const wanted = prompt.match(/Write (\d+) new, original/);
  const questions = wanted ? sums(Number(wanted[1]), 50) : onOnePassage(sums(3, 10));
  return JSON.stringify({ inventory: questions.map((q) => q.id), questions });
}

let stuck = false;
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
      const body = Buffer.concat(chunks).toString('utf8');
      if (body.includes('SLOW')) return void setInterval(() => {}, 1000); // never answers
      if (body.includes('SILENT') || (body.includes('STUCK') && !stuck)) return void (stuck = true);
      clearTimeout(quiet);
      const res = Object.assign(new PassThrough(), { statusCode: 200 });
      onResponse(res);
      res.end(`data: ${JSON.stringify({ candidates: [{ content: { parts: [{ text: gemini(JSON.parse(body)) }] }, finishReason: 'STOP' }], usageMetadata: { promptTokenCount: 1000, totalTokenCount: 5000 } })}\n\n`);
    },
  });
};
