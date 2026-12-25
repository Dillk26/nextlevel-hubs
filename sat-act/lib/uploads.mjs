// The files a tutor uploaded with a request: fetched through the Google Sheet's script, made ready for the AI, and
// handed over the way Claude takes them. The SAT/ACT builder and scripts/build_hub.js both use this.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const PREPARE = fileURLToPath(new URL('../tools/prep_images.py', import.meta.url));
const MIME_BY_EXT = { pdf: 'application/pdf', jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', gif: 'image/gif', heic: 'image/heic', heif: 'image/heif', txt: 'text/plain' };

// Photos and PDFs, and text files if the builder takes them. Anything else stops the build, before it has cost anything:
// a page made without one of the files would look finished.
export async function fetchUploads(job, { text = false, log = console.log } = {}) {
  const files = [];
  for (let i = 0; i < job.fileIds.length; i++) {
    const fileId = job.fileIds[i];
    const url = `${job.webAppUrl}?action=getFile&sheet=${encodeURIComponent(job.sheetName)}&row=${encodeURIComponent(job.row)}&token=${encodeURIComponent(job.token)}&fileId=${encodeURIComponent(fileId)}`;
    const res = await fetch(url, { redirect: 'follow' });
    const body = await res.json().catch(() => ({}));
    if (!body.ok) throw new Error(`Could not fetch uploaded file ${i + 1}: ${body.error || `HTTP ${res.status}`}`);
    const buffer = Buffer.from(body.base64, 'base64');
    const ext = String(body.name || '').split('.').pop().toLowerCase();
    const mimeType = (body.mimeType && body.mimeType !== 'application/octet-stream') ? body.mimeType : (MIME_BY_EXT[ext] || 'application/octet-stream');
    const file = { n: i + 1, name: body.name || `upload-${i + 1}`, mimeType, buffer };
    const readable = mimeType === 'application/pdf' || mimeType.startsWith('image/') || (text && mimeType === 'text/plain');
    if (!readable) throw new Error(`The AI can't read "${file.name}". Save it as a PDF or a photo, then send the form again.`);
    log(`  upload ${file.n}: ${file.name} (${mimeType}, ${(buffer.length / 1024).toFixed(0)} KB)`);
    files.push(file);
  }
  // Not before the last download: this takes seconds, and the first download after such a pause can fail.
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'uploads-'));
  for (const file of files) if (file.mimeType !== 'text/plain') prepare(file, dir, log);
  return files;
}

// Photos: rotate, level, convert (HEIC -> JPEG) and size-cap; Claude needs JPEG/PNG. PDFs: level the pages that are photos.
function prepare(file, dir, log) {
  const isPdf = file.mimeType === 'application/pdf';
  const src = path.join(dir, `in-${file.n}`);
  const dst = path.join(dir, `out-${file.n}.${isPdf ? 'pdf' : 'jpg'}`);
  fs.writeFileSync(src, file.buffer);
  try {
    const did = execFileSync('python3', [PREPARE, src, dst], { stdio: ['ignore', 'pipe', 'pipe'] });
    if (!isPdf) file.jpeg = fs.readFileSync(dst);
    else if (fs.existsSync(dst)) file.buffer = fs.readFileSync(dst);
    log(`  upload ${file.n}: ${String(did).trim()}`);
  } catch (err) {
    log(`  could not prepare ${file.name} (${String(err.stderr || err.message).trim().slice(0, 120)}); sending the original`);
  }
}

// An upload the way Claude takes it, or null if Claude can't read it (a photo that couldn't be turned into a JPEG).
export function claudeFileBlock(file) {
  const photo = (type, data) => ({ type: 'image', source: { type: 'base64', media_type: type, data: data.toString('base64') } });
  if (file.mimeType === 'application/pdf') return { type: 'document', source: { type: 'base64', media_type: 'application/pdf', data: file.buffer.toString('base64') } };
  if (file.mimeType === 'text/plain') return { type: 'document', source: { type: 'text', media_type: 'text/plain', data: file.buffer.toString('utf8') } };
  if (file.jpeg) return photo('image/jpeg', file.jpeg);
  if (['image/jpeg', 'image/png', 'image/webp', 'image/gif'].includes(file.mimeType) && file.buffer.length < 5e6) return photo(file.mimeType, file.buffer);
  return null;
}

export const claudeFileBlocks = (files) => files.map(claudeFileBlock).filter(Boolean);
