// The ready-made part of every study guide (scripts/guide/page.js) in a real browser: every kind of answer, control and
// mode, by clicks, taps and keys
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { BROWSER } from '../../../sat-act/lib/look.mjs';

const { chromium } = createRequire(new URL('../../../sat-act/package.json', import.meta.url))('playwright-core');
const read = (f) => fs.readFileSync(new URL(`../../../scripts/guide/${f}`, import.meta.url), 'utf8');
const colors = { main: '#0f766e', bright: '#2dd4bf', soft: '#ccfbf1', deep: '#134e4a' };
const q = (id, more) => ({ id, unit: 1, ask: `Question ${id}`, steps: ['First <b>5</b>', 'Then 6'], hint: 'A <i>hint</i>', ...more });
const GUIDE = {
  student: 'Sam', name: 'Test', headline: 'H', welcome: 'W', test: [], fixes: [], units: [{ name: 'One', short: 'One', icon: '🧪', goal: 'g', colors }, { name: 'Two', short: 'Two', icon: '🌍', goal: 'g', colors }],
  stops: ['1.1', '1.2', '1.3', '2.1'].map((id) => ({ id, unit: Number(id[0]), title: `Stop ${id}`, idea: 'i', challenge: 'c', trick: 't', trap: 't' })),
  readings: [{ id: 'r1', title: 'A letter', text: 'Dear <b>Sam</b><br>1 < 2 & 3 > 2 <script>alert(1)</script>' }],
  questions: [
    q('q1', { from: 'Packet', label: '1', parts: [{ choices: ['one', 'two', 'three', 'four'], right: 2 }] }),
    q('q2', { from: 'Packet', label: '2', parts: [{ number: '3.50', unit: 'g/mL', digits: 3 }], missed: 'You wrote 3.5' }),
    q('q3', { parts: [{ text: ['iron(III) oxide'] }], table: [['a', 'b'], ['1 < 2', 'x<sup>2</sup>']] }),
    q('q4', { read: 'r1', parts: [{ open: 'Because it is <b>warm</b>' }] }),
    q('q5', { parts: [{ label: 'a)', choices: ['True', 'False'], right: 0 }, { label: 'b)', number: '7' }, { label: 'c)', open: 'An idea' }, { label: 'd)', open: 'Another idea' }] }),
    q('q6', { hint: undefined, steps: [], parts: [{ open: 'Any' }] }),
    q('q7', { ask: 'Work out <math><mfrac><mn>1</mn><mi>x</mi></mfrac></math>', parts: [{ choices: ['🧊 ice', '🔥 fire', 'a very long answer that needs a whole line'], right: 1 }] }),
  ], words: [{ word: 'w', icon: '🧪', meaning: 'm', unit: 1 }], formulas: [], practice: [], sorts: [],
  exam: [q('e1', { parts: [{ choices: ['one', 'two'], right: 0 }] }), q('e2', { parts: [{ number: '12' }] }), q('e3', { parts: [{ text: ['yes'] }] })],
};
const drawings = `
hub.scene('1.1', { start: { heat: 1, gas: 'he', lid: false, n: 0, open: '' }, controls: [
  { set: 'heat', name: 'Heat', from: 0, to: 4, step: 1, show: (h) => h + ' °C' }, { set: 'gas', name: 'Gas', pick: [['he', 'Helium'], 'ne'] }, { set: 'lid', name: 'Lid' }, { press: 'Add', does: (s) => { s.n += 1; } }],
  draw: (s) => [pen.R(0, 0, 600, 400), pen.T(300, 60, [s.heat, s.gas, s.lid, s.n, s.open].join('|'), 30), pen.tap('left', pen.R(50, 200, 200, 150, 10, '#0ea5e9')), pen.tap('right', pen.C(450, 270, 70, '#f59e0b'))],
  tap: (s, name) => { s.open = name; }, won: (s) => s.heat === 3 && s.open === 'right', move: (box, s, t) => { window.moved = (window.moved || 0) + 1; } });
hub.scene('1.2', { start: { x: 1 }, controls: [{ set: 'x', name: 'x', from: 1, to: 2, step: 1 }], draw: ({ x }) => x > 1 ? missing.thing : [pen.R(0, 0, 600, 400), pen.T(300, 200, 'fine', 40)] });
hub.picture(['q1', 'q2'], [480, 200], (solved, question, answers) => [pen.T(240, 100, solved ? 'solved ' + question.id : '? ' + (answers[0] ?? ''), 30)]);
hub.picture('q3', [480, 200], () => { throw new Error('broken picture'); });`;
const page = `<!DOCTYPE html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><style>:root{--text:Arial;--display:Georgia;--ink:#1e1b4b;--page:#fff}${read('page.css')}</style>
<script>const GUIDE = ${JSON.stringify(GUIDE).replace(/</g, '\\u003c')};\n${read('page.js')}</script><script>${drawings}</script></head><body><main id="main"></main><script>hub.start(() => { window.ran = true; });</script></body></html>`;

const browser = await chromium.launch({ executablePath: BROWSER });
let bad = 0, all = 0;
const is = (what, got, wanted = true) => { all++; if (JSON.stringify(got) !== JSON.stringify(wanted)) { bad++; console.log(`BAD ${what}: ${JSON.stringify(got)}, should be ${JSON.stringify(wanted)}`); } };
async function open(options = {}) {
  const context = await browser.newContext({ viewport: { width: 1200, height: 900 }, ...options });
  const p = await context.newPage();
  p.errors = [];
  p.on('pageerror', (e) => p.errors.push(e.message));
  await p.route('**/*', (r) => (r.request().url() === 'https://page.test/a/' ? r.fulfill({ contentType: 'text/html', body: page }) : r.abort()));
  await p.goto('https://page.test/a/');
  await p.evaluate(() => hub.ready);
  return p;
}
const put = (p, id, options = {}) => p.evaluate(([qid, o]) => { window.log = []; const all = [...GUIDE.questions, ...GUIDE.exam]; const e = hub.question(all.find((x) => x.id === qid), { ...o, done: (r, a) => log.push(['done', r.right, r.points, structuredClone(a)]), changed: (a) => log.push(['changed', structuredClone(a)]) }); document.getElementById('main').replaceChildren(e); }, [id, options]);
const log = (p) => p.evaluate(() => window.log);
const note = (p) => p.evaluate(() => { const n = document.querySelector('.note'); return n.hidden ? null : [n.className.replace('note ', ''), n.textContent]; });

await Promise.all([
  async () => { // one choice
    const p = await open();
    await put(p, 'q1');
    is('a picture before the answer', await p.textContent('.figure text'), '? ');
    is('the order of a file\'s choices stays', await p.$$eval('.tile', (t) => t.map((x) => x.innerText.replace(/\s+/g, ' '))), ['A one', 'B two', 'C three', 'D four']);
    await p.click('.hint'); is('the hint', await note(p), ['tip', '💡 A hint']); is('the hint button is gone', await p.$('.hint'), null);
    await p.click('.tile >> nth=0');
    is('a wrong choice', await p.$eval('.question', (e) => e.className), 'question with-figure done wrong');
    is('tiles after a wrong choice', await p.$$eval('.tile', (t) => t.map((x) => `${x.className} ${x.disabled}`)), ['tile picked wrong true', 'tile true', 'tile right true', 'tile true']);
    is('the picture after it', await p.textContent('.figure text'), 'solved q1');
    is('the steps', await p.$$eval('.steps li', (l) => l.map((x) => x.innerHTML)), ['First <b>5</b>', 'Then 6']);
    is('done runs once', (await log(p)).filter(([k]) => k === 'done'), [['done', false, 0, [0]]]);
    is('saved', await p.evaluate(() => [hub.saved.done.q1, hub.saved.answers.q1, hub.progress(1) > 0]), ['wrong', [0], true]);
    await p.reload(); await p.evaluate(() => hub.ready);
    is('still there after a reload', await p.evaluate(() => [hub.saved.done.q1, hub.saved.answers.q1]), ['wrong', [0]]);
    await put(p, 'q1', { mode: 'review', answers: [0] });
    is('review', await p.$$eval('.tile', (t) => t.map((x) => x.className)), ['tile picked wrong', 'tile', 'tile right', 'tile']);
    is('review has no buttons', await p.$$eval('.actions button', (b) => b.length), 0);
    await put(p, 'q1'); await p.click('.tile >> nth=2');
    is('a right choice', (await note(p))[0], 'good');
    is('confetti', await p.$$eval('body > i', (l) => l.length > 10), true);
    p.on('dialog', (d) => d.accept()); await p.evaluate(() => { setTimeout(() => hub.reset()); }); await p.waitForEvent('load'); await p.evaluate(() => hub.ready);
    is('reset', await p.evaluate(() => [hub.saved, hub.progress()]), [{ done: {}, answers: {} }, 0]);
    is('no errors with choices', p.errors, []);
  },
  async () => { // numbers and text, with the keyboard
    const p = await open();
    await put(p, 'q2');
    is('an earlier mistake is shown', await p.textContent('.missed'), '✏️ You wrote 3.5');
    is('what to type', await p.getAttribute('.answer', 'placeholder'), 'number + unit');
    await p.click('.check'); is('nothing typed', await note(p), ['tip', 'Give it a try first. A guess is fine!']);
    await p.type('.answer', '3.5'); is('the picture gets the answer', await p.textContent('.figure text'), '? 3.5');
    await p.press('.answer', 'Enter'); is('without a unit', await note(p), ['warn', '✋ Right number. Now add the unit!']);
    await p.fill('.answer', '3.5 g/mL'); await p.press('.answer', 'Enter');
    is('almost', await p.evaluate(() => [document.querySelector('.question').className, hub.saved.done.q2]), ['question with-figure done almost', 'almost']);
    await put(p, 'q2'); await p.fill('.answer', '3.50 g/mL'); await p.click('.check'); is('right with the unit', (await note(p))[0], 'good');
    await put(p, 'q2'); await p.fill('.answer', '4 g/mL'); await p.click('.check');
    is('wrong shows the solution', await p.textContent('.solution'), '3.50 g/mL');
    await put(p, 'q3');
    is('a broken picture is left out', await p.$('.figure'), null);
    is('a table', await p.$$eval('.table td', (t) => t.map((x) => x.innerHTML)), ['1 &lt; 2', 'x<sup>2</sup>']);
    await p.fill('.answer', 'Iron (III) Oxide'); await p.press('.answer', 'Enter'); is('text', (await note(p))[0], 'good');
    is('only the broken picture was reported', [...new Set(p.errors)], ['the picture of question q3: broken picture']);
  },
  async () => { // open parts, and a question with several parts
    const p = await open();
    await put(p, 'q4');
    is('a reading', await p.$eval('.reading div', (e) => e.innerHTML), 'Dear <b>Sam</b><br>1 &lt; 2 &amp; 3 &gt; 2 &lt;script&gt;alert(1)&lt;/script&gt;');
    await p.fill('textarea', 'warmth'); await p.click('.check');
    is('our answer to compare with', [await p.innerHTML('.solution'), (await note(p))[0], await p.isDisabled('textarea')], ['Because it is <b>warm</b>', 'tip', true]);
    await p.click('.had'); is('had it', await p.evaluate(() => [hub.saved.done.q4, hub.saved.answers.q4]), ['right', [{ text: 'warmth', right: true }]]);
    await put(p, 'q6'); is('no hint, no hint button', await p.$('.hint'), null);
    await p.click('.check'); await p.click('.not'); is('not yet', [await p.evaluate(() => hub.saved.done.q6), (await note(p))[0], await p.isHidden('.steps')], ['wrong', 'bad', true]);
    await put(p, 'q5');
    await p.click('.check'); is('all parts first', await note(p), ['tip', 'Fill in every part first.']);
    await p.click('.tile >> nth=0'); await p.fill('input', '7'); await p.click('.check');
    is('two to compare', await p.$$eval('.compare', (c) => c.length), 2);
    await p.click('.had >> nth=0'); is('one is left', await p.$$eval('.had', (c) => c.length), 1);
    await p.click('.not'); is('three of four', (await log(p)).at(-1).slice(0, 3), ['done', false, 0.75]);
    is('each part is marked', await p.$$eval('.part', (l) => l.map((x) => x.className)), ['part right', 'part right', 'part right', 'part wrong']);
    await put(p, 'q7'); is('math', await p.$eval('.ask mfrac', (e) => e.getBoundingClientRect().height > 15), true);
    is('new questions: mixed, with their emoji', (await p.$$eval('.tile', (t) => t.map((x) => [x.querySelector('.mark').textContent, x.lastElementChild.textContent]))).sort((a, b) => a[1].localeCompare(b[1])).map(([m, t]) => (/^[A-C]$/.test(m) ? 'letter' : m) + t.slice(0, 6)), ['lettera very', '🔥fire', '🧊ice']);
    is('long answers', await p.$eval('.tiles', (e) => e.className), 'tiles long');
    is('no errors with open parts', p.errors, []);
  },
  async () => { // the exam
    const p = await open();
    await put(p, 'e1', { mode: 'exam' }); is('no buttons in the exam', await p.$$eval('.actions button', (b) => b.length), 0);
    await p.click('.tile >> nth=1'); await p.click('.tile >> nth=0');
    is('an answer can be changed', await log(p), [['changed', [1]], ['changed', [0]]]);
    is('no feedback', await p.evaluate(() => [document.querySelector('.note').hidden, document.querySelector('.steps').hidden, hub.saved.done]), [true, true, {}]);
    await put(p, 'e2', { mode: 'exam', answers: ['13'] }); is('an earlier answer comes back', await p.inputValue('.answer'), '13');
    await p.press('.answer', 'Enter'); is('Enter does nothing', await note(p), null);
    await put(p, 'e3', { mode: 'review', answers: [] }); is('review of an empty answer', [await p.$eval('.question', (e) => e.className), await p.textContent('.solution')], ['question done wrong', 'yes']);
    is('the score', await p.evaluate(() => [hub.check(GUIDE.exam[0], [0]).points, hub.check(GUIDE.exam[0], []).points, hub.check(GUIDE.exam[1], ['12']).points, hub.check(GUIDE.questions[1], ['3.5']).points]), [1, 0, 1, 0.5]);
    is('no errors in the exam', p.errors, []);
  },
  async () => { // a scene with every control
    const p = await open();
    const stage = (id) => p.evaluate((x) => { window.won = 0; hub.stage(x, document.getElementById('main'), () => { window.won++; }); }, id);
    const shown = () => p.textContent('.drawing text');
    await stage('1.1');
    is('a scene at its start', [await shown(), await p.textContent('output'), await p.evaluate(() => hub.saved.done['1.1'])], ['1|he|false|0|', '1 °C', 'seen']);
    await p.click('text=ne'); await p.click('text=Lid'); await p.click('text=Add'); await p.click('text=Add');
    is('buttons', [await shown(), await p.$$eval('.controls button', (b) => b.map((x) => x.getAttribute('aria-pressed')))], ['1|ne|true|2|', ['false', 'true', 'true', null]]);
    const slider = await p.locator('input[type=range]').boundingBox();
    await p.mouse.move(slider.x + slider.width * 0.28, slider.y + slider.height / 2); await p.mouse.down(); await p.mouse.move(slider.x + slider.width * 0.74, slider.y + slider.height / 2, { steps: 6 }); await p.mouse.up();
    is('dragging the slider', [await shown(), await p.$eval('input[type=range]', (e) => e.style.getPropertyValue('--at'))], ['3|ne|true|2|', '75%']);
    const box = await p.locator('.drawing svg').boundingBox();
    await p.mouse.click(box.x + box.width * 0.25, box.y + box.height * 0.7); is('a tap', await shown(), '3|ne|true|2|left'); is('not won yet', await p.evaluate(() => won), 0);
    await p.focus('[data-tap="right"]'); await p.keyboard.press('Enter');
    is('a tap with the keyboard wins', [await shown(), await p.evaluate(() => [won, hub.saved.done['1.1'], document.activeElement.dataset.tap])], ['3|ne|true|2|right', [1, 'won', 'right']]);
    await p.click('text=Add'); is('won only once', await p.evaluate(() => won), 1);
    is('it moves', await p.evaluate(async () => { const a = window.moved; await new Promise((r) => setTimeout(r, 300)); return window.moved > a + 5; }));
    await stage('1.1'); is('it starts again, and stays won', [await shown(), await p.evaluate(() => hub.saved.done['1.1'])], ['1|he|false|0|', 'won']);
    await stage('2.1'); is('a missing drawing shows the icon', await shown(), '🌍');
    is('the old one stands still', await p.evaluate(async () => { await new Promise((r) => setTimeout(r, 100)); const a = window.moved; await new Promise((r) => setTimeout(r, 300)); return window.moved === a; }));
    is('no errors in scenes', p.errors, []);
    await stage('1.2'); await p.focus('input'); await p.keyboard.press('ArrowRight'); await p.waitForTimeout(50);
    is('a mistake keeps the last picture', [await shown(), p.errors], ['fine', ['the drawing of stop 1.2: missing is not defined']]);
  },
  async () => { // a phone, without motion
    const p = await open({ viewport: { width: 360, height: 740 }, hasTouch: true, isMobile: true, reducedMotion: 'reduce' });
    await p.evaluate(() => hub.stage('1.1', document.getElementById('main')));
    await p.tap('[data-tap="right"]'); is('a tap with a finger', await p.textContent('.drawing text'), '1|he|false|0|right');
    is('nothing moves', await p.evaluate(async () => { const a = window.moved; await new Promise((r) => setTimeout(r, 200)); return window.moved === a; }));
    is('nothing sticks out', await p.evaluate(() => document.documentElement.scrollWidth), 360);
    await put(p, 'q1'); await p.tap('.tile >> nth=2'); is('a finger on a choice, no confetti', [(await note(p))[0], await p.$$eval('body > i', (l) => l.length)], ['good', 0]);
    is('answer boxes don\'t zoom', await p.evaluate(() => { document.getElementById('main').replaceChildren(hub.question(GUIDE.questions[1])); return parseFloat(getComputedStyle(document.querySelector('.answer')).fontSize) >= 16; }));
    is('no errors on a phone', p.errors, []);
  },
].map((run, i) => run().catch((err) => { bad++; console.log(`BAD part ${i + 1} stopped: ${err.message.split('\n')[0]}`); })));
await browser.close();
console.log(`${all - bad} of ${all} fine`);
