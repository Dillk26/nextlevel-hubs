// The check of what the drawings say (scripts/guide/facts.mjs), on a small page with wrong facts in it, and with a
// stand-in for Gemini. Costs nothing.
//   node facts.mjs [part of a name]
import assert from 'node:assert/strict';
import { readDrawings } from '../../../sat-act/lib/read-drawings.mjs';
import { checkFacts, linesOf, told } from '../../../scripts/guide/facts.mjs';

// Wrong in it: 10 kg weigh 73 N on Mars, light gets 80 million km far in 4 minutes, and Pluto has the color of the gas giants
export const SPACE = `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><title>Sam's Space Trip</title>
<style>
@keyframes fade { from { opacity: 0 } to { opacity: 1 } }
.in { animation: fade .4s } .hidden { display: none } svg { width: 600px; height: 400px } svg .tap { cursor: pointer }
#table { position: fixed; inset: 0; background: #fff } #cells { display: grid; grid-template-columns: repeat(4, 1fr) }
.rock { background: #fecaca } .gas { background: #fde68a } .ice { background: #bae6fd }
</style></head><body>
<header><button data-view="home" onclick="go('home')">Home</button><button data-view="lessons" onclick="go('lessons')">Lessons</button><button onclick="table()">Planet table</button></header>
<main id="main"></main>
<div id="table" class="hidden"><button onclick="table()">Close</button><h2>What are they made of?</h2>
  <p><span class="rock">Rock</span> <span class="gas">Gas giant</span> <span class="ice">Ice giant</span></p><div id="cells"></div></div>
<script>
const BODIES = [
  ['Mercury', 'rock'], ['Venus', 'rock'], ['Earth', 'rock'], ['Mars', 'rock'], ['Jupiter', 'gas'], ['Saturn', 'gas'],
  ['Uranus', 'ice'], ['Neptune', 'ice'], ['Pluto', 'gas'], ['Moon', 'rock'], ['Io', 'rock'], ['Ceres', 'rock'],
];
const COACH = 'You are doing great, Sam';
const LESSONS = [
  {
    unit: 1, title: 'Falling Everywhere', idea: 'Weight is mass times gravity.',
    draw() {
      const [name, g] = [['Earth', 9.8], ['Moon', 1.6], ['Mars', 3.7]][state.place];
      const newtons = name === 'Mars' ? 73 : Math.round(10 * g);
      return big('10 kg on: ' + name, 'g = ' + g.toFixed(1) + ' m/s²', 'Weight: ' + newtons + ' N');
    },
    tools: () => ['Earth', 'Moon', 'Mars'].map((n, i) => '<button onclick="state.place=' + i + ';show()">' + n + '</button>').join(''),
  },
  {
    unit: 1, title: 'Light Is Fast', idea: 'Light runs 18 million km every minute.',
    draw: () => big('After ' + state.minutes + ' min', (state.minutes === 4 ? 80 : 18 * state.minutes) + ' million km', state.warp ? 'Warp on' : 'Warp off'),
    tools: () => '<label>Minutes: ' + state.minutes + ' <input type="range" min="1" max="5" value="' + state.minutes + '" oninput="state.minutes=+this.value;show()"></label>',
  },
  {
    unit: 2, title: 'Moon Faces', idea: 'The Sun always lights one half of the Moon.',
    draw: () => '<svg viewBox="0 0 600 400"><rect width="600" height="400" fill="#0f172a"/><g class="tap" onclick="state.full=!state.full;show()"><circle cx="300" cy="180" r="90" fill="#e2e8f0"/></g><text x="300" y="340" font-size="30" fill="#fff" text-anchor="middle">' + (state.full ? 'Full moon' : 'New moon') + '</text></svg>',
    tools: () => '',
  },
];
let state = { place: 0, minutes: 1, full: false, warp: false, lesson: -1 };
const main = document.getElementById('main');
const big = (...lines) => '<svg viewBox="0 0 600 400"><rect width="600" height="400" fill="#1e1b4b"/>' + lines.map((t, i) => '<text x="40" y="' + (90 + i * 90) + '" font-size="34" fill="#fff">' + t + '</text>').join('') + '</svg>';
const units = () => '<div><button data-unit="1" onclick="state.lesson=0;show()">Unit 1</button><button data-unit="2" onclick="state.lesson=2;show()">Unit 2</button></div>';
function show() {
  const l = LESSONS[state.lesson];
  main.innerHTML = units() + (l ? '<h2>' + l.title + '</h2><div class="in">' + l.draw() + '<p>' + l.idea + '</p><p>' + COACH + '</p></div>' + l.tools() + '<button onclick="state.lesson=Math.min(2,state.lesson+1);show()">Next lab</button>' : '<h2>Pick a unit</h2>');
}
function go(view) { state.lesson = view === 'home' ? -1 : 0; view === 'home' ? main.innerHTML = '<h1>Ready, Sam?</h1><p>Three stops today.</p>' : show(); }
function table() {
  document.getElementById('cells').innerHTML = BODIES.map(([name, kind]) => '<div class="' + kind + '">' + name + '</div>').join('');
  document.getElementById('table').classList.toggle('hidden');
}
go('home');
</script></body></html>`;

export const MARS = { where: ['1.3'], shows: 'Weight: 73 N', why: '10 × 3.7 = 37.', right: 'Weight: 37 N' };
const PLUTO = { where: ['4.2'], shows: 'Pluto', why: 'Pluto is a dwarf planet of rock and ice.', right: 'the color of rock' };
export const fixed = SPACE.replace("name === 'Mars' ? 73 : Math.round(10 * g)", 'Math.round(10 * g)');
export const marsEdit = { find: "name === 'Mars' ? 73 : Math.round(10 * g)", replace: 'Math.round(10 * g)' };

// Runs the check with these answers, one after the other
async function check(answers, html = SPACE) {
  const asked = [];
  const ask = async (text, schema) => {
    asked.push({ text, schema });
    const answer = answers[asked.length - 1];
    if (answer instanceof Error) throw answer;
    return { text: typeof answer === 'string' ? answer : JSON.stringify(answer) };
  };
  return { ...await checkFacts({ html, errors: [] }, 'Space, unit 1 and 2', ask), asked };
}

const tests = {
  async 'the browser reads every drawing in every position'() {
    const { places, errors } = await readDrawings(SPACE);
    const text = told(linesOf(places));
    assert.deepEqual(errors, []);
    assert.equal(text, `## 1. Falling Everywhere
1.0 [all the time] Falling Everywhere | Weight is mass times gravity. | You are doing great, Sam
1.1 [at the start] 10 kg on: Earth | g = 9.8 m/s² | Weight: 98 N
1.2 [after "Moon"] 10 kg on: Moon | g = 1.6 m/s² | Weight: 16 N
1.3 [after "Mars"] 10 kg on: Mars | g = 3.7 m/s² | Weight: 73 N

## 2. Moon Faces
2.0 [all the time] Moon Faces | The Sun always lights one half of the Moon. | You are doing great, Sam
2.1 [at the start] New moon
2.2 [after "g"] Full moon

## 3. Light Is Fast
3.0 [all the time] Light Is Fast | Warp off | Light runs 18 million km every minute. | You are doing great, Sam
3.1 [at the start] After 1 min | 18 million km | Minutes: 1
3.2 [slider "Minutes" at 2] After 2 min | 36 million km | Minutes: 2
3.3 [slider "Minutes" at 3] After 3 min | 54 million km | Minutes: 3
3.4 [slider "Minutes" at 4] After 4 min | 80 million km | Minutes: 4
3.5 [slider "Minutes" at 5] After 5 min | 90 million km | Minutes: 5

## 4. Planet table
4.0 [all the time] What are they made of? | Rock | Gas giant | Ice giant
4.1 [the color of "Rock"] Mercury | Venus | Earth | Mars | Moon | Io | Ceres
4.2 [the color of "Gas giant"] Jupiter | Saturn | Pluto
4.3 [the color of "Ice giant"] Uranus | Neptune`);
    // The code that belongs to a drawing: its own, but not that of the others
    const code = (title) => places.find((p) => p.title === title).code.map(([from, to]) => SPACE.slice(from, to)).join('');
    assert.match(code('Falling Everywhere'), /newtons = name === 'Mars' \? 73/);
    assert(!/million km'/.test(code('Falling Everywhere')) && !/Mercury/.test(code('Falling Everywhere')));
    assert.match(code('Light Is Fast'), /state\.minutes === 4 \? 80/);
    assert.match(code('Planet table'), /\['Pluto', 'gas'\][\s\S]*function table/);
  },
  async 'a drawing that shows "NaN" is told, unless the correction ends it'() {
    const page = SPACE.replace("['Mars', 3.7]", "['Mars', 'x' * 1]").replace("name === 'Mars' ? 73 : ", '');
    const seen = '"Falling Everywhere" shows "g = NaN m/s²" (after "Mars")';
    const { errors } = await readDrawings(page);
    assert.deepEqual(errors, [seen]);
    const [quiet, ended] = [await check([{ mistakes: [] }], page), await check([{ mistakes: [{ ...MARS, shows: 'g = NaN m/s²' }] }, { rightAfterAll: [], edits: [{ find: "'x' * 1", replace: '3.7' }] }], page)];
    assert.equal(quiet.note, `Drawing check: Please look at this before you approve: ${seen}`);
    assert.equal(ended.note, 'Drawing check: 1 mistake found and corrected, in "Falling Everywhere".');
  },
  async 'nothing wrong: one question, and the page stays as it is'() {
    const { html, note, asked } = await check([{ mistakes: [] }]);
    assert.equal(html, SPACE);
    assert.equal(asked.length, 1);
    assert.match(asked[0].text, /ready for a test: Space, unit 1 and 2\.[\s\S]*1\.3 \[after "Mars"\] 10 kg on: Mars/);
    assert(!/\{\{|undefined/.test(asked[0].text));
    assert.equal(note, 'Drawing check: nothing wrong was found in 4 drawings.');
  },
  async 'a wrong number: corrected with a few lines of code instead of the whole page'() {
    const { html, note, asked } = await check([{ mistakes: [MARS] }, { rightAfterAll: [], edits: [marsEdit] }]);
    assert.equal(html, fixed);
    assert.equal(note, 'Drawing check: 1 mistake found and corrected, in "Falling Everywhere".');
    assert.match(asked[1].text, /1\. "Falling Everywhere", \[after "Mars"\]: it says "Weight: 73 N"\. 10 × 3\.7 = 37\. Right would be: Weight: 37 N[\s\S]*THE CODE[\s\S]*name === 'Mars' \? 73/);
    assert(asked[1].text.length < SPACE.length / 1.5, 'only parts of the page');
    assert.deepEqual(asked[1].schema.required, ['rightAfterAll', 'edits']);
  },
  async 'two drawings at once, one of them a table with a list behind it'() {
    const { html, note } = await check([{ mistakes: [MARS, PLUTO] }, { rightAfterAll: [], edits: [marsEdit, { find: "['Pluto', 'gas']", replace: "['Pluto', 'rock']" }] }]);
    assert.equal(html, fixed.replace("['Pluto', 'gas']", "['Pluto', 'rock']"));
    assert.equal(note, 'Drawing check: 2 mistakes found and corrected, in "Falling Everywhere", "Planet table".');
  },
  async 'the colors get a new group, so the lines move: the mistake still counts as corrected'() {
    const edits = [{ find: "['Pluto', 'gas']", replace: "['Pluto', 'dwarf']" }, { find: "['Ceres', 'rock']", replace: "['Ceres', 'dwarf']" }, { find: '<span class="rock">Rock</span>', replace: '<span class="dwarf" style="background:#ddd">Dwarf</span> <span class="rock">Rock</span>' }, { find: `'<div class="' + kind + '">'`, replace: `'<div class="' + kind + '"' + (kind === 'dwarf' ? ' style="background:#ddd"' : '') + '>'` }];
    const { note } = await check([{ mistakes: [PLUTO] }, { rightAfterAll: [], edits }]);
    assert.equal(note, 'Drawing check: 1 mistake found and corrected, in "Planet table".');
  },
  async 'wrong in one position, and after the correction everywhere: not corrected'() {
    const { note } = await check([{ mistakes: [MARS] }, { rightAfterAll: [], edits: [{ ...marsEdit, replace: '73' }] }]);
    assert.match(note, /^Drawing check: Please look at this before you approve: "Falling Everywhere"/);
  },
  async 'the wrong words were not copied exactly: it counts as corrected only if the line changes'() {
    const inOtherWords = { ...MARS, shows: '73 newtons on Mars' };
    const other = { ...PLUTO, shows: 'Pluto is a gas giant' };
    const { note } = await check([{ mistakes: [inOtherWords, other] }, { rightAfterAll: [], edits: [marsEdit] }]);
    assert.match(note, /^Drawing check: 1 mistake found and corrected, in "Falling Everywhere"\. Please look at this before you approve: "Planet table"/);
  },
  async 'right after all: nothing changes, and nobody is bothered with it'() {
    const { html, note } = await check([{ mistakes: [{ ...MARS, where: ['1.1'], shows: 'Weight: 98 N' }] }, { rightAfterAll: [1], edits: [] }]);
    assert.equal(html, SPACE);
    assert.equal(note, 'Drawing check: nothing wrong was found in 4 drawings.');
  },
  async 'only one of two is corrected: the other one is told to the person who approves'() {
    const { html, note } = await check([{ mistakes: [MARS, PLUTO] }, { rightAfterAll: [], edits: [marsEdit, { find: 'Pluto is not in the code', replace: '' }] }]);
    assert.equal(html, fixed);
    assert.equal(note, 'Drawing check: 1 mistake found and corrected, in "Falling Everywhere". Please look at this before you approve: "Planet table", [the color of "Gas giant"]: it says "Pluto". Pluto is a dwarf planet of rock and ice. Right would be: the color of rock');
  },
  async 'a correction that breaks the page: the page stays as it was, and the mistake is told'() {
    for (const replace of ['nobody()', '10 *', 'NaN']) {
      const { html, note } = await check([{ mistakes: [MARS] }, { rightAfterAll: [], edits: [{ ...marsEdit, replace }] }]);
      assert.equal(html, SPACE);
      assert.match(note, /^Drawing check: Please look at this before you approve: "Falling Everywhere", \[after "Mars"\]: it says "Weight: 73 N"/);
    }
  },
  async 'no answer, an answer that can\'t be read, or a line that doesn\'t exist: the page is safe'() {
    const didnt = 'Drawing check: it didn\'t work this time, so please look at the drawings yourself.';
    for (const [answer, note] of [[new Error('no money left'), didnt], ['I found nothing!', didnt], ['{"other":[]}', didnt], [{ mistakes: [{ ...MARS, where: ['9.9'] }] }, 'Drawing check: nothing wrong was found in 4 drawings.']]) {
      const result = await check([answer]);
      assert.equal(result.html, SPACE);
      assert.equal(result.note, note);
    }
    const later = await check([{ mistakes: [MARS] }, new Error('no money left')]);
    assert.equal(later.html, SPACE);
    assert.match(later.note, /Please look at this before you approve: "Falling Everywhere"/);
  },
  async 'an answer that was cut off: what is complete counts'() {
    const cut = JSON.stringify({ mistakes: [MARS, PLUTO] }).slice(0, -30);
    const { html, note } = await check([cut, { rightAfterAll: [], edits: [marsEdit] }]);
    assert.equal(html, fixed);
    assert.equal(note, 'Drawing check: 1 mistake found and corrected, in "Falling Everywhere".');
  },
  async 'a page without lessons: said, and nothing is asked'() {
    const { note, asked } = await check([], '<!DOCTYPE html><html><body><main>Hello</main><script>let a = 1;</script></body></html>');
    assert.equal(asked.length, 0);
    assert.equal(note, 'Drawing check: the drawings couldn\'t be read, so please look at them yourself.');
  },
};

if (process.argv[1] === import.meta.filename) {
  const log = console.log;
  console.log = () => {}; // what the check itself says
  const wanted = Object.entries(tests).filter(([name]) => name.includes(process.argv[2] || ''));
  let failed = 0;
  await Promise.all(Array.from({ length: 4 }, async () => {
    while (wanted.length) {
      const [name, test] = wanted.shift();
      await test().then(() => log(`ok      ${name}`), (err) => { failed++; log(`FAILED  ${name}\n${String(err.stack).slice(0, 2500)}`); });
    }
  }));
  log(failed ? `${failed} failed` : 'all ok');
  process.exitCode = failed ? 1 : 0;
}
