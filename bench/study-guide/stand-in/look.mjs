// Does the builder see what is wrong with a page before Claude's second look (sat-act/lib/look.mjs)? A page and a set of
// drawings get one mistake of each kind. Every one has to be found, and nothing may be reported about drawings without one.
//   node look.mjs      about a minute
import { spawn } from 'node:child_process';
import { lookAt, lookAtDrawings } from '../../../sat-act/lib/look.mjs';
import { contentOf } from '../../../scripts/guide/content.mjs';
import { codeOf, readSet, readable } from '../../../scripts/guide/drawings.mjs';
import { withHub } from '../../../scripts/guide/gemini.mjs';
import { putTogether } from '../../../scripts/guide/guide.mjs';
import { findFonts, readPlan, readablePage } from '../../../scripts/guide/plan.mjs';
import { plan } from './claude.mjs';
import { drawings } from './drawings.mjs';
import { samplePage } from './sample-page.mjs';

const ON_THE_PAGE = {
  'small box': /answer boxes have text smaller than 16/, wide: /pixels wider than the screen/, label: /wider than its box|runs out of its drawing/, pale: /hard to read/, throws: /nowhere is not defined/, nan: /shows ".*NaN"/,
  empty: /"Exam" shows nothing/, 'dead units': /none of the 3 buttons with data-unit/, 'cut off': /is cut off at the bottom/, 'tiny part': /parts of a drawing that can be tapped are smaller than 16 pixels, such as "Neon"/,
  'open game': /start "Match game"" shows ".*NaN"/, 'tall header': /the header stays on the screen and takes 2\d\d of its 844 pixels/, 'own answer': /balloon.*doesn't accept its own answer "4\.27 L"/, 'right mistake': /lists the right answer "4\.27" as a mistake/, 'same choice': /has the choice "8\.00 L" twice/, 'hint tells': /the hint "It is a little.*says the answer/,
  'part throws': /nobody is not defined/, 'wide row': /pixels wider than the screen, because of <div class="row">/,
};
const FINE = { 'header scrolls away': /the header stays/, questions: /the question/, 'mistake close by': /the question/ }; // looks like a mistake in the code, but isn't one on the screen
const IN_DRAWINGS = { 1.1: 'throws', 1.3: 'tiny', 2.1: 'nan', 3.1: 'out', 4.1: 'missing', 5.3: 'dead', 6.2: 'won', 7.1: 'never', 8.1: 'overlap', 4.4: 'changes', q3: 'gives away' };

async function page(mistake) {
  const { errors, faults } = await lookAt(withHub(samplePage([mistake])), { pictures: false });
  const all = [...errors, ...faults];
  if (FINE[mistake]) return console.log(`${all.some((line) => FINE[mistake].test(line)) ? 'BAD' : 'ok '} page, ${mistake}: ${all.join(' | ')}`);
  const hit = all.find((line) => ON_THE_PAGE[mistake].test(line));
  console.log(hit ? `ok  page, ${mistake}: ${hit}` : `BAD page, ${mistake}: not found, only ${JSON.stringify(all)}`);
}
async function drawn(bad) {
  const { data } = readPlan(JSON.stringify(plan));
  const content = contentOf(data, 'Sam');
  const ids = [...content.stops, ...content.questions.slice(0, 12)].map(({ id }) => id);
  const answers = Object.fromEntries(content.questions.map(({ id, parts: [p] }) => [id, String(p.choices ? p.choices[p.right] : p.text ? p.text[0] : [p.number, [].concat(p.unit ?? [])[0]].filter(Boolean).join(' ')).replace(/<[^>]*>/g, '')]));
  const set = await readable(readSet(drawings(ids, { titles: Object.fromEntries(content.stops.map(({ id, title }) => [id, title])), answers, bad })), () => Promise.reject(new Error('no corrections here')));
  const html = putTogether('<!DOCTYPE html><html><head></head><body><script>hub.start(() => {})</script></body></html>', { content, fonts: await findFonts(data.fonts), drawings: codeOf(set), ...readablePage(data) });
  const { found } = await lookAtDrawings(html, ids, { pictures: false });
  for (const [id, { errors, faults }] of found) {
    const all = [...errors, ...faults];
    if (Boolean(bad[id]) !== all.length > 0) console.log(`BAD drawing ${id}: ${bad[id] ? `"${bad[id]}" not found` : all.join(' | ')}`);
    else if (bad[id]) console.log(`ok  drawing ${id}, ${bad[id]}: ${all.join(' | ')}`);
  }
  if (!Object.keys(bad).length) console.log(`ok  ${ids.length} drawings without mistakes looked at`);
}

// A look at a time per process, so four processes share the work
const jobs = { ...Object.fromEntries(Object.keys({ ...ON_THE_PAGE, ...FINE }).map((name) => [name, () => page(name)])), 'drawings with mistakes': () => drawn(IN_DRAWINGS), 'drawings without': () => drawn({}) };
if (process.argv[2]) await jobs[process.argv[2]]();
else {
  const queue = Object.keys(jobs);
  let text = '';
  await Promise.all([1, 2, 3, 4].map(async () => {
    for (let name = queue.shift(); name; name = queue.shift()) {
      const child = spawn(process.execPath, [import.meta.filename, name]);
      for (const s of [child.stdout, child.stderr]) s.on('data', (c) => { text += c; process.stdout.write(c); });
      await new Promise((r) => { child.on('close', r); });
    }
  }));
  const wanted = Object.keys({ ...ON_THE_PAGE, ...FINE }).length + Object.keys(IN_DRAWINGS).length + 1;
  console.log(`${text.match(/^ok /gm)?.length || 0} of ${wanted} fine`);
}
