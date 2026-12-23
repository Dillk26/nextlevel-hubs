#!/usr/bin/env node
// The page cloud/setup.sh makes to prove that a new setup works from end to end. It uses no AI, so it costs nothing.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const { job } = JSON.parse(fs.readFileSync(process.env.GITHUB_EVENT_PATH, 'utf8')).client_payload;
for (const key of ['GEMINI_API_KEY', 'ANTHROPIC_API_KEY']) if (!process.env[key]) throw new Error(`${key} did not reach the build job.`);

// The same photo tool the homework builder runs on uploads.
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'check-'));
execFileSync('python3', ['-c', "import sys, pillow_heif; from PIL import Image; pillow_heif.register_heif_opener(); Image.new('RGB', (64, 48)).save(sys.argv[1], 'HEIF')", `${dir}/photo.heic`]);
execFileSync('python3', ['sat-act/tools/prep_images.py', `${dir}/photo.heic`, `${dir}/photo.jpg`]);

const page = `hw/${job.slug}/index.html`;
fs.mkdirSync(path.dirname(page), { recursive: true });
fs.writeFileSync(page, `<!DOCTYPE html><html lang="en"><meta charset="utf-8"><title>Setup check</title><p>The builder works. Check ${Number(job.number)}.</p></html>`);
fs.writeFileSync('.build_result.json', JSON.stringify({ ok: true, liveUrl: `${job.siteBase}/hw/${job.slug}/` }));
