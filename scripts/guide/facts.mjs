// A second look at what a study guide's drawings say. The browser reads them in every position of their buttons and
// sliders, which is free. Then the AI gets only these words, as a teacher who checks them, and after that only the few
// parts of the code that draw what is wrong. So all of it costs cents, not a second page.
import { applyEdits, bullets, fill, readList } from './ask.mjs';
import { lookAt } from '../../sat-act/lib/look.mjs';
import { readDrawings } from '../../sat-act/lib/read-drawings.mjs';

const MOST_MISTAKES = 20;
// The longest answers, thinking included: at most about 50 and 30 cents. It thinks about 100 tokens for each line it reads.
const [MOST_TO_FIND, MOST_TO_CORRECT] = [32000, 20000];
const ALWAYS = 'all the time';
const BETWEEN = '\n=== ANOTHER PART OF THE FILE ===\n';

const list = (name, properties) => ({ [name]: { type: 'array', items: { type: 'object', properties, required: Object.keys(properties), additionalProperties: false } } });
const object = (properties) => ({ type: 'object', properties, required: Object.keys(properties), additionalProperties: false });
const [string, strings] = [{ type: 'string' }, { type: 'array', items: { type: 'string' } }];
const MISTAKES = object(list('mistakes', { where: strings, shows: string, why: string, right: string }));
const CORRECTION = object({ rightAfterAll: { type: 'array', items: { type: 'integer' } }, ...list('edits', { find: string, replace: string }) });

// What the AI gets to read. Every line has a number: 4.0 is what is always there in the fourth drawing, 4.1 its first position.
export function linesOf(places) {
  return places.map(({ title, positions: all, colors }, i) => {
    const boxes = colors.flatMap(({ says }) => says); // they are in the lines about the colors
    const positions = all.map(({ how, says }) => ({ how, says: says.filter((text) => !boxes.includes(text)) }));
    const always = positions[0].says.filter((text) => positions.every(({ says }) => says.includes(text)));
    const others = positions.map(({ how, says }) => ({ how, says: says.filter((text) => !always.includes(text)) })).filter(({ says }) => says.length);
    const lines = [{ how: ALWAYS, says: always }, ...others, ...colors];
    return { title, lines: lines.map((line, k) => ({ ...line, number: `${i + 1}.${k}` })) };
  });
}
export const told = (drawings) => drawings.map(({ title, lines }, i) => [`## ${i + 1}. ${title}`, ...lines.map(({ number, how, says }) => `${number} [${how}] ${says.join(' | ')}`)].join('\n')).join('\n\n');

// page: { html, errors }, errors being what didn't work before. ask(text, schema, most) asks the AI. Gives back { html, note }:
// the page, corrected if that worked, and what to tell the person who approves it.
export async function checkFacts({ html, errors }, subject, ask) {
  let found = [];
  try {
    const { places, errors: odd } = await readDrawings(html); // odd: where a drawing stops, or shows "NaN" and the like
    if (!places.length) return { html, note: 'Drawing check: the drawings couldn\'t be read, so please look at them yourself.' };
    const drawings = linesOf(places);
    const count = drawings.reduce((sum, { lines }) => sum + lines.length, 0);
    console.log(`  -> Read ${places.length} drawings in ${count} lines; asking whether what they say is right`);
    found = readMistakes((await ask(fill('facts.md', { subject, places: told(drawings) }), MISTAKES, MOST_TO_FIND)).text, drawings);
    if (!found.length) {
      console.log('  -> Nothing wrong in the drawings');
      return { html, note: noteOn(places, [], [], odd) };
    }
    console.log(`  -> ${found.length} things are wrong in the drawings:\n${bullets(found.map(told1))}`);
    const { edited, right } = await correct(html, places, found, ask);
    const open = found.filter((_, i) => !right.includes(i + 1));
    if (edited === html) return { html, note: noteOn(places, [], open, odd) };

    // Both free: does it still work, and what do the drawings say now?
    const [works, now] = [await lookAt(edited, { pictures: false }), await readDrawings(edited)];
    const same = now.places.length === places.length && now.places.every(({ title }, i) => title === places[i].title);
    const broken = [...(works.errors.length > errors.length ? works.errors : []), ...now.errors.filter((error) => !odd.includes(error))];
    if (broken.length || !same) {
      console.log(`  -> With the correction, ${broken.length ? `this doesn't work:\n${bullets(broken)}` : 'some drawings are gone'}. So the page stays as it was`);
      return { html, note: noteOn(places, [], open, odd) };
    }
    const corrected = open.filter((mistake) => isGone(mistake, places, now.places));
    const changed = linesOf(now.places).flatMap(({ title, lines }, i) => (told([{ title, lines }]) === told([{ title, lines: drawings[i].lines }]) ? [] : [title]));
    console.log(`  -> ${corrected.length} of them corrected${right.length ? `, ${right.length} right after all` : ''}. Something else is said now in: ${changed.join(', ') || 'none'}`);
    return { html: edited, note: noteOn(places, corrected, open.filter((mistake) => !corrected.includes(mistake)), now.errors) };
  } catch (err) {
    console.log(`  -> Checking the drawings didn't work (${err.message})`);
    return { html, note: found.length ? noteOn([], [], found) : 'Drawing check: it didn\'t work this time, so please look at the drawings yourself.' };
  }
}

// Whether none of its lines says what was wrong anymore. If a button has another name now, all lines of that drawing count.
// If the AI didn't copy the wrong words exactly, each line has to say something else than before.
function isGone({ lines, shows }, before, now) {
  const at = (places, { place, how }) => {
    const all = [...places[place].positions, ...places[place].colors];
    const same = all.filter((line) => line.how === how);
    return (same.length ? same : all).map(({ says }) => says);
  };
  const wrong = (places, line) => at(places, line).some((says) => shows.split(' | ').every((part) => says.some((text) => text.includes(part))));
  return lines.every((line) => (wrong(before, line) ? !wrong(now, line) : JSON.stringify(at(now, line)) !== JSON.stringify(at(before, line))));
}

// The mistakes from the AI's answer, each with the lines it is about. Without a line that exists, it's left out.
function readMistakes(answer, drawings) {
  const all = new Map(drawings.flatMap(({ title, lines }, place) => lines.map((line) => [line.number, { ...line, title, place }])));
  const mistakes = readList(answer, 'mistakes');
  if (!mistakes) throw new Error('the answer can\'t be read');
  return mistakes.map((mistake) => ({ ...mistake, lines: mistake.where.map((number) => all.get(number.trim())).filter(Boolean) })).filter(({ lines }) => lines.length).slice(0, MOST_MISTAKES);
}

const told1 = ({ lines, shows, why, right }) => `"${lines[0].title}", ${lines.map(({ how }) => `[${how}]`).join(', ')}: it says "${shows}". ${why} Right would be: ${right}`;

async function correct(html, places, found, ask) {
  const parts = [];
  for (const [from, to] of [...new Set(found.flatMap(({ lines }) => lines.map(({ place }) => place)))].flatMap((place) => places[place].code).sort((a, b) => a[0] - b[0])) {
    const last = parts.at(-1);
    if (last && from <= last[1]) last[1] = Math.max(last[1], to);
    else parts.push([from, to]);
  }
  const code = parts.map(([from, to]) => html.slice(from, to)).join(BETWEEN);
  const { text } = await ask(`This is from a study app for a student. Its drawings change with buttons and sliders. A teacher read what they say and found this:\n\n${found.map((mistake, i) => `${i + 1}. ${told1(mistake)}`).join('\n')}\n\n` +
    'First check each point yourself. If the app is right after all, put the number of the point in "rightAfterAll" and change nothing for it.\n\n' +
    'For the others, list in "edits" what to change in the code. "find" is copied exactly from the code and long enough to be in it only once; "replace" goes in its place. If a rule or a formula in the code is wrong, correct that, so that every position is right, also those that nobody mentioned. What is drawn has to fit the new words: heights, sizes, counts, colors. Change nothing else.\n\n' +
    `THE CODE (only the parts of the file that belong to these drawings):\n${code}`, CORRECTION, MOST_TO_CORRECT);
  const { edited, made, missed } = applyEdits(code, readList(text, 'edits') || []);
  console.log(`  -> ${made} places changed in the code${missed ? `; ${missed} more weren't found` : ''}`);
  const pieces = edited.split(BETWEEN);
  const right = (readList(text, 'rightAfterAll') || []).filter((number) => found[number - 1]);
  if (!made || pieces.length !== parts.length) return { edited: html, right };
  let [page, at] = ['', 0];
  parts.forEach(([from, to], i) => { page += html.slice(at, from) + pieces[i]; at = to; });
  return { edited: page + html.slice(at), right };
}

// For the person who approves the page: what was wrong, where, and why, so that they can judge the correction too
function noteOn(places, corrected, open, odd = []) {
  const count = (n, thing) => `${n} ${thing}${n === 1 ? '' : 's'}`;
  const where = ({ lines }) => `"${lines[0].title}", ${lines.slice(0, 3).map(({ how }) => how).join(', ')}${lines.length > 3 ? ' and more' : ''}`;
  const short = (text) => (text.length > 80 ? `${text.slice(0, 80)}…` : text);
  const said = corrected.map((mistake) => `${where(mistake)}: it said "${short(mistake.shows)}". ${mistake.why}`);
  const left = [...open.map((mistake) => `${where(mistake)}: it says "${short(mistake.shows)}". ${mistake.why} Right would be: ${mistake.right}`), ...odd];
  if (!said.length && !left.length) return `Drawing check: nothing wrong was found in ${count(places.length, 'drawing')}.`;
  return `Drawing check: ${[said.length && `${count(said.length, 'mistake')} found and corrected.\n${bullets(said)}`,
    left.length && `Please look at this before you approve:\n${bullets(left)}`].filter(Boolean).join('\n')}`;
}
