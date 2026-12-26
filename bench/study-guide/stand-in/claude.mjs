// A stand-in for Claude, for trying out the study guide builder without paying. It sees which step a request belongs to
// and answers like a good Claude would, except where a test says otherwise:
//   play = [{ on: /name of the step/, once?: true, do: { http, message | text, change, stop, tokens, wait, lost } }]
import fs from 'node:fs';
import http from 'node:http';
import { drawings } from './drawings.mjs';

export const { plan, practice } = JSON.parse(fs.readFileSync(new URL('content.json', import.meta.url), 'utf8')); // for the 20 pages of packet.mjs

// The first two units only, for quick try-outs
const two = (items) => items.filter((x) => x.unit <= 2);
export const small = {
  plan: { ...plan, units: plan.units.slice(0, 2), fixes: [{ title: 'Significant figures', why: 'You lost points for them', unit: 1, stop: 2 }], questions: two(plan.questions), words: two(plan.words), formulas: two(plan.formulas) },
  practice: { practice: two(practice.practice), exam: two(practice.exam), sorts: practice.sorts.slice(0, 1).map((s) => ({ ...s, unit: 1 })) },
};
export const screens = fs.readFileSync(new URL('screens.html', import.meta.url), 'utf8');
const TOKEN = 1.45; // characters in one, for this kind of text
const wordsOf = (content) => (Array.isArray(content) ? content.filter((b) => b.type === 'text').map((b) => b.text).join('\n') : content);
const size = (body) => Math.round(body.messages.flatMap((m) => (Array.isArray(m.content) ? m.content : [{ type: 'text', text: m.content }])).reduce((sum, b) => sum + ({ text: (b.text || '').length / 3, image: 1900, document: 24000 }[b.type] ?? 0), 0));

function stepOf(body) {
  const [first, last] = [wordsOf(body.messages[0].content), wordsOf(body.messages.at(-1).content)];
  if (first.includes("A browser can't run this script")) return 'code';
  if (first.includes('JSON.parse stops in it')) return 'json';
  if (first.includes("The app can't use some of it")) return 'facts';
  if (first.includes('You designed the screens of')) return 'screens look';
  if (first.includes('Answer with the edits that do it')) return 'screens fix';
  if (first.includes('Plan a study app for')) return 'plan';
  if (first.includes('Write new questions for')) return 'practice';
  if (first.includes('Design and build the screens')) return 'screens';
  if (first.includes('You are one of the artists')) return first.includes('These are your drawings') ? 'drawings look' : first.includes("Some of these drawings still don't work") ? 'drawings fix' : 'drawings';
  throw new Error(`unknown request: ${last.slice(-300)}`);
}

export const edits = (list) => JSON.stringify({ edits: list.map(([find, replace, through = '']) => ({ find, through, replace })) });

function good(step, body, bad, { plan, practice }) {
  const all = wordsOf(body.messages[0].content);
  if (step === 'plan') return `${'```'}json\n${JSON.stringify(plan, null, 1)}\n${'```'}`;
  if (step === 'practice') return JSON.stringify(practice);
  if (step === 'screens') return screens;
  if (step.startsWith('drawings')) {
    const work = [...all.matchAll(/^### (\S+), a (scene|picture)(?:: (.*))?$/gm)];
    const answers = Object.fromEntries([...all.matchAll(/^### (\S+), a picture\n[\s\S]*?^Answer: (.*)$/gm)].map(([, id, a]) => [id, a.replace(/<[^>]*>/g, '')]));
    if (step === 'drawings') return drawings(work.map(([, id]) => id), { titles: Object.fromEntries(work.map(([, id, , t]) => [id, t])), answers, bad });
    const named = [...new Set([...all.slice(all.lastIndexOf('Our browser found')).matchAll(/^- (\S+): /gm)].map(([, id]) => id))].filter((id) => work.some(([, w]) => w === id));
    return named.length ? drawings(named, { answers }) : 'nothing to change';
  }
  return edits([]);
}

export async function standIn(play = [], { bad = {}, content = { plan, practice } } = {}) {
  const seen = { counted: 0, asked: [], billed: 0, atOnce: 0, most: 0 };
  const rules = play.map((rule) => ({ ...rule }));
  const json = { 'content-type': 'application/json', 'retry-after': '1' };
  const fault = (type, message) => JSON.stringify({ type: 'error', error: { type, message } });
  const server = http.createServer(async (req, res) => {
    const chunks = [];
    for await (const c of req) chunks.push(c);
    const body = JSON.parse(Buffer.concat(chunks));
    if (req.headers.authorization !== 'Bearer sk-test-123' && req.headers['x-api-key'] !== 'sk-test-123') return res.writeHead(401, json).end(fault('authentication_error', 'wrong key'));
    if (req.url.startsWith('/v1/messages/count_tokens')) {
      seen.counted++;
      return res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ input_tokens: size(body) }));
    }
    const step = stepOf(body), turns = body.messages.length;
    const at = rules.findIndex((rule) => rule.on.test(turns > 1 ? `${step}, going on` : step));
    const now = at === -1 ? {} : rules[at].do;
    if (at !== -1 && rules[at].once !== false) rules.splice(at, 1);
    const images = body.messages[0].content.filter?.((b) => b.type === 'image').length || 0;
    const entry = { step, turns, input: size(body), images, max: body.max_tokens, effort: body.output_config?.effort, list: Boolean(body.output_config?.format), fallbacks: body.fallbacks };
    seen.asked.push(entry);
    if (now.http) return setTimeout(() => res.writeHead(now.http, json).end(fault(now.type || 'overloaded_error', now.message || 'busy')), now.after || 0);

    seen.most = Math.max(seen.most, ++seen.atOnce);
    const before = body.messages.filter((m) => m.role === 'assistant').map((m) => wordsOf(m.content)).join('');
    let text = now.text ?? good(step, body, bad, content).slice(before.length);
    if (now.change) text = now.change(text, wordsOf(body.messages[0].content));
    const wanted = now.tokens ?? Math.round(text.length / TOKEN) + 4000; // thinking included
    const tokens = Math.min(wanted, body.max_tokens);
    const cut = wanted > body.max_tokens || now.stop === 'max_tokens';
    if (cut && !now.whole) text = text.slice(0, Math.max(0, Math.round((tokens - 4000) * TOKEN)));
    const input = size(body);
    entry.out = tokens;
    seen.billed += (input * 4 + tokens * 20) / 1e6;
    res.writeHead(200, { 'content-type': 'text/event-stream' });
    const send = (type, data) => res.write(`event: ${type}\ndata: ${JSON.stringify({ type, ...data })}\n\n`);
    const cache = { cache_creation_input_tokens: 0, cache_read_input_tokens: 0 };
    send('message_start', { message: { id: 'm', type: 'message', role: 'assistant', model: body.model, content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: input, ...cache, output_tokens: 1 } } });
    send('content_block_start', { index: 0, content_block: { type: 'thinking', thinking: '', signature: '' } });
    send('content_block_delta', { index: 0, delta: { type: 'signature_delta', signature: 'x' } });
    send('content_block_stop', { index: 0 });
    await new Promise((r) => { setTimeout(r, now.wait ?? 400); });
    if (text) send('content_block_start', { index: 1, content_block: { type: 'text', text: '' } });
    for (let i = 0; i < text.length; i += 4001) send('content_block_delta', { index: 1, delta: { type: 'text_delta', text: text.slice(i, i + 4001) } });
    seen.atOnce--;
    if (now.lost) return setTimeout(() => res.destroy(), 50);
    if (text) send('content_block_stop', { index: 1 });
    send('message_delta', { delta: { stop_reason: cut ? 'max_tokens' : now.stop || 'end_turn', stop_sequence: null }, usage: { input_tokens: input, cache_creation_input_tokens: null, cache_read_input_tokens: 0, output_tokens: tokens, output_tokens_details: { thinking_tokens: Math.min(4000, tokens) } } });
    send('message_stop', {});
    return res.end();
  });
  await new Promise((r) => { server.listen(0, '127.0.0.1', r); });
  return { seen, address: `http://127.0.0.1:${server.address().port}`, close: () => server.close() };
}
