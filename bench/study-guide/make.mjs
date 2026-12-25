// Draws the made-up exam review from packet.mjs into packet/: a printed PDF and three phone photos.
//   node make.mjs [a handwriting font (woff2) for the student's answers]
// It needs Playwright, and Python with numpy, opencv and pillow. The files are saved in the repository, so a test run doesn't.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { units, curve, lab, quiz, vocabulary } from './packet.mjs';

const { chromium } = createRequire(import.meta.url)('playwright');
const here = import.meta.dirname;
const out = path.join(here, 'packet');
const font = process.argv[2] && fs.readFileSync(process.argv[2]).toString('base64');

const css = `${font ? `@font-face { font-family: Hand; src: url(data:font/woff2;base64,${font}); }` : ''}
  @page { size: Letter; margin: 0.7in; }
  body { font: 11.5pt/1.45 'Liberation Serif', Georgia, serif; color: #111; margin: 0; }
  h1 { font-size: 19pt; margin: 0 0 4pt; } h2 { font-size: 14pt; margin: 18pt 0 6pt; border-bottom: 1.5pt solid #111; }
  .name { float: right; font-size: 11pt; } .notes { border: 1pt solid #888; background: #f3f3f3; padding: 6pt 10pt; } .notes p { margin: 2pt 0; }
  ol { padding-left: 22pt; } li { margin: 0 0 22pt; break-inside: avoid; } .sheet li { margin-bottom: 20pt; }
  .notes { break-inside: avoid; } h2 { break-after: avoid; }
  .hand { font: 22pt/1 Hand, 'Comic Sans MS', cursive; color: #1b3a8f; } .red { color: #c22; } .words { columns: 3; line-height: 3.1; }`;
const page = (inner, sheet) => `<!DOCTYPE html><meta charset="utf-8"><style>${css}${sheet ? 'body { padding: 0.7in; }' : ''}</style><body class="${sheet ? 'sheet' : ''}"><span class="name">Name: ${sheet ? '<span class="hand">Sam</span>' : '____________________'}</span>${inner}`;
const box = (notes) => `<div class="notes">${notes.map((note) => `<p>${note}</p>`).join('')}</div>`;

let n = 0;
const review = page(`<h1>Chemistry Fall Final Review</h1><p>Show your work. Include units and the right number of significant figures.</p>${units.map((u) => {
  const first = n + 1;
  n += u.questions.length;
  return `<h2>${u.title}</h2>${box(u.notes)}<ol start="${first}">${u.questions.map(([question]) => `<li>${question}</li>`).join('')}</ol>`;
}).join('')}`);

function graph() {
  const [x, y] = [(minute) => 60 + minute * 20, (temperature) => 330 - (temperature + 30) * 2];
  const lines = [];
  for (let m = 0; m <= 28; m++) lines.push(`<path d="M${x(m)} ${y(-30)}V${y(120)}" stroke="${m % 2 ? '#ddd' : '#aaa'}"/>${m % 2 ? '' : `<text x="${x(m)}" y="${y(-30) + 18}" text-anchor="middle">${m}</text>`}`);
  for (let t = -30; t <= 120; t += 15) lines.push(`<path d="M${x(0)} ${y(t)}H${x(28)}" stroke="#aaa"/><text x="${x(0) - 8}" y="${y(t) + 4}" text-anchor="end">${t}</text>`);
  return `<svg viewBox="0 0 640 375" width="100%" font-family="Liberation Sans" font-size="12">${lines.join('')}<polyline points="${curve.map(([m, t]) => `${x(m)},${y(t)}`).join(' ')}" fill="none" stroke="#111" stroke-width="2.5"/><text x="340" y="370" text-anchor="middle">Time (minutes)</text><text transform="translate(16 180) rotate(-90)" text-anchor="middle">Temperature (°C)</text></svg>`;
}

const sheets = {
  vocabulary: `<h1>Vocabulary for the final</h1><p>Know all 30 words. Expect about 10 of them on the test.</p><ol class="words">${vocabulary.map((word) => `<li style="margin:0">${word}</li>`).join('')}</ol>`,
  lab: `<h1>${lab.title}</h1>${box(lab.notes)}<br>${graph()}<ol>${lab.questions.map(([question]) => `<li>${question}</li>`).join('')}</ol>`,
  quiz: `<h1>${quiz.title} <span class="hand red">&nbsp; ${quiz.questions.filter(([, right, own]) => right === own).length}/${quiz.questions.length}</span></h1><ol>${quiz.questions.map(([question, right, own]) => `<li>${question}<br><br><span class="hand">${own}</span> <span class="hand red">&nbsp;${right === own ? '✓' : '✗'}</span></li>`).join('')}</ol>`,
};

fs.mkdirSync(out, { recursive: true });
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'packet-'));
const browser = await chromium.launch();
const tab = await browser.newPage({ viewport: { width: 816, height: 1056 }, deviceScaleFactor: 1700 / 816 });
await tab.setContent(review);
await tab.pdf({ path: path.join(out, 'review.pdf'), preferCSSPageSize: true, printBackground: true });
for (const [name, inner] of Object.entries(sheets)) {
  await tab.setContent(page(inner, true));
  await tab.evaluate(() => document.fonts.ready);
  if (await tab.evaluate(() => document.documentElement.scrollHeight) > 1056) throw new Error(`${name} is longer than a page`);
  await tab.screenshot({ path: path.join(temp, `${name}.png`) });
}
await browser.close();

// Each sheet as a phone sees it: a little tilted, with a shadow
execFileSync('python3', ['-c', `
import sys, cv2
sys.path.insert(0, ${JSON.stringify(path.join(here, '../photos'))})
import sim
for name, how in {'vocabulary': dict(pitch=5, yaw=3, roll=-1.5, seed=3), 'lab': dict(pitch=6, yaw=-4, roll=2, seed=8), 'quiz': dict(pitch=-4, yaw=4, roll=1.2, seed=15)}.items():
    photo, _ = sim.photo_of(cv2.imread(f'{sys.argv[1]}/{name}.png'), fill=.9, light=.3, blur=.8, noise=4, **how)
    cv2.imwrite(f'{sys.argv[2]}/{name}.jpg', photo, [cv2.IMWRITE_JPEG_QUALITY, 85])
`, temp, out], { stdio: 'inherit' });
console.log(fs.readdirSync(out).map((file) => `${file} ${Math.round(fs.statSync(path.join(out, file)).size / 1024)} KB`).join(', '));
