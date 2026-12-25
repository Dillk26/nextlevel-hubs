/**
 * NEXT LEVEL STUDY HUBS — GITHUB ACTIONS WORKER (scripts/build_hub.js)
 * With Gemini it needs no npm packages (Node built-in https + fetch + fs). With Claude it uses the ones in sat-act/.
 *
 * Runs inside GitHub Actions (no 6-min Apps Script timeout, no 5-min undici timeout), or in the test builder in cloud/:
 *   1. Privately fetches uploaded Drive photos/PDFs from TesterCode.js Web App, and gets the photos ready for the AI
 *   2. Has the page written by the request's AI (job.provider):
 *        gemini   Gemini 4 Neon, HIGH thinking. Files go through the Files API (avoids the 20 MB inline limit)
 *        claude   Claude Opus 5.6. job.effort is its thinking level: low, medium, high, xhigh or max. It makes study
 *                 guides and gets its own instructions and style examples (guide/)
 *   3. Asks the AI to go on if the page is longer than one answer
 *   4. Blocks pages that were cut off or whose code can't run (Claude first tries to correct the code, if there's a key)
 *   5. Claude only: opens the page in a browser, shows Claude every screen and lets it improve them
 *   6. Saves HTML to drafts/<slug>/index.html for GitHub Pages
 *   7. Posts exact tokens, $ cost & build time back to Google Sheets + triggers Review Email
 */

const fs = require('fs');
const os = require('os');
const path = require('path');
const https = require('https');
const vm = require('vm');
const { spawnSync } = require('child_process');

const GEMINI_MODEL = 'gemini-4-neon';
const GEMINI_THINKING_LEVEL = 'HIGH';
const PRICE_INPUT_PER_M = 3.00;   // $3.00 / 1M input tokens
const PRICE_OUTPUT_PER_M = 15.00; // $15.00 / 1M output + thinking tokens
const MAX_CONTINUATIONS = 2;
// Gemini has thought for about 6 minutes before its first word. Ten quiet minutes mean the request is stuck.
const QUIET_MINUTES = Number(process.env.GEMINI_QUIET_MINUTES || 10);

const CLAUDE_MODEL = 'claude-opus-5-6';
const CLAUDE_MAX_OUTPUT = 128000; // tokens in one answer, thinking included. A long page is about half of that.
const CLAUDE_CONTINUATIONS = 1;

// Browsers give buttons and answer boxes a small font of their own. This gives them the page's, unless the page says otherwise.
const BUTTON_TEXT = '<style>:where(button,input,select,textarea){font:inherit}</style>';

const CONTINUE = 'Your HTML was cut off mid-file. Continue seamlessly from the EXACT next character right after the end of your previous output (do NOT repeat anything already written, do NOT add markdown fences) until the closing </script>, </body>, and </html> tags.';

async function main() {
  const startTime = Date.now();
  // The request comes from the event file GitHub writes on the runner, so its private codes stay out of the
  // public build log. CLIENT_PAYLOAD (an environment variable) still works for local runs.
  let parsedPayload = {};
  if (process.env.CLIENT_PAYLOAD) parsedPayload = JSON.parse(process.env.CLIENT_PAYLOAD);
  else if (process.env.GITHUB_EVENT_PATH && fs.existsSync(process.env.GITHUB_EVENT_PATH)) parsedPayload = JSON.parse(fs.readFileSync(process.env.GITHUB_EVENT_PATH, 'utf8')).client_payload || {};
  const payload = parsedPayload.job || parsedPayload;
  const repoFull = (process.env.GITHUB_REPOSITORY || 'dillk26/nextlevel-hubs').trim();
  const [owner, repo] = repoFull.split('/');

  const {
    sheetName,
    row,
    token,
    webAppUrl,
    provider = 'gemini',
    effort = 'medium',
    studentName = 'Student',
    subjectInfo = 'Study Guide',
    features = 'Teach each topic with visuals, walk through questions step by step, and include practice tests',
    extraNotes = '',
    slug = `study-hub-${Date.now()}`,
    outputPrefix = 'drafts',
    customDomain = '',
    fileIds = []
  } = payload;

  if (!webAppUrl || !token || !row) throw new Error('Missing webAppUrl, token, or row in client_payload.');

  try {
    console.log(`[1/4] Fetching ${fileIds.length} private Drive file(s) for ${studentName}...`);
    const { fetchUploads } = await import('../sat-act/lib/uploads.mjs');
    const files = await fetchUploads({ webAppUrl, sheetName, row, token, fileIds }, { text: true });

    console.log(`[2/4] Streaming ${provider}...`);
    const guide = provider === 'claude' && await import('./guide/guide.mjs');
    const aiResult = guide
      ? await generateCompleteHtmlWithClaude(guide.styleExamples(), files, guide.brief({ studentName, subjectInfo, features, extraNotes, company: companyLook() }), effort)
      : await generateCompleteHtmlWithGemini(buildBrandedPrompt(studentName, subjectInfo, features, extraNotes), files);

    let page = await correctScripts(extractPage(aiResult.text));
    let costUsd = aiResult.costUsd + page.costUsd;
    let { inputTokens, outputAndThinkTokens } = aiResult;
    if (guide) {
      const html = page.html.replace(/<head\b[^>]*>/i, (tag) => tag + BUTTON_TEXT);
      if (process.env.KEEP_FIRST) fs.writeFileSync(process.env.KEEP_FIRST, html); // to compare with, in bench/study-guide
      page = await guide.polish(html, { studentName, subjectInfo, model: CLAUDE_MODEL, effort, correct: correctScripts });
      costUsd += page.costUsd;
      inputTokens += page.inputTokens;
      outputAndThinkTokens += page.outputAndThinkTokens;
    }
    const cleanHtml = addLogoBar(page.html);

    console.log(
      `[3/4] Verified complete HTML (${cleanHtml.length} chars) | ` +
      `In: ${inputTokens} | Out+Think: ${outputAndThinkTokens} | ` +
      `Cost: $${costUsd.toFixed(2)}`
    );

    const relDir = outputPrefix ? path.join(outputPrefix, slug) : slug;
    const outDir = path.join(process.cwd(), relDir);
    fs.mkdirSync(outDir, { recursive: true });
    fs.writeFileSync(path.join(outDir, 'index.html'), cleanHtml, 'utf8');

    const baseUrl = customDomain
      ? customDomain.replace(/\/+$/, '')
      : `https://${owner}.github.io/${repo}`;
    const urlPath = outputPrefix ? `${outputPrefix}/${slug}` : slug;
    const liveUrl = `${baseUrl}/${urlPath}/`;
    const durationSec = (Date.now() - startTime) / 1000;

    const meta = {
      ok: true,
      sheetName,
      row,
      token,
      webAppUrl,
      liveUrl,
      modelUsed: aiResult.modelUsed,
      inputTokens,
      outputAndThinkTokens,
      costUsd,
      durationSec,
      commitMessage: `Study Hub (Tester): ${studentName} - ${subjectInfo}`
    };
    fs.writeFileSync(path.join(process.cwd(), '.build_result.json'), JSON.stringify(meta, null, 2));
    console.log(`[4/4] Saved ${relDir}/index.html -> ${liveUrl}`);
  } catch (err) {
    const detailedErr = err && err.cause
      ? `${err.message} (${err.cause.code || err.cause.message || err.cause})`
      : (err.message || String(err));
    console.error('BUILD FAILED:', detailedErr);
    await postCallback(webAppUrl, {
      ok: false,
      sheetName,
      row,
      token,
      error: detailedErr
    });
    process.exit(1);
  }
}

// Asks once more when an answer got lost on the way. A lost answer may be charged too, so not more often than that.
async function askTwice(who, ask) {
  return ask().catch((err) => {
    if (!err.lost) throw err;
    console.log(`  -> ${who} didn't answer (${err.message}); asking once more`);
    return ask().catch((again) => { throw again.lost ? new Error(`${who} didn't answer, twice (${again.message}).`) : again; });
  });
}

/**
 * Generates HTML with Claude and lets it go on if the page is longer than one answer. Its earlier answer goes back
 * exactly as it came: Claude refuses a conversation that was changed.
 */
async function generateCompleteHtmlWithClaude(examples, files, promptText, effort) {
  const { callClaude } = await import('../sat-act/lib/models.mjs');
  const { claudeFileBlock } = await import('../sat-act/lib/uploads.mjs');
  const uploads = files.flatMap((file) => {
    const block = claudeFileBlock(file);
    if (!block) throw new Error(`Claude can't read "${file.name}". Save it as a PDF or a JPG photo, then send the form again.`);
    return [{ type: 'text', text: `File ${file.n}: ${file.name}` }, block];
  });
  const messages = [{ role: 'user', content: [...examples, ...uploads, { type: 'text', text: promptText }] }];
  const total = { text: '', inputTokens: 0, outputAndThinkTokens: 0, costUsd: 0 };

  for (let attempt = 0; ; attempt++) {
    let shown = 0;
    const onText = (all) => {
      if (all.length < shown + 20000) return;
      shown = all.length;
      console.log(`  ...${shown} characters so far`);
    };
    const res = await askTwice('Claude', () => callClaude({ model: CLAUDE_MODEL, effort, messages, maxTokens: CLAUDE_MAX_OUTPUT, onText }));
    total.text += res.text;
    total.inputTokens += res.inputTokens;
    total.outputAndThinkTokens += res.outputTokens;
    total.costUsd += res.costUsd;
    total.modelUsed = `${res.model} (${effort})`;
    console.log(`  -> Claude finished (reason: ${res.stop}, ${total.text.length} chars, ${res.thinkingTokens} of ${res.outputTokens} tokens were thinking, ${Math.round(res.seconds)}s)`);

    if (res.stop === 'refusal') throw new Error("Claude's safety filter stopped this page. Check the notes and the uploaded files, then send the form again.");
    if (!res.text) throw new Error(`Claude thought about this page but didn't write it (${res.stop}). Send the form again, or ask for less in one page.`);
    if (res.stop !== 'max_tokens' || attempt === CLAUDE_CONTINUATIONS) return total;
    console.log('  -> The page is longer than one answer; asking Claude to go on');
    messages.push({ role: 'assistant', content: res.assistantContent }, { role: 'user', content: CONTINUE });
  }
}

/**
 * Generates HTML and automatically continues if Gemini hits MAX_TOKENS mid-file.
 */
async function generateCompleteHtmlWithGemini(promptText, files) {
  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  if (!apiKey) throw new Error('Missing GEMINI_API_KEY repository secret.');
  const fileParts = [];
  for (const file of files) {
    const [data, mimeType] = file.jpeg ? [file.jpeg, 'image/jpeg'] : [file.buffer, file.mimeType];
    fileParts.push({ file_data: { mime_type: mimeType, file_uri: await uploadToGeminiFilesApi(apiKey, data, mimeType, file.name) } });
  }

  const contents = [{ role: 'user', parts: [{ text: promptText }, ...fileParts] }];
  let combinedText = '';
  let totalInputTokens = 0;
  let totalOutputAndThinkTokens = 0;

  for (let attempt = 0; attempt <= MAX_CONTINUATIONS; attempt++) {
    const thinkingLevel = attempt === 0 ? GEMINI_THINKING_LEVEL : 'MEDIUM';
    if (attempt > 0) {
      console.log(`  -> Output truncated (attempt ${attempt}/${MAX_CONTINUATIONS}). Requesting seamless continuation...`);
    }

    const res = await askTwice('Gemini', () => streamGeminiNeon(apiKey, contents, thinkingLevel));
    totalInputTokens += res.inputTokens;
    totalOutputAndThinkTokens += res.outputAndThinkTokens;
    combinedText += res.text;

    const hasClosingHtml = combinedText.toLowerCase().includes('</html>');
    if (hasClosingHtml && res.finishReason !== 'MAX_TOKENS') {
      break;
    }

    if (attempt < MAX_CONTINUATIONS) {
      const tail = combinedText.slice(-1500);
      contents.push({ role: 'model', parts: [{ text: tail }] });
      contents.push({ role: 'user', parts: [{ text: CONTINUE }] });
    }
  }

  return {
    text: combinedText,
    inputTokens: totalInputTokens,
    outputAndThinkTokens: totalOutputAndThinkTokens,
    costUsd: (totalInputTokens / 1_000_000) * PRICE_INPUT_PER_M + (totalOutputAndThinkTokens / 1_000_000) * PRICE_OUTPUT_PER_M,
    modelUsed: `${GEMINI_MODEL} (${GEMINI_THINKING_LEVEL})`
  };
}

/**
 * Resumable upload to Gemini Files API so 8–10+ high-res photos never hit the 20 MB inline limit.
 */
async function uploadToGeminiFilesApi(apiKey, buffer, mimeType, displayName) {
  const startUrl = `https://generativelanguage.googleapis.com/upload/v1beta/files?key=${encodeURIComponent(apiKey)}`;
  const startRes = await fetch(startUrl, {
    method: 'POST',
    headers: {
      'X-Goog-Upload-Protocol': 'resumable',
      'X-Goog-Upload-Command': 'start',
      'X-Goog-Upload-Header-Content-Length': String(buffer.length),
      'X-Goog-Upload-Header-Content-Type': mimeType,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({ file: { display_name: displayName || 'upload' } })
  });

  if (!startRes.ok) {
    throw new Error(`Gemini Files API start HTTP ${startRes.status}: ${(await startRes.text()).slice(0, 300)}`);
  }

  const uploadUrl = startRes.headers.get('x-goog-upload-url');
  if (!uploadUrl) throw new Error('Gemini Files API did not return x-goog-upload-url.');

  const uploadRes = await fetch(uploadUrl, {
    method: 'POST',
    headers: {
      'Content-Length': String(buffer.length),
      'X-Goog-Upload-Offset': '0',
      'X-Goog-Upload-Command': 'upload, finalize'
    },
    body: buffer
  });

  if (!uploadRes.ok) {
    throw new Error(`Gemini Files API upload HTTP ${uploadRes.status}: ${(await uploadRes.text()).slice(0, 300)}`);
  }

  const uploadJson = await uploadRes.json();
  const uri = uploadJson.file && uploadJson.file.uri;
  if (!uri) throw new Error('Gemini Files API response missing file.uri');
  return uri;
}

/**
 * Streams Gemini 4 Neon via SSE over native Node `https` (eliminates Node fetch's 5-min headersTimeout).
 */
function streamGeminiNeon(apiKey, contents, thinkingLevel) {
  return new Promise((resolve, reject) => {
    const lost = (err) => reject(Object.assign(err, { lost: true })); // no answer, or only part of one
    const endpoint = `/v1beta/models/${GEMINI_MODEL}:streamGenerateContent?alt=sse&key=${encodeURIComponent(apiKey)}`;
    const bodyStr = JSON.stringify({
      contents,
      generationConfig: {
        maxOutputTokens: 65536,
        thinkingConfig: {
          thinkingLevel: thinkingLevel || GEMINI_THINKING_LEVEL
        }
      }
    });

    const req = https.request(
      {
        hostname: 'generativelanguage.googleapis.com',
        path: endpoint,
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Content-Length': Buffer.byteLength(bodyStr)
        }
      },
      (res) => {
        if (res.statusCode !== 200) {
          let errBody = '';
          res.on('data', (chunk) => { errBody += chunk.toString('utf8'); });
          res.on('end', () => {
            reject(new Error(`Gemini Stream HTTP ${res.statusCode}: ${errBody.slice(0, 400)}`));
          });
          return;
        }

        let sseBuffer = '';
        const textChunks = [];
        let lastUsage = {};
        let finishReason = '';
        let chunkCount = 0;

        res.on('data', (chunk) => {
          sseBuffer += chunk.toString('utf8');
          const lines = sseBuffer.split('\n');
          sseBuffer = lines.pop() || '';

          for (const rawLine of lines) {
            const line = rawLine.trim();
            if (!line.startsWith('data:')) continue;
            const jsonStr = line.slice(5).trim();
            if (!jsonStr || jsonStr === '[DONE]') continue;

            try {
              const parsed = JSON.parse(jsonStr);
              chunkCount++;
              if (chunkCount % 25 === 0) {
                console.log(`  ...streaming chunk #${chunkCount} (${textChunks.join('').length} chars so far)`);
              }
              if (parsed.usageMetadata) {
                lastUsage = parsed.usageMetadata;
              }
              const cand = parsed.candidates && parsed.candidates[0];
              if (cand && cand.finishReason) {
                finishReason = cand.finishReason;
              }
              const parts = cand && cand.content && cand.content.parts;
              if (Array.isArray(parts)) {
                for (const p of parts) {
                  if (!p.thought && p.text) {
                    textChunks.push(p.text);
                  }
                }
              }
            } catch (_) {
              // Partial SSE line handled on next chunk
            }
          }
        });

        res.on('end', () => {
          const fullText = textChunks.join('');
          if (!fullText.trim()) {
            return reject(new Error('Gemini stream completed with empty HTML output.'));
          }
          const inputTokens = lastUsage.promptTokenCount || 0;
          const outputAndThinkTokens = lastUsage.totalTokenCount
            ? Math.max(0, lastUsage.totalTokenCount - inputTokens)
            : (lastUsage.candidatesTokenCount || 0) + (lastUsage.thoughtsTokenCount || 0);

          console.log(`  -> Stream finished (reason: ${finishReason || 'STOP'}, ${fullText.length} chars)`);
          resolve({
            text: fullText,
            inputTokens,
            outputAndThinkTokens,
            finishReason
          });
        });

        res.on('error', lost);
      }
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

// Whose study hub it is: the company in BRAND_FILE (set by the test builder in cloud/), or Next Level without it.
function companyLook() {
  if (!process.env.BRAND_FILE) {
    return { name: 'Next Level Education', site: 'nextleveleducate.com', colors: 'deep navy #0f172a, royal blue #1e3a8a, warm gold #f59e0b accent' };
  }
  const { name, website, colors, logo } = JSON.parse(fs.readFileSync(process.env.BRAND_FILE, 'utf8'));
  return { name, site: website.replace(/^https?:\/\//, ''), colors: `main color ${colors.primary}, second color ${colors.secondary}, ${colors.accent} accent`, logo };
}

// A company's logo goes in a bar above the page the AI wrote, so it looks the same on every study guide. The bar sits
// before <body>, where the page's own layout can't move it. Next Level's pages stay as they are.
function addLogoBar(html) {
  const { name, colors, logo } = process.env.BRAND_FILE ? JSON.parse(fs.readFileSync(process.env.BRAND_FILE, 'utf8')) : {};
  if (!logo) return html;
  const background = { white: '#FFFFFF', main: colors.primary }[logo.on] || logo.on;
  const alt = name.replace(/&/g, '&amp;').replace(/"/g, '&quot;');
  const bar = `<div style="all:initial;display:block;background:${background};border-bottom:3px solid ${colors.accent}">` +
    `<div style="all:initial;display:block;box-sizing:border-box;max-width:72rem;margin:0 auto;padding:12px 16px">` +
    `<img src="${logo.image}" alt="${alt}" width="${logo.width}" height="${logo.height}" style="all:initial;display:block;width:min(${logo.width}px,60vw);height:${logo.height}px;object-fit:contain;object-position:left"></div></div>`;
  const script = `<script>(function(d){var t=d.createElement('template');t.innerHTML=${JSON.stringify(bar).replace(/</g, '\\u003c')};d.documentElement.insertBefore(t.content,d.body);d.currentScript.remove()})(document)</script>`;
  const withBar = html.replace(/<body\b(?:"[^"]*"|'[^']*'|[^>"'])*>/i, (tag) => tag + script);
  return withBar === html ? html.replace(/<\/html>\s*$/i, () => `${script}</html>`) : withBar;
}

// Gemini's instructions. Claude's are in guide/brief.md.
function buildBrandedPrompt(studentName, subjectInfo, features, extraNotes) {
  const look = companyLook();
  const title = `"${studentName}'s Study Hub — ${subjectInfo}"`;
  return [
    `${studentName} has a ${subjectInfo}.`,
    `Use ALL attached study guides, worksheets, notes, diagrams, and photos to build a complete, interactive, single-file HTML Study Hub tailored specifically for ${studentName}.`,
    ``,
    `${look.name.toUpperCase()} BRANDING:`,
    look.logo
      ? `- A bar with the company's logo is added above your page automatically, so don't draw a logo or repeat the company's name at the top. Start with a header in the company's colors (${look.colors}) that says ${title}.\n` +
        `- The whole page scrolls normally: a sticky header is fine, but no position: fixed header, and no fixed height or overflow: hidden on html or body.`
      : `- Top branded header with a subtle "${look.name.toUpperCase()}" pill badge (${look.colors}) and ${title}.`,
    `- Crisp modern UI, mobile-first layout, and a clean footer: "Built by ${look.name} • ${look.site}".`,
    ``,
    `REQUIRED STUDY HUB FEATURES:`,
    `- ${features}`,
    `- Include clean, compact inline SVG diagrams where helpful (no broken external image URLs).`,
    `- Include a "Step-by-Step Walkthrough" mode covering uploaded questions/topics one by one (student enters/picks an answer first, then reveals a clear explanation).`,
    `- Include interactive practice tests by topic AND a full practice exam with instant grading, score tracking, and explanations.`,
    `- Save progress in localStorage with a Reset Progress button.`,
    extraNotes ? `\nADDITIONAL TUTOR INSTRUCTIONS:\n${extraNotes}` : '',
    ``,
    `CRITICAL ARCHITECTURE & OUTPUT RULES (DO NOT TRUNCATE):`,
    `- Keep total file size concise and well-structured (~35,000 to 65,000 characters max) by storing lesson/quiz/flashcard content in compact JS data arrays and rendering views with clean reusable JS functions—never bloat the file with repetitive raw HTML blocks.`,
    `- Return ONLY raw, complete, self-contained HTML starting with <!DOCTYPE html> and ending with </html>.`,
    `- Do NOT include markdown fences or prose before/after the HTML.`,
    `- Embed all CSS and JavaScript inline (Tailwind CDN is allowed) and ensure every <script> block is complete and syntactically valid.`
  ].join('\n');
}

// The page alone, without anything the AI wrote before or after it.
function extractPage(text) {
  const start = text.search(/<!doctype html|<html\b/i);
  if (start === -1) throw new Error(`The AI didn't write a page. It answered: "${text.trim().slice(0, 300)}"`);
  const end = [...text.matchAll(/<\/html\s*>/gi)].pop();
  if (!end || end.index < start) throw new Error('The page was cut off before its end, so it was not used.');
  return text.slice(start, end.index) + '</html>';
}

// The first script on the page that can't run (its code, where that starts, and the reason), or null. This only reads the
// code; it doesn't run it.
function brokenScript(html) {
  // Comments are matched too, so that a script inside one is passed over.
  for (const tag of html.matchAll(/<!--[\s\S]*?-->|<script\b((?:"[^"]*"|'[^']*'|[^>"'])*)>([\s\S]*?)(<\/script|$)/gi)) {
    const [all, attributes, code, closing] = tag;
    if (attributes === undefined || /\bsrc\s*=/i.test(attributes)) continue;
    const broken = (error) => ({ code, start: tag.index + all.length - closing.length - code.length, error });
    if (!closing) return broken('it has no end');
    const type = (attributes.match(/\btype\s*=\s*["']?([^"'\s>]*)/i) || ['', ''])[1].toLowerCase();
    try {
      if (['', 'text/javascript', 'application/javascript'].includes(type)) new vm.Script(code, { filename: 'page' });
      else if (type === 'module') checkModule(code);
      else if (/json$|^importmap$/.test(type)) JSON.parse(code);
    } catch (err) {
      return broken(explain(err));
    }
  }
  return null;
}

// Node has no call that reads a module without running it, but its command line has.
function checkModule(code) {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'module-')), 'page.mjs');
  fs.writeFileSync(file, code);
  const { status, stderr } = spawnSync(process.execPath, ['--check', file], { encoding: 'utf8', env: { PATH: process.env.PATH } });
  if (status !== 0) throw Object.assign(new Error((stderr.match(/^SyntaxError: (.*)$/m) || ['', 'it cannot be read'])[1]), { stack: stderr });
}

// "Unexpected token ';' in line 12: const a = [1, 2;" with only the part of a long line around the mistake
function explain(err) {
  const [, line, source, mark] = String(err.stack).match(/^.*:(\d+)\n(.*)\n(?:(\s*)\^)?/) || [];
  if (!line) return err.message;
  if (mark === undefined) return `${err.message} in line ${line}`; // too far into a very long line to be marked
  const from = Math.max(0, mark.length - 100);
  return `${err.message} in line ${line}: ${source.slice(from, from + 200).trim()}`;
}

const EDITS = {
  type: 'object',
  properties: { edits: { type: 'array', items: { type: 'object', properties: { find: { type: 'string' }, replace: { type: 'string' } }, required: ['find', 'replace'], additionalProperties: false } } },
  required: ['edits'],
  additionalProperties: false
};

// One missing bracket leaves a page blank or its buttons dead. Claude gets the script and the error and says which few
// places to change, which costs far less than a new page. A page that still can't run after two tries is not used.
async function correctScripts(html) {
  let costUsd = 0;
  for (let attempt = 1; ; attempt++) {
    const broken = brokenScript(html);
    if (!broken) return { html, costUsd };
    if (attempt === 3 || !process.env.ANTHROPIC_API_KEY) throw Object.assign(new Error(`The page's code has a mistake that would stop it from working, so the page was not used (${broken.error}).`), { costUsd });
    console.log(`  -> The page's code has a mistake (${broken.error}); asking Claude to correct it`);
    try {
      const { callClaude } = await import('../sat-act/lib/models.mjs');
      const text = `A browser can't run this script from a web page: ${broken.error}\n\n` +
        'List what to change so that it runs. "find" is copied exactly from the script and long enough to be in it only once; "replace" goes in its place. Change nothing that isn\'t broken.\n\n' +
        `SCRIPT:\n${broken.code}`;
      const res = await callClaude({ model: CLAUDE_MODEL, effort: 'medium', messages: [{ role: 'user', content: text }], schema: EDITS });
      costUsd += res.costUsd;
      if (!res.ok) continue;
      let code = broken.code;
      for (const { find, replace } of JSON.parse(res.text).edits) {
        if (code.split(find).length === 2) code = code.replace(find, () => replace);
      }
      html = html.slice(0, broken.start) + code + html.slice(broken.start + broken.code.length);
    } catch (err) {
      console.log(`  -> The correction didn't work (${err.message})`);
    }
  }
}

async function postCallback(webAppUrl, data) {
  const res = await fetch(webAppUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
    redirect: 'follow'
  });
  console.log('Callback response:', res.status, (await res.text()).slice(0, 200));
}

if (require.main === module) {
  if (process.argv.includes('--callback')) {
    const meta = JSON.parse(fs.readFileSync(path.join(process.cwd(), '.build_result.json'), 'utf8'));
    postCallback(meta.webAppUrl, meta).catch((err) => {
      console.error('Callback failed:', err);
      process.exit(1);
    });
  } else {
    main();
  }
}
