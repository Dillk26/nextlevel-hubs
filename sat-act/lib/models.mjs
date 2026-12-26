// Model calls for the SAT/ACT builder.
// Gemini: REST + SSE streaming over node:https (Node's own fetch gives up while Gemini is still thinking; same approach
// as scripts/build_hub.js).
// Claude: official Anthropic SDK, streaming.
import https from 'node:https';
import Anthropic from '@anthropic-ai/sdk';
import { jsonSchemaOutputFormat } from '@anthropic-ai/sdk/helpers/json-schema';

// Dollars per million tokens (output includes thinking). Check provider pricing pages before changing models.
export const PRICES = {
  'gemini-4-neon': { in: 3.0, out: 15.0 },
  'gemini-4-carbon': { in: 4.0, out: 20.0 },
  'claude-opus-5-6': { in: 4.0, out: 20.0 },
  'claude-opus-5-5': { in: 4.0, out: 20.0 },
  'claude-opus-5': { in: 5.0, out: 25.0 }, // this one and the next can stand in when a safety filter stops a newer one
  'claude-opus-4-8': { in: 5.0, out: 25.0 },
  'claude-sonnet-5-5': { in: 2.0, out: 10.0 },
  'claude-haiku-5-5': { in: 0.1, out: 0.5 },
};

export const providerOf = (model) => (String(model).startsWith('claude') ? 'anthropic' : 'gemini');

export function costOf(model, inputTokens, outputTokens) {
  const p = PRICES[model];
  if (!p) return 0;
  return (inputTokens / 1e6) * p.in + (outputTokens / 1e6) * p.out;
}

const MAX_OUTPUT = 64000;

// Gemini has thought for about 6 minutes before its first word. Ten quiet minutes mean the request is stuck.
const QUIET_MINUTES = Number(process.env.GEMINI_QUIET_MINUTES || 10);

// ---------------------------------------------------------------- Gemini

function geminiKey() {
  const key = (process.env.GEMINI_API_KEY || '').trim();
  if (!key) throw new Error('Missing GEMINI_API_KEY repository secret.');
  return key;
}

function toOpenApiSchema(s) {
  if (Array.isArray(s)) return s.map(toOpenApiSchema);
  if (!s || typeof s !== 'object') return s;
  const out = {};
  for (const [k, v] of Object.entries(s)) {
    if (k === 'additionalProperties') continue;
    if (k === 'type') out.type = String(v).toUpperCase();
    else if (k === 'properties') out.properties = Object.fromEntries(Object.entries(v).map(([pk, pv]) => [pk, toOpenApiSchema(pv)]));
    else if (k === 'items') out.items = toOpenApiSchema(v);
    else out[k] = v;
  }
  return out;
}

function geminiStreamOnce(model, body) {
  return new Promise((resolve, reject) => {
    const bodyStr = JSON.stringify(body);
    const t0 = Date.now();
    const lost = (err) => reject(Object.assign(err, { lost: true })); // no answer, or only part of one
    const req = https.request(
      {
        hostname: 'generativelanguage.googleapis.com',
        path: `/v1beta/models/${model}:streamGenerateContent?alt=sse`,
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(bodyStr), 'x-goog-api-key': geminiKey() },
      },
      (res) => {
        if (res.statusCode !== 200) {
          let errBody = '';
          res.on('data', (c) => { errBody += c.toString('utf8'); });
          res.on('end', () => {
            const err = new Error(`Gemini HTTP ${res.statusCode}: ${errBody.slice(0, 600)}`);
            err.status = res.statusCode;
            reject(err);
          });
          return;
        }
        res.setEncoding('utf8'); // a letter can lie across two chunks
        let buf = '';
        const chunks = [];
        let usage = {};
        let finish = '';
        const handle = (raw) => {
          const line = raw.trim();
          if (!line.startsWith('data:')) return;
          const json = line.slice(5).trim();
          if (!json || json === '[DONE]') return;
          let parsed;
          try { parsed = JSON.parse(json); } catch { return; }
          if (parsed.usageMetadata) usage = parsed.usageMetadata;
          const cand = parsed.candidates && parsed.candidates[0];
          if (cand && cand.finishReason) finish = cand.finishReason;
          const parts = cand && cand.content && cand.content.parts;
          if (Array.isArray(parts)) for (const p of parts) if (!p.thought && p.text) chunks.push(p.text);
          if (parsed.promptFeedback && parsed.promptFeedback.blockReason) finish = `BLOCKED_${parsed.promptFeedback.blockReason}`;
        };
        res.on('data', (c) => {
          buf += c;
          const lines = buf.split('\n');
          buf = lines.pop() || '';
          lines.forEach(handle);
        });
        res.on('end', () => {
          if (buf) handle(buf);
          const prompt = usage.promptTokenCount || 0;
          const out = usage.totalTokenCount ? Math.max(0, usage.totalTokenCount - prompt) : (usage.candidatesTokenCount || 0) + (usage.thoughtsTokenCount || 0);
          resolve({ text: chunks.join(''), stop: finish || 'STOP', inputTokens: prompt, outputTokens: out, seconds: (Date.now() - t0) / 1000 });
        });
        res.on('error', lost);
      },
    );
    req.setTimeout(QUIET_MINUTES * 60000, () => {
      lost(new Error(`nothing came back for ${QUIET_MINUTES} minutes`));
      req.destroy();
    });
    req.on('error', lost);
    req.write(bodyStr);
    req.end();
  });
}

async function geminiStream(model, body, log) {
  let asked = 1;
  for (let attempt = 1; ; attempt++) {
    try {
      return await geminiStreamOnce(model, body);
    } catch (err) {
      if (err.lost) { // Google may charge for a lost request too, so it's sent only once more
        if (asked++ === 2) throw new Error(`Gemini didn't answer, twice (${err.message}).`);
        log(`  Gemini didn't answer (${err.message}); asking once more`);
        continue;
      }
      if (![429, 500, 502, 503, 504].includes(err.status) || attempt >= 5) throw err;
      const wait = Math.min(90, 10 * 2 ** (attempt - 1));
      log(`  Gemini HTTP ${err.status}; retrying in ${wait}s`);
      await new Promise((r) => setTimeout(r, wait * 1000));
    }
  }
}

// Large uploads go through the Gemini Files API so a stack of phone photos never hits the inline size limit.
export async function geminiUploadFile(buffer, mimeType, displayName) {
  const start = await fetch('https://generativelanguage.googleapis.com/upload/v1beta/files', {
    method: 'POST',
    headers: {
      'x-goog-api-key': geminiKey(),
      'X-Goog-Upload-Protocol': 'resumable',
      'X-Goog-Upload-Command': 'start',
      'X-Goog-Upload-Header-Content-Length': String(buffer.length),
      'X-Goog-Upload-Header-Content-Type': mimeType,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ file: { display_name: displayName || 'upload' } }),
  });
  if (!start.ok) throw new Error(`Gemini Files API start HTTP ${start.status}: ${(await start.text()).slice(0, 300)}`);
  const uploadUrl = start.headers.get('x-goog-upload-url');
  if (!uploadUrl) throw new Error('Gemini Files API did not return an upload URL.');
  const up = await fetch(uploadUrl, {
    method: 'POST',
    headers: { 'Content-Length': String(buffer.length), 'X-Goog-Upload-Offset': '0', 'X-Goog-Upload-Command': 'upload, finalize' },
    body: buffer,
  });
  if (!up.ok) throw new Error(`Gemini Files API upload HTTP ${up.status}: ${(await up.text()).slice(0, 300)}`);
  const json = await up.json();
  if (!json.file || !json.file.uri) throw new Error('Gemini Files API response missing file.uri');
  return json.file.uri;
}

// contents: Gemini "contents" array (user/model turns). Tries JSON-schema output, then the older schema
// field, then schema-in-prompt; drops thinkingLevel if the model rejects it.
export async function callGemini({ model, thinkingLevel = 'HIGH', system, contents, schema, log = () => {} }) {
  let useThinking = Boolean(thinkingLevel);
  const modes = ['responseJsonSchema', 'responseSchema', 'promptOnly'];
  let lastErr;
  for (let i = 0; i < modes.length; i++) {
    const mode = modes[i];
    const generationConfig = { maxOutputTokens: 65536, responseMimeType: 'application/json' };
    if (useThinking) generationConfig.thinkingConfig = { thinkingLevel };
    if (mode === 'responseJsonSchema') generationConfig.responseJsonSchema = schema;
    if (mode === 'responseSchema') generationConfig.responseSchema = toOpenApiSchema(schema);
    const systemText = mode === 'promptOnly' ? `${system}\n\nReturn only JSON that matches this JSON Schema:\n${JSON.stringify(schema)}` : system;
    try {
      const res = await geminiStream(model, { systemInstruction: { parts: [{ text: systemText }] }, contents, generationConfig }, log);
      return { ...res, model, ok: res.stop === 'STOP' };
    } catch (err) {
      lastErr = err;
      if (err.status === 400 && useThinking && /thinking/i.test(err.message)) { useThinking = false; i--; continue; }
      if (err.status === 400 && /schema/i.test(err.message)) { log(`  Gemini rejected ${mode}; trying the next output mode`); continue; }
      throw err;
    }
  }
  throw lastErr;
}

// ---------------------------------------------------------------- Claude

let anthropicClient = null;
function anthropic() {
  if (!process.env.ANTHROPIC_API_KEY) throw new Error('Missing ANTHROPIC_API_KEY repository secret.');
  if (!anthropicClient) anthropicClient = new Anthropic({ maxRetries: 4, timeout: 30 * 60 * 1000 });
  return anthropicClient;
}

// The answer's format without the library's own reader, which throws a whole answer away when its end is missing.
function formatOf(schema) {
  const { type, schema: strict } = jsonSchemaOutputFormat(schema);
  return { type, schema: strict };
}

// messages: Claude conversation (earlier assistant turns must be passed back as returned, thinking
// blocks included). Without a schema, the answer is plain text. Writers on Opus/Sonnet/Fable get server-side refusal
// fallbacks; Haiku (the checker) does not support them.
export async function callClaude({ model, effort = 'high', system, messages, schema, maxTokens = MAX_OUTPUT, onText }) {
  const t0 = Date.now();
  const params = {
    model,
    max_tokens: maxTokens,
    system,
    messages,
    output_config: { effort, ...(schema && { format: formatOf(schema) }) },
  };
  const withFallback = /^claude-(opus|sonnet|fable)/.test(model);
  const stream = withFallback
    ? anthropic().beta.messages.stream({ ...params, betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' })
    : anthropic().messages.stream(params);
  if (onText) stream.on('text', (_, all) => onText(all));
  const msg = await stream.finalMessage().catch((err) => {
    if (err.status === 402 || /credit balance is too low/i.test(err.message)) throw new Error('The Claude account has no credit left. Add some in the Claude Console under Billing, then send the form again.');
    // Without a status, the answer stopped halfway or nothing came for 5 minutes (the library's own limit).
    if (err instanceof Anthropic.AnthropicError && err.status === undefined) err.lost = true;
    throw err;
  });
  const u = msg.usage || {};
  const inputOf = (part) => (part.input_tokens || 0) + (part.cache_creation_input_tokens || 0) + (part.cache_read_input_tokens || 0);
  // One part per model that worked on the answer. With a stand-in, the totals leave out what the first model wrote.
  const parts = u.iterations?.length ? u.iterations : [{ ...u, model: msg.model }];
  // If a stand-in took over halfway, the first model's thinking may not go back to Claude; its text has to.
  const takeover = msg.content.findLastIndex((b) => b.type === 'fallback');
  return {
    text: msg.content.filter((b) => b.type === 'text').map((b) => b.text).join(''),
    assistantContent: msg.content.filter((b, i) => i >= takeover || ['text', 'fallback'].includes(b.type)),
    stop: msg.stop_reason,
    ok: msg.stop_reason === 'end_turn',
    model: msg.model || model,
    inputTokens: inputOf(u),
    outputTokens: u.output_tokens || 0,
    thinkingTokens: u.output_tokens_details?.thinking_tokens || 0,
    costUsd: parts.reduce((sum, part) => sum + costOf(PRICES[part.model] ? part.model : model, inputOf(part), part.output_tokens || 0), 0),
    seconds: (Date.now() - t0) / 1000,
  };
}
