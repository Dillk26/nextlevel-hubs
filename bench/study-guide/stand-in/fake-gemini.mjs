// Loaded into the builder (NODE_OPTIONS=--import). It answers in Gemini's place, so nothing is paid for. PLAY is a file with
// one answer for each request, in this order; the last one is given again and again:
//   text, finish, output, thinking   what it writes, why it stops, and how many tokens that took
//   status                           an error instead, such as 503
//   lost                             the connection breaks off after half of the text
// What was asked goes into the file SEEN. The answer comes in pieces that cut through emoji and small numbers.
import fs from 'node:fs';
import https from 'node:https';
import { EventEmitter } from 'node:events';
import { PassThrough } from 'node:stream';

const HOST = 'generativelanguage.googleapis.com';
const plays = JSON.parse(fs.readFileSync(process.env.PLAY, 'utf8'));
const seen = [];
const long = (contents) => Math.round(JSON.stringify(contents, (key, value) => (key === 'data' ? 'x'.repeat(4000) : value)).length / 3.3);
const json = (body, headers) => new Response(JSON.stringify(body), { headers: { 'Content-Type': 'application/json', ...headers } });

const realFetch = globalThis.fetch;
globalThis.fetch = async (input, options = {}) => {
  const url = new URL(input.url || input);
  if (url.hostname !== HOST) return realFetch(input, options);
  if (url.pathname.endsWith(':countTokens')) return json({ totalTokens: long(JSON.parse(options.body).contents) });
  if (url.searchParams.has('file')) return json({ file: { uri: `files/${url.searchParams.get('file')}` } });
  return json({}, { 'x-goog-upload-url': `https://${HOST}/upload?file=${encodeURIComponent(JSON.parse(options.body).file.display_name)}` });
};

const realRequest = https.request;
https.request = (options, onResponse) => {
  if (options.hostname !== HOST) return realRequest(options, onResponse);
  const sent = [];
  const request = Object.assign(new EventEmitter(), { setTimeout() {}, destroy() {}, write: (chunk) => sent.push(Buffer.from(chunk)), end });
  async function end() {
    const body = JSON.parse(Buffer.concat(sent).toString('utf8'));
    const { text = '', finish = 'STOP', output = 9000, thinking = 2000, status = 200, lost } = plays[Math.min(seen.length, plays.length - 1)];
    const input = long(body.contents);
    seen.push({ ...body, input, output: status === 200 && !lost ? output : 0 });
    fs.writeFileSync(process.env.SEEN, JSON.stringify(seen));
    const res = Object.assign(new PassThrough(), { statusCode: status });
    onResponse(res);
    if (status !== 200) return res.end(JSON.stringify({ error: { code: status, message: 'The model is overloaded.' } }));
    const events = text.match(/[\s\S]{1,900}/g) || [];
    const usage = { promptTokenCount: input, thoughtsTokenCount: thinking, totalTokenCount: input + output };
    const stream = Buffer.from(events.map((part, i) => `data: ${JSON.stringify({ candidates: [{ content: { parts: [{ text: part }] }, ...(i === events.length - 1 && { finishReason: finish }) }], usageMetadata: usage })}\r\n\r\n`).join(''));
    const whole = lost ? stream.length / 2 : stream.length;
    for (let at = 0; at < whole; at += 701) {
      res.write(stream.subarray(at, Math.min(at + 701, whole)));
      if (at % 7010 === 0) await new Promise((r) => { setImmediate(r); });
    }
    return lost ? res.destroy(new Error('socket hang up')) : res.end();
  }
  return request;
};
