// A spending limit that holds. The builder sends its Claude requests here instead of to Anthropic (ANTHROPIC_BASE_URL).
// Before passing one on, this asks Anthropic how long the question is (free) and works out what the longest possible
// answer would cost. If that is more than what's left, Claude may only give a shorter answer, or the request is refused.
import http from 'node:http';
import { PRICES } from '../../sat-act/lib/models.mjs';

const ANTHROPIC = process.env.CLAUDE_ADDRESS || 'https://api.anthropic.com'; // another address only for a free try-out
const SHORTEST = 4000; // tokens; a shorter answer than this is of no use
const cents = (usd) => Math.round(usd * 1e4) / 1e4;

export async function startMeter(log) {
  const meter = { limitUsd: 0, spentUsd: 0, calls: [] };

  async function pass(req, res) {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    body.fallbacks = undefined; // no stand-in model: that costs extra, and more per word
    const headers = Object.fromEntries(['content-type', 'authorization', 'x-api-key', 'anthropic-version', 'anthropic-beta'].filter((name) => req.headers[name]).map((name) => [name, req.headers[name]]));
    const stop = new AbortController(); // if the builder goes away, Claude stops writing
    res.on('close', () => stop.abort());
    const ask = (address, what) => fetch(ANTHROPIC + address, { method: 'POST', headers, body: JSON.stringify(what), signal: stop.signal });
    const start = (answer) => res.writeHead(answer.status, Object.fromEntries(['content-type', 'retry-after', 'x-should-retry', 'request-id'].filter((name) => answer.headers.has(name)).map((name) => [name, answer.headers.get(name)])));
    const refuse = (message) => res.writeHead(400, { 'content-type': 'application/json' }).end(JSON.stringify({ type: 'error', error: { type: 'invalid_request_error', message } }));

    const { model, messages, system } = body;
    const price = PRICES[model];
    if (!price || !body.stream || !/^\/v1\/messages(\?|$)/.test(req.url)) return refuse(`This test doesn't know what ${req.url} costs with ${model}.`);
    const cost = (input, output) => (input * price.in + output * price.out) / 1e6;

    const counted = await ask('/v1/messages/count_tokens', { model, messages, system });
    if (!counted.ok) return start(counted).end(await counted.text()); // the builder tries again if that can help
    const input = Math.ceil((await counted.json()).input_tokens * 1.02) + 1000; // the count is an estimate
    const left = meter.limitUsd - meter.spentUsd - cost(input, 0);
    body.max_tokens = Math.min(body.max_tokens, Math.floor((left / price.out) * 1e6));
    if (!(body.max_tokens >= SHORTEST)) return refuse('The spending limit of this test is reached.');

    // Counted as spent in full until the real cost is known. If the answer gets lost on the way, it stays that way.
    const most = cost(input, body.max_tokens);
    meter.spentUsd += most;
    const call = { model, effort: body.output_config?.effort, longestAnswer: body.max_tokens, costUsd: cents(most), costIs: 'the most it can be' };
    meter.calls.push(call);
    const settle = (usd) => {
      meter.spentUsd += usd - most;
      Object.assign(call, { costUsd: cents(usd), costIs: 'known' });
    };
    log(`Claude request: about ${input} tokens in, up to ${body.max_tokens} out, so at most $${most.toFixed(2)}`);

    const started = Date.now();
    const answer = await ask(req.url, body);
    if (!answer.ok) {
      settle(0);
      log(`  refused: HTTP ${answer.status}`);
      return start(answer).end(await answer.text());
    }
    start(answer);

    const usage = {};
    let rest = '';
    let finished = false;
    const decoder = new TextDecoder();
    for await (const chunk of answer.body) {
      res.write(chunk);
      const lines = (rest + decoder.decode(chunk, { stream: true })).split('\n');
      rest = lines.pop();
      for (const line of lines) {
        if (!line.startsWith('data:')) continue;
        const event = JSON.parse(line.slice(5));
        for (const [name, value] of Object.entries({ ...event.message?.usage, ...event.usage })) if (value !== null) usage[name] = value;
        if (event.type === 'message_delta') call.stop = event.delta.stop_reason;
        if (event.type === 'message_stop') finished = true;
      }
    }
    const real = cost(usage.input_tokens + (usage.cache_creation_input_tokens || 0) + (usage.cache_read_input_tokens || 0), usage.output_tokens);
    if (finished && real >= 0) settle(real);
    Object.assign(call, { seconds: Math.round((Date.now() - started) / 1000), inputTokens: usage.input_tokens, outputTokens: usage.output_tokens, thinkingTokens: usage.output_tokens_details?.thinking_tokens });
    log(`  ${finished ? 'finished' : 'stopped halfway'} (${call.stop}) in ${call.seconds} s: ${call.outputTokens} tokens out, ${call.thinkingTokens ?? '?'} of them thinking; $${call.costUsd}, $${meter.spentUsd.toFixed(2)} in total`);
    return res.end();
  }

  const server = http.createServer((req, res) => pass(req, res).catch((err) => {
    log(`  the connection to Claude was lost (${err.message})`);
    res.destroy(); // the builder asks once more, if there's enough left
  }));
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  return Object.assign(meter, { address: `http://127.0.0.1:${server.address().port}`, close: () => server.close() });
}
