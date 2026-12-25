// Draws the made-up exam review from packet.mjs into packet/: 12 printed pages as a PDF, and 8 pages as phone photos.
//   node make.mjs <a handwriting font (woff2)>
// It needs Playwright, and Python with numpy, opencv and pillow. The files are saved in the repository, so a test run doesn't.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { units, drawn, lab, quizzes, vocabulary, notes } from './packet.mjs';

const { chromium } = createRequire(import.meta.url)('playwright');
const here = import.meta.dirname;
const out = path.join(here, 'packet');
const font = fs.readFileSync(process.argv[2]).toString('base64');

const css = `@font-face { font-family: Hand; src: url(data:font/woff2;base64,${font}); }
  @page { size: Letter; margin: 0.7in; }
  body { font: 11.5pt/1.45 'Liberation Serif', Georgia, serif; color: #111; margin: 0; }
  h1 { font-size: 19pt; margin: 0 0 4pt; } h2 { font-size: 14pt; margin: 18pt 0 6pt; border-bottom: 1.5pt solid #111; break-after: avoid; } h2.new { break-before: page; margin-top: 0; }
  .name { float: right; font-size: 11pt; } .notes { border: 1pt solid #888; background: #f3f3f3; padding: 6pt 10pt; break-inside: avoid; } .notes p { margin: 2pt 0; }
  ol { padding-left: 22pt; } li { margin: 0 0 var(--space, 20pt); break-inside: avoid; } svg { display: block; margin: 4pt 0 6pt; }
  .hand { font: 22pt/1 Hand; color: #1b3a8f; } .red { color: #c22; } .words { columns: 3; line-height: 3.1; } .words li { margin: 0; }
  .lined { font: 25px/36px Hand; color: #1b3a8f; background: repeating-linear-gradient(#fff 0 35px, #b9cdea 35px 36px); box-sizing: border-box; height: 1056px; padding: 36px 40px 0 90px; border-left: 0; position: relative; }
  .lined::before { content: ''; position: absolute; left: 72px; top: 0; bottom: 0; border-left: 2px solid #e59a9a; }
  .lined h3 { font: 700 38px/36px Hand; margin: 0 0 36px; text-decoration: underline; } .lined p { margin: 0 0 0; } .lined b { color: #c22; } .lined svg { margin: 0; }`;

// ---------- drawings
const svg = (width, height, inner, size = 12) => `<svg viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" font-family="Liberation Sans" font-size="${size}">${inner}</svg>`;
const label = (x, y, words, more = '') => `<text x="${x}" y="${y}" text-anchor="middle" ${more}>${words}</text>`;
const dot = (x, y, r, fill = '#fff') => `<circle cx="${x}" cy="${y}" r="${r}" fill="${fill}" stroke="#111" stroke-width="1.3"/>`;

function graph({ width, height, xs, ys, xName, yName, line, light = 0, inside = '' }) {
  const [left, bottom] = [56, height - 40];
  const x = (v) => left + ((v - xs[0]) / (xs.at(-1) - xs[0])) * (width - left - 14); // a scale of texts has no numbers under it
  const y = (v) => bottom - ((v - ys[0]) / (ys.at(-1) - ys[0])) * (bottom - 12);
  const lines = [];
  for (const v of light ? Array.from({ length: Math.round((xs.at(-1) - xs[0]) / light) + 1 }, (_, i) => xs[0] + i * light) : []) lines.push(`<path d="M${x(v)} ${bottom}V12" stroke="#ddd"/>`);
  for (const v of xs) lines.push(`<path d="M${x(v)} ${bottom}V12" stroke="#aaa"/>${typeof v === 'number' ? label(x(v), bottom + 16, v) : ''}`);
  for (const v of ys) lines.push(`<path d="M${left} ${y(v)}H${width - 14}" stroke="#aaa"/><text x="${left - 7}" y="${y(v) + 4}" text-anchor="end">${v}</text>`);
  const points = line.map(([a, b]) => `${x(a).toFixed(1)},${y(b).toFixed(1)}`).join(' ');
  return svg(width, height, `${lines.join('')}<polyline points="${points}" fill="none" stroke="#111" stroke-width="2.4"/>${label((left + width) / 2, height - 6, xName)}<text transform="translate(14 ${bottom / 2 + 6}) rotate(-90)" text-anchor="middle">${yName}</text>${inside}`);
}
const steps = (from, to, by) => Array.from({ length: Math.round((to - from) / by) + 1 }, (_, i) => from + i * by);
// A smooth line through points (Catmull-Rom), as a list of short pieces
function smooth(points) {
  const at = (i) => points[Math.max(0, Math.min(points.length - 1, i))];
  return points.slice(0, -1).flatMap((_, i) => steps(0, 0.95, 0.05).map((t) => [0, 1].map((k) => {
    const [a, b, c, d] = [at(i - 1)[k], at(i)[k], at(i + 1)[k], at(i + 2)[k]];
    return k === 0 ? b + (c - b) * t : 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3);
  }))).concat([points.at(-1)]);
}

const drawings = {
  cylinder() {
    const { from, to, volume } = drawn.cylinder;
    const y = (v) => 214 - (v - from) * 18;
    const marks = steps(from, to, 1).map((v) => `<path d="M60 ${y(v)}h${v % 5 ? 16 : 30}" stroke="#111"/>${v % 5 ? '' : `<text x="50" y="${y(v) + 4}" text-anchor="end">${v}</text>`}`).join('');
    const surface = `M60 ${y(volume) - 7}Q105 ${y(volume) + 7} 150 ${y(volume) - 7}`;
    return svg(230, 250, `<path d="${surface}V240H60Z" fill="#cfcfcf"/><path d="${surface}" fill="none" stroke="#111" stroke-width="1.6"/><path d="M60 14V240H150V14" fill="none" stroke="#111" stroke-width="2"/>${marks}<text x="166" y="24">mL</text>`, 13);
  },
  boxes() {
    const particles = {
      gas: [[18, 22], [70, 14], [104, 48], [44, 58], [84, 92], [20, 100], [58, 110]],
      solid: steps(0, 3, 1).flatMap((row) => steps(0, 5, 1).map((column) => [18 + column * 17, 111 - row * 17])),
      liquid: [[12, 111], [30, 113], [48, 109], [67, 113], [86, 110], [106, 112], [20, 93], [39, 95], [58, 91], [76, 94], [97, 92], [13, 76], [47, 76], [66, 74], [88, 75]],
    };
    return svg(440, 160, Object.entries(drawn.boxes).map(([name, state], i) => `<g transform="translate(${10 + i * 145} 8)"><rect width="118" height="122" fill="none" stroke="#111" stroke-width="2"/>${particles[state].map(([x, y]) => dot(x, y, 8, '#bbb')).join('')}${label(59, 144, name, 'font-weight="700" font-size="15"')}</g>`).join(''));
  },
  atom() {
    const { protons, neutrons, shells } = drawn.atom;
    const rings = shells.map((count, s) => {
      const r = 42 + s * 26;
      return `<circle cx="130" cy="112" r="${r}" fill="none" stroke="#777"/>${steps(0, count - 1, 1).map((i) => dot(130 + r * Math.cos((i / count) * 2 * Math.PI - 1.2), 112 + r * Math.sin((i / count) * 2 * Math.PI - 1.2), 5, '#111')).join('')}`;
    }).join('');
    return svg(380, 224, `${rings}${dot(130, 112, 27, '#ddd')}${label(130, 108, `${protons} p⁺`)}${label(130, 124, `${neutrons} n⁰`)}${dot(262, 40, 5, '#111')}<text x="276" y="44">= electron</text>`);
  },
  groups() {
    const size = 21;
    const group = (row, column) => (column === 0 && row > 0 ? 'A' : column > 1 && column < 12 && row > 2 ? 'B' : column === 16 && row > 0 ? 'C' : column === 17 ? 'D' : '');
    const there = (row, column) => (row === 0 ? column === 0 || column === 17 : row < 3 ? column < 2 || column > 11 : true);
    const shade = { A: '#9a9a9a', B: '#dcdcdc', C: '#bdbdbd', D: '#7d7d7d', '': '#fff' };
    const cells = steps(0, 6, 1).flatMap((row) => steps(0, 17, 1).filter((column) => there(row, column)).map((column) => `<rect x="${10 + column * size}" y="${10 + row * size}" width="${size}" height="${size}" fill="${shade[group(row, column)]}" stroke="#333"/>`));
    const big = [['A', 0, 4], ['B', 7, 5], ['C', 16, 4], ['D', 17, 4]].map(([letter, column, row]) => label(10 + (column + 0.5) * size, 10 + row * size, letter, `font-size="21" font-weight="700" stroke="#fff" stroke-width="4" paint-order="stroke"`));
    return svg(400, 168, cells.join('') + big.join(''));
  },
  lewis: () => svg(200, 60, `<g font-size="26">${label(30, 40, 'H')}${label(95, 40, 'O')}${label(160, 40, 'H')}</g><path d="M44 31H78M112 31H146" stroke="#111" stroke-width="2.5"/>`),
  shapes() {
    const bond = (x1, y1, x2, y2, width = 5) => `<path d="M${x1} ${y1}L${x2} ${y2}" stroke="#555" stroke-width="${width}"/>`;
    const atom = (x, y, r, fill, letter, ink = '#111') => dot(x, y, r, fill) + label(x, y + 5, letter, `fill="${ink}" font-size="14"`);
    const carbon = `${bond(28, 42, 80, 42)}${bond(28, 52, 80, 52)}${bond(80, 42, 132, 42)}${bond(80, 52, 132, 52)}${atom(28, 47, 17, '#ddd', 'O')}${atom(80, 47, 17, '#444', 'C', '#fff')}${atom(132, 47, 17, '#ddd', 'O')}${label(80, 130, 'CO₂', 'font-size="15"')}`;
    const water = `${bond(60, 30, 24, 76)}${bond(60, 30, 96, 76)}${atom(60, 30, 18, '#ddd', 'O')}${atom(24, 76, 13, '#fff', 'H')}${atom(96, 76, 13, '#fff', 'H')}${label(60, 130, 'H₂O', 'font-size="15"')}`;
    const methane = `${bond(70, 50, 70, 14)}${bond(70, 50, 26, 72)}<path d="M70 50L88 98L102 92Z" fill="#111"/><path d="M70 50L122 66" stroke="#555" stroke-width="7" stroke-dasharray="2.5 3"/>${atom(70, 50, 17, '#444', 'C', '#fff')}${atom(70, 14, 13, '#fff', 'H')}${atom(24, 74, 13, '#fff', 'H')}${atom(98, 98, 13, '#fff', 'H')}${atom(124, 66, 13, '#fff', 'H')}${label(70, 130, 'CH₄', 'font-size="15"')}`;
    return svg(520, 140, `<g transform="translate(4 0)">${carbon}</g><g transform="translate(200 0)">${water}</g><g transform="translate(350 0)">${methane}</g>`);
  },
  mixture() {
    const places = [[40, 40], [95, 92], [150, 36], [210, 95], [262, 42], [54, 124], [135, 130], [285, 120]];
    const { hydrogen, oxygen } = drawn.mixture;
    const heavy = [2, 5]; // which places hold oxygen
    if (hydrogen + oxygen !== places.length || oxygen !== heavy.length) throw new Error('the box has other places');
    return svg(460, 170, `<rect x="8" y="8" width="312" height="150" fill="none" stroke="#111" stroke-width="2"/>${places.map(([x, y], i) => (heavy.includes(i) ? dot(x - 11, y, 13, '#888') + dot(x + 11, y, 13, '#888') : dot(x - 7, y, 8) + dot(x + 7, y, 8))).join('')}${dot(350, 50, 8)}${dot(364, 50, 8)}<text x="384" y="55">= H₂</text>${dot(348, 92, 13, '#888')}${dot(370, 92, 13, '#888')}<text x="392" y="97">= O₂</text>`, 13);
  },
  gas: () => graph({ width: 380, height: 236, xs: steps(0, 6, 1), ys: steps(0, 12, 2), xName: 'Pressure (atm)', yName: 'Volume (L)', line: steps(1, 6, 0.1).map((p) => [p, drawn.gas.constant / p]) }),
  salt: () => graph({ width: 400, height: 236, xs: steps(0, 60, 10), ys: steps(0, 120, 20), xName: 'Temperature (°C)', yName: 'Grams of salt K in 100 g of water', line: smooth(drawn.salt) }),
  energy() {
    const { reactants, peak, products } = drawn.energy;
    const bend = (from, to) => steps(0, 1, 0.04).map((t) => from + (to - from) * (1 - Math.cos(Math.PI * t)) / 2);
    const line = [[0, reactants], [1.5, reactants], ...bend(reactants, peak).map((v, i) => [1.5 + i * 0.1, v]), ...bend(peak, products).map((v, i) => [4 + i * 0.1, v]), [8, products]];
    return graph({ width: 400, height: 236, xs: ['0', '8'], ys: steps(0, 120, 20), xName: 'Reaction progress', yName: 'Energy (kJ)', line, inside: '<text x="66" y="132">reactants</text><text x="326" y="160">products</text>' });
  },
  decay: () => graph({ width: 400, height: 236, xs: steps(0, 24, 6), ys: steps(0, 80, 10), light: 2, xName: 'Time (days)', yName: 'Grams of isotope Q', line: steps(0, 24, 0.5).map((t) => [t, drawn.decay.start / 2 ** (t / drawn.decay.halfLife)]) }),
};

// ---------- the printed review
const page = (inner, sheet) => `<!DOCTYPE html><meta charset="utf-8"><style>${css}${sheet ? 'body { padding: 0.7in; }' : ''}</style><body><span class="name">Name: ${sheet ? '<span class="hand">Sam</span>' : '____________________'}</span>${inner}`;
const box = (lines) => `<div class="notes">${lines.map((line) => `<p>${line}</p>`).join('')}</div>`;
let n = 0;
const review = page(`<h1>Chemistry Fall Final Review</h1><p>Show your work. Include units and the right number of significant figures.</p>${units.map((u, i) => {
  const first = n + 1;
  n += u.questions.length;
  return `<h2 class="${i ? 'new' : ''}">${u.title}</h2>${box(u.notes)}<ol start="${first}" style="--space: ${i < 4 ? 58 : 13}pt">${u.questions.map(([question, , drawing]) => `<li>${drawing ? drawings[drawing]() : ''}${question}</li>`).join('')}</ol>`;
}).join('')}`);

// ---------- the sheets that become photos
const hand = (words) => words.replace(/[₀-₉]+/g, (small) => `<sub>${[...small].map((c) => '₀₁₂₃₄₅₆₇₈₉'.indexOf(c)).join('')}</sub>`);
const ink = (width, height, inner) => `<svg viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" font-family="Hand" font-size="24" fill="#1b3a8f"><filter id="w"><feTurbulence baseFrequency=".015" numOctaves="2" seed="4"/><feDisplacementMap in="SourceGraphic" scale="5"/></filter><g fill="none" stroke="#1b3a8f" stroke-width="2.4" filter="url(#w)">${inner.lines}</g>${inner.words}</svg>`;
const { bread, cheese } = notes.sandwich;
const sandwiches = Math.min(Math.floor(bread / 2), cheese);
const classNotes = [
  `<h3>Mole map</h3>${ink(640, 324, {
    lines: `<ellipse cx="320" cy="196" rx="74" ry="42"/><ellipse cx="78" cy="196" rx="70" ry="42"/><ellipse cx="560" cy="196" rx="72" ry="42"/><ellipse cx="320" cy="42" rx="98" ry="36"/><path d="M152 184H240m-12 -8l12 8l-12 8M240 212H152m12 -8l-12 8l12 8M398 184H482m-12 -8l12 8l-12 8M482 212H398m12 -8l-12 8l12 8M306 82V150m-8 -12l8 12l8 -12M338 150V82m-8 12l8 -12l8 12"/>`,
    words: `<g text-anchor="middle" font-size="27"><text x="320" y="204">MOLES</text><text x="78" y="204">grams</text><text x="560" y="204">particles</text><text x="320" y="50">liters of gas (STP)</text></g><g text-anchor="middle" font-size="21"><text x="196" y="172">÷ molar mass</text><text x="196" y="242">x molar mass</text><text x="440" y="172">x 6.02x10²³</text><text x="440" y="242">÷ 6.02x10²³</text><text x="264" y="124">÷ 22.4</text><text x="378" y="124">x 22.4</text></g>`,
  })}<p>Everything goes through <b>MOLES!</b></p><p>&nbsp;</p><p><b>Limiting reactant</b> = runs out first = makes LESS product</p><p>Grilled cheese: 2 bread + 1 cheese = 1 sandwich</p><p>I have ${bread} bread and ${cheese} cheese: only ${sandwiches} sandwiches</p><p>cheese is limiting, ${bread - 2 * sandwiches} bread left over</p><p>&nbsp;</p><p><b>% yield</b> = what I got ÷ what I should get x 100</p><p>(never more than 100!)</p>`,
  `<h3>Gases + naming</h3><p><b>Boyle:</b> squeeze a syringe: P goes up, V goes down</p><p><b>Charles:</b> balloon in the sun: T goes up, V goes up</p><p><b>ALWAYS KELVIN!!</b> (+273)</p><p>&nbsp;</p><p>Diatomic (come in pairs): <b>${notes.diatomic}</b></p><p>say it like a name: "HOFBrINCl"</p><p>&nbsp;</p><p><b>How do I name it?</b></p>${ink(660, 396, {
    lines: `<rect x="196" y="8" width="236" height="50" rx="8"/><path d="M240 60L150 106m6 -14l-6 14l15 1M392 60L500 106m-15 1l15 -1l-6 -14"/><rect x="30" y="110" width="270" height="50" rx="8"/><rect x="400" y="110" width="236" height="50" rx="8"/><path d="M96 162L78 214m-5 -13l5 13l11 -8M232 162L268 214m-13 -5l13 5l0 -14M518 162V214m-8 -12l8 12l8 -12"/>`,
    words: `<g text-anchor="middle"><text x="314" y="40">Starts with a metal?</text><text x="165" y="142">More than one charge?</text><text x="518" y="142">2 nonmetals: prefixes</text><text x="168" y="86">yes</text><text x="478" y="86">no</text><text x="66" y="196">no</text><text x="276" y="194">yes</text><text x="74" y="244">NaCl</text><text x="74" y="276">sodium chloride</text><text x="286" y="244">Fe<tspan dy="6" font-size="17">2</tspan><tspan dy="-6">O</tspan><tspan dy="6" font-size="17">3</tspan></text><text x="286" y="276">iron(III) oxide</text><text x="518" y="244">mono di tri tetra penta</text><text x="518" y="276">CO = carbon monoxide</text></g>`,
  })}`,
  `<h3>pH + the test</h3>${ink(640, 216, {
    lines: `<path d="M20 110H620"/>${steps(0, 14, 1).map((v) => `<path d="M${20 + v * 42.8} 100v20"/>`).join('')}`,
    words: `<g text-anchor="middle" font-size="21">${steps(0, 14, 1).map((v) => `<text x="${20 + v * 42.8}" y="144">${v}</text>`).join('')}${notes.ph.map(([name, value]) => `<text x="${20 + value * 42.8}" y="82">${name}</text>`).join('')}</g><g font-size="26" fill="#c22"><text x="30" y="34">acid (sour)</text><text x="490" y="34">base (slippery)</text></g>`,
  })}<p>More H+ = LOWER pH</p><p><b>1 step on the scale = 10 times more!</b></p><p>pH 3 has 100 times more H+ than pH 5</p><p>&nbsp;</p><p>Dilute: add water, the moles stay the same</p><p>Catalyst: lowers the hill, not used up</p><p>&nbsp;</p><p><b>${notes.test}</b></p><p>&nbsp;</p><p>Units on EVERY answer (-1 each time!)</p><p>Check sig figs at the very end, not in the middle</p>`,
];

const sheets = {
  ...Object.fromEntries(classNotes.map((inner, i) => [`notes-${i + 1}`, `<!DOCTYPE html><meta charset="utf-8"><style>${css}</style><body><div class="lined">${inner}</div>`])),
  ...Object.fromEntries(vocabulary.map((words, i) => [`vocabulary-${i + 1}`, page(`<h1>Vocabulary for the final, page ${i + 1}</h1><p>Know all ${vocabulary.flat().length} words. Expect about 10 of them on the test.</p><ol class="words" start="${i * 30 + 1}">${words.map((word) => `<li>${word}</li>`).join('')}</ol>`, true)])),
  lab: page(`<h1>${lab.title}</h1>${box(lab.notes)}<br>${graph({ width: 660, height: 372, xs: steps(0, 28, 2), ys: steps(-30, 120, 15), light: 1, xName: 'Time (minutes)', yName: 'Temperature (°C)', line: drawn.curve })}<ol>${lab.questions.map(([question]) => `<li>${question}</li>`).join('')}</ol>`, true),
  ...Object.fromEntries(quizzes.map(({ title, questions }, i) => [`quiz-${i + 1}`, page(`<h1>${title} <span class="hand red">&nbsp; ${questions.filter(([, right, own]) => right === own).length}/${questions.length}</span></h1><ol>${questions.map(([question, right, own]) => `<li>${question}<br><br><span class="hand">${hand(own)}</span> <span class="hand red">&nbsp;${right === own ? '✓' : '✗'}</span></li>`).join('')}</ol>`, true)])),
};

fs.mkdirSync(out, { recursive: true });
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'packet-'));
const browser = await chromium.launch();
const tab = await browser.newPage({ viewport: { width: 816, height: 1056 }, deviceScaleFactor: 1700 / 816 });
await tab.setContent(review);
await tab.pdf({ path: path.join(out, 'review.pdf'), preferCSSPageSize: true, printBackground: true });
for (const [name, html] of Object.entries(sheets)) {
  await tab.setContent(html);
  await tab.evaluate(() => document.fonts.ready);
  const height = await tab.evaluate(() => Math.max(document.documentElement.scrollHeight, ...[...document.querySelectorAll('.lined > *')].map((e) => e.getBoundingClientRect().bottom)));
  if (height > 1056) throw new Error(`${name} is ${height} pixels long, longer than a page`);
  await tab.screenshot({ path: path.join(temp, `${name}.png`) });
}
await browser.close();

// Each sheet as a phone sees it: a little tilted, with a shadow
execFileSync('python3', ['-c', `
import sys, cv2
sys.path.insert(0, ${JSON.stringify(path.join(here, '../photos'))})
import sim
tilts = {'notes-1': (5, 3, 1.5), 'notes-2': (-3, -4, -2), 'notes-3': (6, 2, .8), 'vocabulary-1': (5, 3, -1.5), 'vocabulary-2': (4, -3, 1), 'lab': (6, -4, 2), 'quiz-1': (3, 5, -1), 'quiz-2': (-4, 4, 1.2)}
for i, (name, (pitch, yaw, roll)) in enumerate(tilts.items()):
    photo, _ = sim.photo_of(cv2.imread(f'{sys.argv[1]}/{name}.png'), pitch=pitch, yaw=yaw, roll=roll, seed=3 + 5 * i, fill=.9, light=.3, blur=.8, noise=4)
    cv2.imwrite(f'{sys.argv[2]}/{name}.jpg', photo, [cv2.IMWRITE_JPEG_QUALITY, 82])
`, temp, out], { stdio: 'inherit' });
console.log(fs.readdirSync(out).map((file) => `${file} ${Math.round(fs.statSync(path.join(out, file)).size / 1024)} KB`).join(', '));
