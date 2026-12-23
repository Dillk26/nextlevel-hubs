#!/usr/bin/env node
// A sample homework page in the company's look. cloud/company.mjs asks for one after every change: it shows the logo and
// colors, and it proves that the whole chain works. It uses no AI, so it costs nothing.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { buildPage, loadBrand } from '../sat-act/build-page.mjs';

const { job } = JSON.parse(fs.readFileSync(process.env.GITHUB_EVENT_PATH, 'utf8')).client_payload;
for (const key of ['GEMINI_API_KEY', 'ANTHROPIC_API_KEY']) if (!process.env[key]) throw new Error(`${key} did not reach the build job.`);

// The same photo tool the homework builder runs on uploads, with an iPhone photo and with a PDF that has a photo in it.
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sample-'));
execFileSync('python3', ['-c', "import sys, pillow_heif; from PIL import Image; pillow_heif.register_heif_opener(); photo = Image.new('RGB', (64, 48)); photo.save(sys.argv[1] + '/photo.heic', 'HEIF'); photo.save(sys.argv[1] + '/photo.pdf')", dir]);
for (const [from, to] of [['photo.heic', 'level.jpg'], ['photo.pdf', 'level.pdf']]) {
  const said = execFileSync('python3', ['sat-act/tools/prep_images.py', `${dir}/${from}`, `${dir}/${to}`], { encoding: 'utf8' });
  if (said.includes('not levelled')) throw new Error(`Photos can't be levelled here: ${said.trim()}`);
}

const questions = [
  {
    id: 'sample-1', section: 'Math', domain: 'Algebra', skill: 'Linear equations in one variable', difficulty: 'Easy', type: 'grid_in',
    stem: 'If \\(3x + 7 = 28\\), what is the value of \\(x\\)?', answer: '7', accept: ['7'],
    steps: ['Subtract \\(7\\) from both sides: \\(3x = 21\\).', 'Divide both sides by \\(3\\): \\(x = 7\\).'],
    commonMistake: 'Adding \\(7\\) to both sides instead of subtracting it.',
  },
  {
    id: 'sample-2', section: 'Math', domain: 'Geometry and Trigonometry', skill: 'Right triangles', difficulty: 'Medium', type: 'multiple_choice',
    stem: 'The figure shows a right triangle with legs of length \\(6\\) and \\(8\\). What is the length of its longest side?', choices: ['\\(7\\)', '\\(10\\)', '\\(14\\)', '\\(48\\)'], answer: 'B',
    steps: ['By the Pythagorean theorem, \\(c^2 = 6^2 + 8^2 = 36 + 64 = 100\\).', 'Take the square root: \\(c = 10\\). The correct choice is B.'],
    whyWrong: [{ choice: 'A', reason: 'This is the average of the two legs.' }, { choice: 'C', reason: 'This adds the two legs.' }, { choice: 'D', reason: 'This multiplies the two legs.' }],
    commonMistake: 'Adding the legs instead of adding their squares.',
    figure: { needed: true, svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 180"><path d="M40 20V148H210Z" fill="none" stroke="#111" stroke-width="2"/><path d="M40 134H54V148" fill="none" stroke="#111"/><text x="22" y="90" font-size="16">6</text><text x="118" y="168" font-size="16">8</text></svg>' },
  },
  {
    id: 'sample-3', section: 'Math', domain: 'Problem-Solving and Data Analysis', skill: 'Percentages', difficulty: 'Easy', type: 'multiple_choice',
    stem: 'A jacket that costs 45 dollars is on sale for \\(20\\%\\) off. What is the sale price, in dollars?', choices: ['\\(9\\)', '\\(25\\)', '\\(36\\)', '\\(54\\)'], answer: 'C',
    steps: ['The discount is \\(0.20 \\times 45 = 9\\) dollars.', 'Subtract it from the price: \\(45 - 9 = 36\\). The correct choice is C.'],
    whyWrong: [{ choice: 'A', reason: 'This is the discount, not the sale price.' }, { choice: 'B', reason: 'This takes off 20 dollars instead of 20 percent.' }, { choice: 'D', reason: 'This adds the discount instead of subtracting it.' }],
    commonMistake: 'Stopping at the discount instead of the sale price.',
  },
];
const page = `hw/${job.slug}/index.html`;
fs.mkdirSync(path.dirname(page), { recursive: true });
fs.writeFileSync(page, buildPage({
  brand: loadBrand(process.env.BRAND_FILE),
  assignment: { id: `sample-${Number(job.number)}`, title: 'Sample homework', exam: 'SAT', section: 'Math', studentFirstName: 'Sam', tutorFirstName: 'Alex', note: 'This is a sample page. Nothing you do here is sent to anyone.' },
  questions,
}));
fs.writeFileSync('.build_result.json', JSON.stringify({ ok: true, liveUrl: `${job.siteBase}/hw/${job.slug}/` }));
