// What the builder does when something goes wrong at any step: answers that can't be read, never end or get lost, mistakes
// in drawings and screens, the safety filter, a busy Claude, an empty account.
//   node failures.mjs [part of a name] [how many at once]      about 3 minutes for all of them
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { build } from './build.mjs';
import { edits, small, screens } from './claude.mjs';

const has = (r, ...parts) => parts.every((p) => r.html.includes(p));
const steps = (r) => r.seen.asked.map((a) => a.step + (a.turns > 1 ? ' (going on)' : '')).join(', ');
const count = (r, step) => r.seen.asked.filter((a) => a.step === step).length;
const guide = (r) => JSON.parse(r.html.match(/<script>const GUIDE = (.*);\n/)[1]);
const keep = () => ({ KEEP_DIR: fs.mkdtempSync(path.join(os.tmpdir(), 'keep-')) });
const plan = JSON.stringify(small.plan);
const TITLE = 'Eight units. One final. You have the formula.';
const NORMAL = 'plan, practice, screens, drawings, drawings, drawings look, drawings look, screens look';
const normal = (r) => steps(r).split(', ').sort().join() === NORMAL.split(', ').sort().join();
const say = (r, text) => r.log.includes(text);

const cases = {
  'everything fine': [{}, (r) => normal(r) && has(r, TITLE, "hub.scene('1.1'", "hub.picture('q1'", 'data-view="walk"') && guide(r).exam.length > 5 && guide(r).questions[0].id === 'q1' && !guide(r).questions[0].picture],
  'the plan is too long for one answer': [{ play: [{ on: /^plan$/, do: { stop: 'max_tokens', tokens: 9000 } }] }, (r) => has(r, TITLE) && count(r, 'plan') === 2 && guide(r).words.length === small.plan.words.length],
  'the plan never ends': [{ play: [{ on: /^plan/, once: false, do: { stop: 'max_tokens', tokens: 128000, text: '{"name": "x", "units": [' } }] }, (r) => r.error.includes("can't be read") && count(r, 'plan') === 2],
  'a comma is missing in the plan': [{ play: [{ on: /^plan$/, do: { text: plan.replace('"welcome":', '"welcome"') } }, { on: /^json$/, do: { text: edits([['"welcome""', '"welcome":"']]) } }] }, (r) => has(r, 'Everything from your packet') && count(r, 'json') === 1],
  'the plan stays unreadable': [{ play: [{ on: /^plan$/, do: { text: plan.replace('"welcome":', '"welcome"') } }] }, (r) => r.error.includes("can't be read") && count(r, 'json') === 4 && !count(r, 'practice')],
  'facts in the plan that the page can\'t use': [{
    play: [{ on: /^plan$/, do: { text: JSON.stringify({ ...small.plan, words: [...small.plan.words, { word: 'ghost', meaning: 'nowhere', unit: 9 }], questions: [{ unit: 1, ask: 'Which one?', parts: [{ choices: ['Aluminum', 'Boron'], right: 7 }], steps: ['x'] }, ...small.plan.questions] }) } },
      { on: /^facts$/, do: { text: edits([['"right":7', '"right":1']]) } }],
  }, (r) => guide(r).questions[0].parts[0].right === 1 && !guide(r).words.some((w) => w.word === 'ghost') && count(r, 'facts') === 2 && say(r, "this is still wrong, so it's left out")],
  'a plan without units': [{ play: [{ on: /^plan$/, do: { text: JSON.stringify({ ...small.plan, units: [] }) } }] }, (r) => r.error.includes("can't be used") && r.error.includes('units')],
  'the filter stops the plan': [{ play: [{ on: /^plan$/, do: { stop: 'refusal', text: '' } }] }, (r) => r.error.includes('safety filter') && r.seen.asked.length === 1],
  'the filter stops one artist': [{ play: [{ on: /^drawings$/, do: { stop: 'refusal', text: '' } }] }, (r) => has(r, TITLE) && say(r, 'goes without these') && r.code === 0],
  'the filter stops the second looks': [{ play: [{ on: /look$/, once: false, do: { stop: 'refusal', text: '' } }] }, (r) => has(r, TITLE, "hub.scene('1.1'") && r.code === 0],
  'drawings with mistakes': [{ bad: { 1.1: 'throws', 1.3: 'missing', 2.2: 'nan', q2: 'gives away' } }, (r) => has(r, "hub.scene('1.3'") && !has(r, 'nowhere ||') && !has(r, '300 * undefined') && count(r, 'drawings') === 3 && say(r, '1 are missing (1.3)')],
  'a drawing that can\'t be read, corrected': [{ bad: { 1.4: 'syntax' }, play: [{ on: /^code$/, do: { text: JSON.stringify({ edits: [{ find: 'won: ((', replace: 'won: (' }] }) } }] }, (r) => has(r, "hub.scene('1.4'") && !has(r, 'won: ((') && count(r, 'code') === 1 && count(r, 'drawings') === 2],
  'a drawing that stays unreadable': [{ bad: { 1.4: 'syntax' } }, (r) => count(r, 'code') === 4 && say(r, `can't read the script "1.4"`) && count(r, 'drawings') === 3 && has(r, "hub.scene('1.4'")],
  'the second look makes drawings worse': [{ play: [{ on: /^drawings look$/, once: false, do: { change: (text, asked) => `<script data-for="1.1">hub.scene('1.1', { start: {}, draw: () => [undefinedThing] });</script><script data-for="p2">hub.picture('p2', [480, 200], () => [broken()]);</script>` } }] }, (r) => say(r, 'got worse and stay as they were') && !count(r, 'drawings fix')],
  'the second look forgets a mistake': [{ bad: { 1.1: 'throws' }, play: [{ on: /^drawings look$/, once: false, do: { text: 'nothing to change' } }] }, (r) => has(r, "hub.scene('1.1'") && !has(r, 'nowhere ||') && count(r, 'drawings fix') === 1],
  'a mistake stays in a drawing': [{ bad: { 1.1: 'throws' }, play: [{ on: /^drawings (look|fix)$/, once: false, do: { text: 'nothing to change' } }] }, (r) => has(r, "hub.scene('1.1'", 'nowhere ||') && count(r, 'drawings fix') === 1],
  'the look improves the screens': [{ play: [{ on: /^screens look$/, do: { text: edits([['Start with unit 1', 'Begin the adventure']]) } }] }, (r) => has(r, 'Begin the adventure') && !has(r, 'Start with unit 1')],
  'the look breaks the screens': [{ play: [{ on: /^screens look$/, do: { text: edits([['Start with unit 1', 'Begin'], ['function card(i, turned) {', 'function card(i, turned) { nothere();']]) } }] }, (r) => has(r, 'Start with unit 1') && !has(r, 'nothere') && say(r, 'worse than before')],
  'screens with a mistake, corrected at the end': [{ play: [{ on: /^screens$/, do: { text: screens.replace('function card(i, turned) {', 'function card(i, turned) { nothere();') } }, { on: /^screens fix$/, do: { text: edits([[' nothere();', '']]) } }] }, (r) => !has(r, 'nothere') && count(r, 'screens fix') === 1],
  'screens that can\'t run, corrected': [{ play: [{ on: /^screens$/, do: { text: screens.replace("go('home');\n", "go('home';\n") } }, { on: /^code$/, do: { text: JSON.stringify({ edits: [{ find: "go('home';", replace: "go('home');" }] }) } }] }, (r) => has(r, "go('home');") && count(r, 'code') === 1],
  'screens that can\'t run': [{ play: [{ on: /^screens$/, do: { text: screens.replace("go('home');\n", "go('home';\n") } }] }, (r) => r.error.includes('mistake that would stop it') && count(r, 'code') === 2],
  'an answer without a page': [{ play: [{ on: /^screens$/, do: { text: 'I would rather talk about it first.' } }] }, (r) => r.error.includes("didn't write a page")],
  'a lost answer': [{ play: [{ on: /^plan$/, do: { lost: true } }, { on: /^screens$/, do: { lost: true } }] }, (r) => has(r, TITLE) && count(r, 'plan') === 2 && count(r, 'screens') === 2],
  'lost twice': [{ play: [{ on: /^practice$/, once: false, do: { lost: true } }] }, (r) => r.error.includes("didn't answer, twice") && count(r, 'practice') === 2],
  'busy for a while': [{ play: [{ on: /^plan$/, do: { http: 529 } }, { on: /^practice$/, do: { http: 429, type: 'rate_limit_error' } }] }, (r) => has(r, TITLE)],
  'busy for good': [{ play: [{ on: /^plan$/, once: false, do: { http: 529 } }] }, (r) => r.error.includes('too busy right now') && !r.html],
};
// Two builds of the same form, one after the other
async function again(first, second = {}, more = {}) {
  const env = keep();
  const a = await build({ ...first, env });
  const b = await build({ ...second, ...more, env });
  return { a, b };
}
const pairs = {
  'credit gone halfway, then the same form again': async () => {
    const { a, b } = await again({ play: [{ on: /^(practice|screens)$/, once: false, do: { http: 400, type: 'invalid_request_error', message: 'Your credit balance is too low to access the Anthropic API. Please go to Plans & Billing.' } }] });
    return [a.error.includes('no credit left') && a.error.includes('goes on from there') && !a.html && has(b, TITLE) && !count(b, 'plan') && count(b, 'practice') === 1 && count(b, 'screens') === 1 && count(b, 'drawings') === 1, a, b];
  },
  'a finished form again, with other notes': async () => {
    const { a, b } = await again({}, {}, { job: { extraNotes: 'Something else.' } });
    return [has(a, TITLE) && normal(b), a, b];
  },
  'nothing was finished': async () => {
    const { a } = await again({ play: [{ on: /^plan$/, do: { stop: 'refusal', text: '' } }] });
    return [!a.error.includes('goes on from there'), a, a];
  },
};
for (const [name, run] of Object.entries(pairs)) cases[name] = [run];
const chosen = Object.entries(cases).filter(([name]) => !process.argv[2] || name.includes(process.argv[2]));
const queue = [...chosen];
let bad = 0;
const t = Date.now();
await Promise.all(Array.from({ length: Number(process.argv[3] || 4) }, async () => {
  while (queue.length) {
    const [name, [options, check]] = queue.shift();
    let fine = false, why = '', r;
    if (typeof options === 'function') {
      const [good, a, b] = await options();
      [fine, r] = [good, b];
      if (!good) why = `first: ${a.error}; ${steps(a)}`;
    } else {
      r = await build(options);
      try { fine = Boolean(check(r)); } catch (err) { why = err.message; }
    }
    if (fine && r.html && Math.abs(r.meta.costUsd - r.seen.billed) > 0.02) [fine, why] = [r.log.includes("didn't answer"), `told $${r.meta.costUsd.toFixed(2)}, billed $${r.seen.billed.toFixed(2)}`];
    if (fine && r.log.includes('sk-test-123')) [fine, why] = [false, 'the key is in the log'];
    if (!fine) bad++;
    fs.writeFileSync(path.join(r.dir, 'log.txt'), r.log);
    console.log(`${fine ? 'ok ' : 'BAD'} ${name} (${r.seconds.toFixed(0)} s, $${r.seen.billed.toFixed(2)})${r.error ? `\n      told: ${r.error}` : ''}${fine ? '' : `\n      ${why}\n      ${steps(r)}\n      ${r.log.split('\n').filter((l) => l.includes('->') || l.includes('FAILED')).join('\n      ')}\n      ${r.dir}`}`);
  }
}));
console.log(`${chosen.length - bad} of ${chosen.length} fine, ${Math.round((Date.now() - t) / 1000)} s`);
