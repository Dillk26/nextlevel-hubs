// Builds demo homework pages from the model test's newly written questions, so the two writers
// can be compared in the real student template. Demo pages have no submit URL: nothing is sent.
//   node sat-act/demo/build-demos.mjs [bench results dir]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildPage, loadBrand } from '../build-page.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const resultsRoot = path.join(here, '..', '..', 'bench', 'sat-act', 'results');
const runDir = process.argv[2] || path.join(resultsRoot, fs.readdirSync(resultsRoot).filter((d) => /^\d{4}-/.test(d)).sort()[0]);
const brand = loadBrand();

const DEMOS = [
  { file: 'math-gemini.html', source: 'gen-math.gemini.json', section: 'Math', title: 'Geometry & Trigonometry practice (Gemini version)' },
  { file: 'math-opus.html', source: 'gen-math.opus.json', section: 'Math', title: 'Geometry & Trigonometry practice (Opus version)' },
  { file: 'rw-gemini.html', source: 'gen-rw.gemini.json', section: 'Reading and Writing', title: 'Craft & Structure practice (Gemini version)' },
  { file: 'rw-opus.html', source: 'gen-rw.opus.json', section: 'Reading and Writing', title: 'Craft & Structure practice (Opus version)' },
];

for (const d of DEMOS) {
  const src = path.join(runDir, d.source);
  if (!fs.existsSync(src)) { console.log(`skip ${d.file}: ${d.source} not found`); continue; }
  const html = buildPage({
    brand,
    assignment: {
      id: `demo-${d.file.replace('.html', '')}`,
      title: d.title,
      exam: 'SAT',
      section: d.section,
      studentFirstName: 'Sam',
      tutorFirstName: '',
      note: 'This is a demo built from the model test. Nothing you do here is sent anywhere.',
      submit: {},
    },
    questions: JSON.parse(fs.readFileSync(src, 'utf8')),
  });
  fs.writeFileSync(path.join(here, d.file), html);
  console.log(`built sat-act/demo/${d.file} (${(html.length / 1024).toFixed(0)} KB)`);
}
