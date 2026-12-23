/**
 * NEXT LEVEL STUDY HUBS — GITHUB ACTIONS WORKER (scripts/build_hub.js)
 * Zero npm dependencies (uses Node built-in https + fetch + fs).
 *
 * Runs inside GitHub Actions (no 6-min Apps Script timeout, no 5-min undici timeout):
 *   1. Privately fetches uploaded Drive photos/PDFs from TesterCode.js Web App
 *   2. Uploads files via Gemini Files API (avoids 20 MB inline limit on 8-10+ photos)
 *   3. Streams Gemini 4 Neon (HIGH thinking) via :streamGenerateContent?alt=sse
 *   4. Auto-continues if Gemini ever hits MAX_TOKENS & blocks truncated HTML from deploying
 *   5. Saves HTML to drafts/<slug>/index.html for GitHub Pages
 *   6. Posts exact tokens, $ cost & build time back to Google Sheets + triggers Review Email
 */

const fs = require('fs');
const path = require('path');
const https = require('https');

const GEMINI_MODEL = 'gemini-4-neon';
const GEMINI_THINKING_LEVEL = 'HIGH';
const PRICE_INPUT_PER_M = 3.00;   // $3.00 / 1M input tokens
const PRICE_OUTPUT_PER_M = 15.00; // $15.00 / 1M output + thinking tokens
const MAX_CONTINUATIONS = 2;
// Gemini has thought for about 6 minutes before its first word. Ten quiet minutes mean the request is stuck.
const QUIET_MINUTES = Number(process.env.GEMINI_QUIET_MINUTES || 10);

async function main() {
  const startTime = Date.now();
  // The request comes from the event file GitHub writes on the runner, so its private codes stay out of the
  // public build log. CLIENT_PAYLOAD (an environment variable) still works for local runs.
  let parsedPayload = {};
  if (process.env.CLIENT_PAYLOAD) parsedPayload = JSON.parse(process.env.CLIENT_PAYLOAD);
  else if (process.env.GITHUB_EVENT_PATH && fs.existsSync(process.env.GITHUB_EVENT_PATH)) parsedPayload = JSON.parse(fs.readFileSync(process.env.GITHUB_EVENT_PATH, 'utf8')).client_payload || {};
  const payload = parsedPayload.job || parsedPayload;
  const geminiKey = (process.env.GEMINI_API_KEY || '').trim();
  const repoFull = (process.env.GITHUB_REPOSITORY || 'dillk26/nextlevel-hubs').trim();
  const [owner, repo] = repoFull.split('/');

  const {
    sheetName,
    row,
    token,
    webAppUrl,
    provider = 'gemini',
    studentName = 'Student',
    subjectInfo = 'Study Guide',
    features = 'Teach each topic with visuals, walk through questions step by step, and include practice tests',
    extraNotes = '',
    slug = `study-hub-${Date.now()}`,
    outputPrefix = 'drafts',
    customDomain = '',
    fileIds = []
  } = payload;

  if (!geminiKey) throw new Error('Missing GEMINI_API_KEY repository secret.');
  if (!webAppUrl || !token || !row) throw new Error('Missing webAppUrl, token, or row in client_payload.');

  try {
    console.log(`[1/4] Fetching ${fileIds.length} private Drive file(s) for ${studentName}...`);
    const uploadedParts = [];

    for (let i = 0; i < fileIds.length; i++) {
      const fileId = fileIds[i];
      const fetchUrl =
        `${webAppUrl}?action=getFile&sheet=${encodeURIComponent(sheetName)}` +
        `&row=${encodeURIComponent(row)}&token=${encodeURIComponent(token)}` +
        `&fileId=${encodeURIComponent(fileId)}`;

      const fileRes = await fetch(fetchUrl, { redirect: 'follow' });
      const fileJson = await fileRes.json();
      if (!fileJson.ok) {
        throw new Error(`Failed fetching Drive file ${fileId}: ${fileJson.error || 'unknown error'}`);
      }

      const mimeType = fileJson.mimeType || 'application/octet-stream';
      if (
        mimeType.startsWith('image/') ||
        mimeType === 'application/pdf' ||
        mimeType === 'text/plain'
      ) {
        const buffer = Buffer.from(fileJson.base64, 'base64');
        console.log(`  - Uploading ${fileJson.name} (${mimeType}, ${(buffer.length / 1024 / 1024).toFixed(2)} MB) to Gemini Files API...`);
        const fileUri = await uploadToGeminiFilesApi(geminiKey, buffer, mimeType, fileJson.name);
        uploadedParts.push({
          file_data: {
            mime_type: mimeType,
            file_uri: fileUri
          }
        });
      }
    }

    console.log(`[2/4] Streaming ${provider} (${GEMINI_MODEL}, ${GEMINI_THINKING_LEVEL} thinking)...`);
    const promptText = buildBrandedPrompt(studentName, subjectInfo, features, extraNotes);

    let aiResult;
    if (provider === 'claude') {
      // NEXT ITERATION: Add Anthropic Claude API + .HEIC -> JPEG conversion here
      throw new Error('Claude provider is reserved for Iteration 2.');
    } else {
      aiResult = await generateCompleteHtmlWithGemini(geminiKey, promptText, uploadedParts);
    }

    const cleanHtml = addLogoBar(extractAndValidateHtml(aiResult.text));
    const costUsd =
      (aiResult.inputTokens / 1_000_000) * PRICE_INPUT_PER_M +
      (aiResult.outputAndThinkTokens / 1_000_000) * PRICE_OUTPUT_PER_M;

    console.log(
      `[3/4] Verified complete HTML (${cleanHtml.length} chars) | ` +
      `In: ${aiResult.inputTokens} | Out+Think: ${aiResult.outputAndThinkTokens} | ` +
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
      modelUsed: `${GEMINI_MODEL} (${GEMINI_THINKING_LEVEL})`,
      inputTokens: aiResult.inputTokens,
      outputAndThinkTokens: aiResult.outputAndThinkTokens,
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

/**
 * Generates HTML and automatically continues if Gemini hits MAX_TOKENS mid-file.
 */
async function generateCompleteHtmlWithGemini(apiKey, promptText, fileParts) {
  const contents = [{ role: 'user', parts: [{ text: promptText }, ...fileParts] }];
  let combinedText = '';
  let totalInputTokens = 0;
  let totalOutputAndThinkTokens = 0;

  for (let attempt = 0; attempt <= MAX_CONTINUATIONS; attempt++) {
    const thinkingLevel = attempt === 0 ? GEMINI_THINKING_LEVEL : 'MEDIUM';
    if (attempt > 0) {
      console.log(`  -> Output truncated (attempt ${attempt}/${MAX_CONTINUATIONS}). Requesting seamless continuation...`);
    }

    const ask = () => streamGeminiNeon(apiKey, contents, thinkingLevel);
    const res = await ask().catch((err) => {
      if (!err.lost) throw err;
      console.log(`  -> Gemini didn't answer (${err.message}); asking once more`); // Google may charge for a lost request too
      return ask().catch((again) => { throw again.lost ? new Error(`Gemini didn't answer, twice (${again.message}).`) : again; });
    });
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
      contents.push({
        role: 'user',
        parts: [{
          text: 'Your HTML was cut off mid-file. Continue seamlessly from the EXACT next character right after the end of your previous output (do NOT repeat anything already written, do NOT add markdown fences) until the closing </script>, </body>, and </html> tags.'
        }]
      });
    }
  }

  return {
    text: combinedText,
    inputTokens: totalInputTokens,
    outputAndThinkTokens: totalOutputAndThinkTokens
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

function extractAndValidateHtml(text) {
  let html = (text || '').trim();
  const fenced = html.match(/```(?:html)?\s*([\s\S]*?)```/i);
  if (fenced && fenced[1]) html = fenced[1].trim();
  const docStart = html.indexOf('<!DOCTYPE html');
  if (docStart > 0) html = html.slice(docStart);

  const lower = html.toLowerCase();
  if (!lower.includes('<html') || !lower.includes('</html>')) {
    throw new Error('Generated HTML was truncated (missing closing </html> tag).');
  }
  const openScripts = (lower.match(/<script\b/g) || []).length;
  const closeScripts = (lower.match(/<\/script>/g) || []).length;
  if (openScripts !== closeScripts) {
    throw new Error(`Generated HTML has mismatched <script> tags (${openScripts} open vs ${closeScripts} closed).`);
  }
  return html;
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
