#!/usr/bin/env node
// Builds the two team pages on the GitHub Pages site from sat-act/site/site-data.json:
//   start/index.html   one button per request form
//   demos/index.html   SAT/ACT homework samples, the Gemini vs Claude test and the subject study hubs
//
//   node sat-act/site/build-site.mjs [--out <site root>]        (default: the repository root)
//
// The comparison page (demos/ai-comparison/index.html) comes from the model-test results:
//   node sat-act/showcase/build-showcase.mjs bench/sat-act/results/2026-12-19-03-56-15 bench/sat-act/results/2026-12-20-02-11-08 bench/sat-act/results/2026-12-20-02-29-57 \
//     --page sat-act/site/ai-comparison-page.json --notes sat-act/site/ai-comparison-notes.json --out demos/ai-comparison/index.html
// Sample thumbnails live in demos/img/<slug>.jpg (screenshots of each page's first question).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const argv = process.argv.slice(2);
const outIdx = argv.indexOf('--out');
const root = outIdx > -1 ? path.resolve(argv[outIdx + 1]) : path.resolve(here, '..', '..');
const data = JSON.parse(fs.readFileSync(path.join(here, 'site-data.json'), 'utf8'));

// Safe inside <script type="application/json">.
const json = (v) => JSON.stringify(v).replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');

function fill(templateName, slot, value, outFile) {
  const template = fs.readFileSync(path.join(here, templateName), 'utf8');
  const parts = template.split(slot);
  if (parts.length !== 2) throw new Error(`${templateName} must contain ${slot} exactly once`);
  const file = path.join(root, outFile);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, parts[0] + json(value) + parts[1]);
  console.log(`built ${outFile}`);
}

fill('start-template.html', '__START_JSON__', data.forms, 'start/index.html');
fill('demos-template.html', '__DEMOS_JSON__', { samples: data.samples, comparison: data.comparison, hubs: data.hubs }, 'demos/index.html');

const missing = data.samples.filter((s) => !fs.existsSync(path.join(root, 'demos', 'img', `${s.slug}.jpg`))).map((s) => s.slug);
if (missing.length) console.log(`note: no thumbnail yet for ${missing.join(', ')} (demos/img/<slug>.jpg)`);
