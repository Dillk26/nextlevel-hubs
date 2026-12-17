/**
 * NEXT LEVEL STUDY HUBS — GITHUB ACTIONS WORKER (scripts/build_hub.js)
 * Zero npm dependencies (uses Node built-in https + fetch + fs).
 *
 * Runs inside GitHub Actions (no 6-min Apps Script timeout, no 5-min undici fetch timeout!):
 *   1. Privately fetches uploaded Drive photos/PDFs from TesterCode.js Web App
 *   2. Uploads files via Gemini Files API (avoids 20 MB inline limit on 8-10+ photos)
 *   3. Streams Gemini 4 Neon (HIGH thinking) via :streamGenerateContent?alt=sse over
 *      native Node `https` (zero timeout cap, live chunk logging, exact token usage)
 *   4. Saves HTML to drafts/<slug>/index.html for GitHub Pages
 *   5. Posts exact tokens, $ cost & build time back to Google Sheets + triggers Review Email
 */

const fs = require('fs');
const path = require('path');
const https = require('https');

const GEMINI_MODEL = 'gemini-4-neon';
const GEMINI_THINKING_LEVEL = 'HIGH';
const PRICE_INPUT_PER_M = 3.00;   // $3.00 / 1M input tokens
const PRICE_OUTPUT_PER_M = 15.00; // $15.00 / 1M output + thinking tokens

async function main() {
  const startTime = Date.now();
  const payloadRaw = process.env.CLIENT_PAYLOAD || '{}';
  const parsedPayload = JSON.parse(payloadRaw);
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
      aiResult = await streamGeminiNeon(geminiKey, promptText, uploadedParts);
    }

    const cleanHtml = extractCleanHtml(aiResult.text);
    const costUsd =
      (aiResult.inputTokens / 1_000_000) * PRICE_INPUT_PER_M +
      (aiResult.outputAndThinkTokens / 1_000_000) * PRICE_OUTPUT_PER_M;

    console.log(
      `[3/4] Generated ${cleanHtml.length} chars | ` +
      `In: ${aiResult.inputTokens} | Out+Think: ${aiResult.outputAndThinkTokens} | ` +
      `Cost: $${costUsd.toFixed(2)}`
    );

    // Write index.html into drafts/<slug>/index.html (GitHub Actions commits & pushes)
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

    // Pass metadata to GitHub Actions step output so callback runs AFTER git push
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
    const detailedErr = err && err.cause ? `${err.message} (${err.cause.code || err.cause.message || err.cause})` : (err.message || String(err));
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
function streamGeminiNeon(apiKey, promptText, fileParts) {
  return new Promise((resolve, reject) => {
    const endpoint = `/v1beta/models/${GEMINI_MODEL}:streamGenerateContent?alt=sse&key=${encodeURIComponent(apiKey)}`;
    const bodyStr = JSON.stringify({
      contents: [{ parts: [{ text: promptText }, ...fileParts] }],
      generationConfig: {
        maxOutputTokens: 65536,
        thinkingConfig: {
          thinkingLevel: GEMINI_THINKING_LEVEL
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
                console.log(`  ...streaming chunk #${chunkCount} (${textChunks.join('').length} HTML chars so far)`);
              }
              if (parsed.usageMetadata) {
                lastUsage = parsed.usageMetadata;
              }
              const parts = parsed.candidates &&
                parsed.candidates[0] &&
                parsed.candidates[0].content &&
                parsed.candidates[0].content.parts;
              if (Array.isArray(parts)) {
                for (const p of parts) {
                  if (!p.thought && p.text) {
                    textChunks.push(p.text);
                  }
                }
              }
            } catch (_) {
              // Ignore partial SSE JSON lines; handled on next chunk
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

          resolve({
            text: fullText,
            inputTokens,
            outputAndThinkTokens
          });
        });

        res.on('error', (err) => reject(err));
      }
    );

    // Disable socket idle timeout so long HIGH-thinking runs never abort
    req.setTimeout(0);
    req.on('error', (err) => reject(err));
    req.write(bodyStr);
    req.end();
  });
}

function buildBrandedPrompt(studentName, subjectInfo, features, extraNotes) {
  return [
    `${studentName} has a ${subjectInfo}.`,
    `Use ALL attached study guides, worksheets, notes, diagrams, and photos to build a complete, interactive, single-file HTML Study Hub tailored specifically for ${studentName}.`,
    ``,
    `NEXT LEVEL EDUCATION BRANDING REQUIREMENTS:`,
    `- Top branded header bar with "NEXT LEVEL EDUCATION" badge (deep navy #0f172a to royal blue #1e3a8a gradient, warm gold #f59e0b accent) and "${studentName}'s Study Hub — ${subjectInfo}".`,
    `- Clean modern UI with high contrast, crisp typography, mobile-first responsiveness (works great on iPhone and laptops), and a subtle footer: "Built by Next Level Education • nextleveleducate.com".`,
    ``,
    `REQUIRED STUDY HUB FEATURES:`,
    `- ${features}`,
    `- Include clean inline SVG diagrams/visuals where helpful (never use broken external image URLs).`,
    `- Include a "Step-by-Step Walkthrough" mode that covers the uploaded questions/topics one by one, letting ${studentName} enter or pick an answer before revealing a clear step-by-step explanation.`,
    `- Include interactive practice tests by topic AND a full practice exam with instant grading, score tracking, and explanations for every question.`,
    `- Save progress in localStorage with a clean Reset Progress button.`,
    extraNotes ? `\nADDITIONAL TUTOR INSTRUCTIONS:\n${extraNotes}` : '',
    ``,
    `CRITICAL OUTPUT RULES:`,
    `- Return ONLY raw, complete, self-contained HTML starting with <!DOCTYPE html> and ending with </html>.`,
    `- Do NOT include markdown fences or prose before/after the HTML.`,
    `- Embed all CSS and JavaScript inline (Tailwind CDN is allowed).`
  ].join('\n');
}

function extractCleanHtml(text) {
  let html = (text || '').trim();
  const fenced = html.match(/```(?:html)?\s*([\s\S]*?)```/i);
  if (fenced && fenced[1]) html = fenced[1].trim();
  const docStart = html.indexOf('<!DOCTYPE html');
  if (docStart > 0) html = html.slice(docStart);
  if (!html.toLowerCase().includes('<html')) {
    throw new Error('Generated output did not contain valid HTML.');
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
