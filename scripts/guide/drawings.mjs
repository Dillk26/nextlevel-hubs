// The drawings of a study guide: several artists share the work, and each of them gets a second look at what they made.
// An artist's scripts are a "set": { shared, pieces: [{ ids, code }] }. If two pieces draw the same thing, the later one wins.
import vm from 'node:vm';
import { canLook, lookAtDrawings } from '../../sat-act/lib/look.mjs';
import { bullets, fill, finished, gallery, read, styleExamples, text, whatItFound } from './ask.mjs';

const MOST = 64000; // tokens in one answer, thinking included
const MOST_AGAIN = 48000;
const PER_ARTIST = 42; // pictures
const SCENE = 3; // a scene is about as much work as three pictures

const PEN = read('page.js').toString('utf8').match(/return \{ (INK,[^}]+) \};/)[1];

// Has all of them drawn and returns their code for the page. items: { id, unit, stop, brief }. guide: what guide.mjs knows.
// The page can do without a drawing: page.js shows an icon in its place.
export async function drawAll(items, name, guide) {
  const shares = shareOut(items, PER_ARTIST);
  const codes = await finished(shares.map((share, i) => {
    const artist = shares.length > 1 ? `${name} ${i + 1}` : name;
    return drawSome(share, artist, guide).catch((err) => {
      if (!err.useless) throw err;
      console.log(`  -> ${artist}: ${err.message} The page goes without these ${share.length} drawings`);
      return '';
    });
  }));
  return codes.join('\n');
}

// Each artist gets about "most" pictures' worth of work. A unit stays with one artist, unless it is too big.
export function shareOut(items, most) {
  const load = (some) => some.reduce((sum, { stop }) => sum + (stop ? SCENE : 1), 0);
  const shares = [];
  for (const unit of new Set(items.map((item) => item.unit))) {
    const rest = items.filter((item) => item.unit === unit);
    const parts = Math.max(1, Math.round(load(rest) / most));
    const size = load(rest) / parts;
    for (let i = parts; i > 0; i--) {
      const part = [];
      while (rest.length && (i === 1 || load(part) < size)) part.push(rest.shift());
      const before = shares.at(-1);
      if (before && load(before) + load(part) <= most * 1.15) before.push(...part);
      else shares.push(part);
    }
  }
  return shares;
}

async function drawSome(items, name, { claude, kept, correct, about, places, page }) {
  const tools = fill('drawing-tools.md', { example: read('example.js').toString('utf8').trim() });
  const task = (some) => text(fill('drawings.md', { ...about, tools, units: places.filter((_, u) => some.some((item) => item.unit === u + 1)).join('\n'), work: some.map((item) => item.brief).join('\n\n') }));
  const ask = async (step, content, most, more = 0) => readable(readSet(await kept(step, () => claude.write(step, content, most, more))), correct);

  let set = await ask(name, [...styleExamples(), task(items)], MOST, 1);
  const missing = items.filter(({ id }) => !set.pieces.some(({ ids }) => ids.includes(id)));
  if (missing.length) {
    console.log(`  -> ${name}: ${missing.length} are missing (${missing.map(({ id }) => id).join(', ')}); asking for them`);
    const rest = await ask(`${name}, the missing ones`, [...styleExamples(), task(missing)], MOST);
    set = { shared: set.shared, pieces: [...set.pieces, ...rest.pieces.map((piece) => withOwn(rest.shared, piece))] };
  }
  if (!canLook) return codeOf(set);

  // The second look, with pictures. If something still doesn't work after that, one more try without them.
  const ids = items.map(({ id }) => id);
  const open = (some, pictures) => lookAtDrawings(page(codeOf(some)), ids, { pictures });
  const list = (found, kind) => [...found].flatMap(([id, seen]) => seen[kind].map((what) => `${id}: ${what}`));
  const say = (found) => `${ids.filter((id) => found.get(id).errors.length).length} of ${ids.length} don't work, ${ids.filter((id) => found.get(id).faults.length).length} may not look right`;
  try {
    let { found, pictures } = await open(set, true);
    console.log(`  -> ${name}: tried every drawing. ${say(found)}`);
    for (let round = 1; round === 1 || (round === 2 && list(found, 'errors').length); round++) {
      const step = `${name}, ${round === 1 ? 'second look' : 'last corrections'}`;
      const mine = text(`Your scripts:\n\n${writeSet(set)}`);
      const next = await ask(step, round === 1
        ? [...styleExamples(), task(items), mine, ...gallery(pictures), text(fill('look-drawings.md', { ...about, pictures: pictures.length, found: whatItFound(list(found, 'errors'), list(found, 'faults')) }))]
        : [task(items), mine, text(`Some of these drawings still don't work. Our browser found:\n\n${bullets(list(found, 'errors'))}\n\nAnswer with the complete new script for each of them, and nothing else.`)], MOST_AGAIN);
      if (!next.pieces.length && !next.shared) continue;
      const again = new Set(next.pieces.flatMap((piece) => piece.ids));
      const newer = { shared: next.shared || set.shared, pieces: [...set.pieces.filter((piece) => !piece.ids.every((id) => again.has(id))), ...next.pieces] };
      const after = await open(newer, false);
      // A drawing that got worse stays as it was
      const count = (all, id) => all.get(id).errors.length * 10 + all.get(id).faults.length;
      const worse = ids.filter((id) => count(after.found, id) > count(found, id) + 1);
      console.log(`  -> ${step}: ${again.size} drawn again${worse.length ? `, ${worse.length} of them got worse and stay as they were` : ''}. ${say(after.found)}`);
      if (worse.length > ids.length / 2) break;
      newer.pieces.push(...set.pieces.filter((piece) => piece.ids.some((id) => worse.includes(id))).map((piece) => (next.shared ? withOwn(set.shared, piece) : piece)));
      for (const id of worse) after.found.set(id, found.get(id));
      [set, found] = [newer, after.found];
    }
  } catch (err) {
    console.log(`  -> ${name}: the second look didn't work (${err.message}). The drawings stay as they were`);
  }
  return codeOf(set);
}

// ---------- Scripts
export function readSet(answer) {
  const set = { shared: '', pieces: [] };
  for (const [, name, code] of answer.matchAll(/<script\b[^>]*\bdata-for=["']([^"']+)["'][^>]*>([\s\S]*?)<\/script>/g)) {
    if (name.trim() === 'shared') set.shared += `${code.trim()}\n`;
    else set.pieces.push({ ids: name.split(/[\s,]+/).filter(Boolean), code: code.trim() });
  }
  return set;
}
const writeSet = ({ shared, pieces }) => [{ ids: ['shared'], code: shared.trim() }, ...pieces].filter(({ code }) => code).map(({ ids, code }) => `<script data-for="${ids.join(' ')}">\n${code}\n</script>`).join('\n');

// A piece that brings along the functions it needs, because the others have different ones with the same names
const withOwn = (shared, { ids, code }) => ({ ids, code: shared ? `{\n${shared}\n${code}\n}` : code });

// Each set has a room of its own, so that two artists can use the same names. A mistake in one drawing doesn't stop the rest.
const guarded = (name, code) => `try {\n${code}\n} catch (err) { setTimeout(() => { throw new Error('the script ${name}: ' + err.message); }); }`;
export const codeOf = ({ shared, pieces }) => `(() => { const { ${PEN} } = pen; ${guarded('shared', `${shared}\n${pieces.map(({ ids, code }) => guarded(ids.join(' '), code)).join('\n')}`)} })();`;

// Has the scripts corrected that a browser couldn't read, or leaves them out. Nothing is run here.
export async function readable({ shared, pieces }, correct) {
  const runs = (set) => { try { return Boolean(new vm.Script(codeOf(set))); } catch { return false; } };
  const fix = async (name, code, inSet) => {
    if (runs(inSet(code))) return code;
    const better = await correct(`<script>${code}</script>`).then((html) => html.slice('<script>'.length, -'</script>'.length), () => '');
    if (better && runs(inSet(better))) return better;
    console.log(`  -> A browser can't read the script "${name}", so it's left out`);
    return '';
  };
  return {
    shared: await fix('shared', shared, (code) => ({ shared: code, pieces: [] })),
    pieces: (await Promise.all(pieces.map(async ({ ids, code }) => ({ ids, code: await fix(ids.join(' '), code, (c) => ({ shared: '', pieces: [{ ids: ['x'], code: c }] })) })))).filter(({ code }) => code),
  };
}
