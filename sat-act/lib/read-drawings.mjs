// Reads what the drawings in a finished study guide say, so that their facts can be checked (scripts/guide/facts.mjs).
// Goes to every lesson, presses each of its buttons, moves each slider step by step and writes down all the words and
// numbers that are there then. Nothing is sent anywhere.
//
// Lessons are found from the buttons with data-unit: what they open is a lesson, and so is what the buttons on a lesson's
// screen open, as long as it's still among the lessons. Windows that a button in the header opens, such as a periodic
// table, are read too. There, a color often says what something is, so the colors are put into words.
import { open, start, withBrowser } from './look.mjs';

const MOST_PLACES = 60;
const MOST_POSITIONS = 40; // for one drawing

// places: [{ title, kind: 'lesson' | 'window', positions: [{ how, says: [words, …] }], colors: [{ how, says }], code: [[from, to], …] }]
//   how    what was pressed or moved to get there; for a color, what the legend says about it
//   code   the parts of the file that belong to this place: what ran for it and hardly for any other, the lists that this
//          uses, and the lines with its own words
// errors: where the page's code stopped, or showed "NaN" and the like
export function readDrawings(html) {
  return withBrowser(async (browser) => {
    const errors = new Set();
    let at = 'the first screen';
    const page = await open(browser, html, { viewport: { width: 1280, height: 860 } }, (message) => errors.add(`the code stops on "${at}": ${message}`), { settled, words, controls, place, press, explore, colorsHere });
    const ran = await watchCode(page, html);
    const ways = await page.evaluate(() => buttonsOf('view').map(([name]) => name));
    const places = [];

    // The screens that data-unit opens, and from there the next ones. A way is the list of buttons that lead to a place.
    const [queue, units] = [[], new Set()];
    for (const view of ways.length ? ways : [undefined]) {
      if (view !== undefined) await page.evaluate((way) => press(way), [{ kind: 'view', name: view }]);
      for (const name of await page.evaluate(() => buttonsOf('unit').map(([unit]) => unit))) {
        if (!units.has(name)) queue.push({ way: [...(view === undefined ? [] : [{ kind: 'view', name: view }]), { kind: 'unit', name }] });
        units.add(name);
      }
    }
    const known = []; // the places that were read, and those that are in the queue
    while (queue.length && places.length < MOST_PLACES) {
      const { way, found } = queue.shift();
      at = way.map(({ name }) => name).join(', ');
      const go = () => page.evaluate((steps) => press(steps), way);
      if (!await go()) { // the page may be somewhere without these buttons
        await start(page);
        if (!await go()) continue;
      }
      const here = await page.evaluate(() => place());
      if (!here.drawing || known.some((other) => other !== found && same(other, here))) continue;
      if (!found) known.push(here);
      at = here.title || at;
      ran.begin();
      const { positions, others, colors } = await page.evaluate(([steps, most]) => explore(steps, most), [way, MOST_POSITIONS]);
      places.push({ title: at, kind: 'lesson', positions, colors, ran: ran.own() });
      for (const { step, place: next } of others) {
        if (known.some((one) => same(one, next))) continue;
        known.push(next);
        queue.push({ way: [...way, step], found: next });
      }
    }

    // Windows over the page
    await start(page);
    for (const name of await page.evaluate(() => controls(document.body).filter(({ e }) => !e.closest('main, nav') && !e.matches('[data-view], [data-unit], [data-start]')).map(({ name: n }) => n).filter((n) => !/reset|erase|clear/i.test(n)))) {
      at = name;
      await start(page);
      ran.begin();
      const window = await page.evaluate(async (button) => {
        const [before, colored] = [new Set(words(document.body)), JSON.stringify(colorsHere(document.body))];
        const { e } = controls(document.body).find((c) => c.name === button && !c.e.closest('main, nav')) || {};
        await ranHere(false);
        e?.click();
        await settled();
        await ranHere(true);
        return { says: words(document.body).filter((w) => !before.has(w)), colors: colorsHere(document.body).filter((color) => !colored.includes(JSON.stringify(color))) };
      }, name);
      if (window.says.length > 10 || window.colors.length) places.push({ title: name, kind: 'window', positions: [{ how: 'when it opens', says: window.says }], colors: window.colors, ran: ran.own() });
    }
    await page.context().close();
    for (const { title, positions } of places) {
      for (const { how, says } of positions) {
        const odd = says.find((text) => /\b(undefined|NaN|Infinity)\b|\[object \w+\]/.test(text) && !html.includes(text));
        if (odd) errors.add(`"${title}" shows "${odd.slice(0, 60)}" (${how})`);
      }
    }
    const times = new Uint8Array(html.length); // in how many places each character ran
    for (const { ran: own } of places) for (let i = 0; i < own.length; i++) times[i] += own[i];
    return { places: places.map(({ ran: own, ...rest }) => ({ ...rest, code: codeOf(rest, own, times, html) })), errors: [...errors] };
  });
}

const same = (a, b) => {
  const [one, two] = [new Set(a.beside), new Set(b.beside)];
  const both = [...one].filter((w) => two.has(w)).length;
  const alike = both / Math.max(1, one.size + two.size - both);
  return a.title === b.title ? alike > 0.35 : alike > 0.8;
};

// Which parts of the file ran, by the browser's own bookkeeping. The page itself says when: ranHere(true) adds what ran
// since the last time to the place that is being read, ranHere(false) forgets it.
async function watchCode(page, html) {
  const cdp = await page.context().newCDPSession(page);
  const scripts = new Map(); // where each script of the page begins in the file
  let own;
  cdp.on('Debugger.scriptParsed', ({ scriptId, url }) => { if (url === page.url()) scripts.set(scriptId, undefined); });
  await cdp.send('Debugger.enable');
  await cdp.send('Profiler.enable');
  await cdp.send('Profiler.startPreciseCoverage', { callCount: true, detailed: true });
  await page.exposeFunction('ranHere', async (keep) => {
    const { result } = await cdp.send('Profiler.takePreciseCoverage');
    if (!keep) return;
    const on = new Uint8Array(html.length);
    for (const { scriptId, functions } of result) {
      if (!scripts.has(scriptId)) continue;
      if (scripts.get(scriptId) === undefined) {
        const { scriptSource } = await cdp.send('Debugger.getScriptSource', { scriptId }).catch(() => ({}));
        scripts.set(scriptId, scriptSource ? html.indexOf(scriptSource) : -1);
      }
      const begin = scripts.get(scriptId);
      if (begin === -1) continue;
      // From the outer functions to the inner ones, and in each from the whole to its parts that didn't run
      for (const { ranges } of functions) for (const { startOffset, endOffset, count } of ranges) on.fill(count ? 1 : 0, begin + startOffset, begin + endOffset);
    }
    for (let i = 0; i < on.length; i++) own[i] |= on[i];
  });
  return { begin: () => { own = new Uint8Array(html.length); }, own: () => own };
}

function codeOf({ title, positions }, own, times, html) {
  const parts = [];
  const add = (from, to) => parts.push([html.lastIndexOf('\n', from - 1) + 1, html.indexOf('\n', to - 1) + 1 || html.length]);
  for (let from = 0; from < html.length;) {
    const to = html.indexOf('\n', from) + 1 || html.length;
    let mine = 0;
    for (let i = from; i < to; i++) if (own[i] && times[i] < 3 && html[i] > ' ') mine++;
    if (mine > 3) add(from, to);
    from = to;
  }

  const used = parts.map(([from, to]) => html.slice(from, to)).join('');
  for (const { 0: line, 1: indent, 2: name, 3: bracket, index } of html.matchAll(/^([ \t]{0,2})(?:const|let|var)\s+([\w$]+)\s*=\s*([[{]).*$/gm)) {
    if (!used.match(/[\w$]+/g)?.includes(name)) continue;
    const closing = bracket === '[' ? ']' : '}';
    const whole = line.split(bracket).length === line.split(closing).length;
    const end = whole ? index + line.length : html.indexOf(`\n${indent}${closing}`, index) + indent.length + 2;
    if (end > index && end - index < 12000) add(index, end);
  }

  for (const text of new Set([title, ...positions.flatMap(({ says }) => says)])) {
    if (text.length < 6) continue;
    for (const written of new Set([text, text.replace(/&/g, '&amp;')])) {
      const at = [];
      for (let i = html.indexOf(written); i !== -1 && at.length < 3; i = html.indexOf(written, i + 1)) at.push(i);
      if (at.length < 3) for (const i of at) add(i, i + written.length);
    }
  }

  // Parts that touch, or have only a few lines in between, become one
  const together = [];
  for (const [from, to] of parts.sort((a, b) => a[0] - b[0])) {
    const last = together.at(-1);
    if (last && (from <= last[1] || html.slice(last[1], from).split('\n').length < 5)) last[1] = Math.max(last[1], to);
    else together.push([from, to]);
  }
  return together;
}

// The rest runs inside the page.

// Waits until the page has finished what a click started. What fades or slides in is at its end at once.
function settled() {
  return new Promise((done) => {
    const from = performance.now();
    let last = from;
    const watch = new MutationObserver(() => { last = performance.now(); });
    watch.observe(document.documentElement, { subtree: true, childList: true, characterData: true, attributes: true });
    const look = () => {
      const now = performance.now();
      if (now - last < 25 && now - from < 250) return setTimeout(look, 10);
      watch.disconnect();
      for (const motion of document.getAnimations()) {
        try { motion.finish(); } catch { motion.cancel(); } // one without an end
      }
      return done();
    };
    setTimeout(look, 10);
  });
}

// All words that can be seen in "root", each piece of text by itself. Not what is written on its buttons.
function words(root) {
  const out = [];
  const visit = (e) => {
    if (!(e instanceof Element) || /^(script|style|title|desc|defs|select|option|noscript)$/i.test(e.tagName)) return;
    if (!e.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })) return;
    if (e instanceof HTMLElement && e.matches('button, [role="button"], nav') && !e.querySelector('svg text')) return;
    const own = [...e.childNodes].some((n) => n.nodeType === 3 && /[\p{L}\p{N}]/u.test(n.textContent));
    if (own || e.tagName === 'text') out.push((e.innerText ?? e.textContent).replace(/\s+/g, ' ').trim());
    else [...e.children].forEach(visit);
  };
  visit(root);
  return out.filter(Boolean);
}

// What can be pressed in "root": buttons, boxes to tick, menus, and parts of a drawing with a hand as mouse pointer
function controls(root) {
  const hand = (e) => getComputedStyle(e).cursor === 'pointer';
  const all = [...root.querySelectorAll('button, [role="button"], [role="tab"], summary, input[type="checkbox"], input[type="radio"], select, svg *')]
    .filter((e) => e.checkVisibility() && !e.disabled && (!(e instanceof SVGElement) || (hand(e) && !hand(e.parentElement) && !e.closest('button, [role="button"]:not(svg *)'))));
  const seen = new Map();
  return all.map((e) => {
    const text = (e.innerText ?? e.textContent ?? '').trim() || e.ariaLabel || e.closest('label')?.innerText || Object.values(e.dataset).join(' ') || e.tagName;
    const label = text.replace(/\s+/g, ' ').slice(0, 60);
    const nth = seen.get(label) || 0;
    seen.set(label, nth + 1);
    return { e, name: nth ? `${label} (${nth + 1})` : label };
  });
}

// Where we are: the title, whether there is a drawing, and the words that aren't in it or on a button
function place() {
  const main = document.querySelector('main') || document.body;
  const seen = (e) => e.checkVisibility() && e.getBoundingClientRect().width > 0;
  const drawing = [...main.querySelectorAll('svg, canvas')].some((e) => seen(e) && e.getBoundingClientRect().width >= 200 && e.getBoundingClientRect().height >= 120);
  const title = [...main.querySelectorAll('h1, h2, h3, h4')].filter(seen).map((e) => [e.innerText.replace(/\s+/g, ' ').trim(), parseFloat(getComputedStyle(e).fontSize)]).filter(([text]) => text).sort((a, b) => b[1] - a[1])[0]?.[0] || '';
  const beside = words(main).filter((text) => ![...main.querySelectorAll('svg text')].some((e) => e.textContent.trim() === text)).join(' ').toLowerCase().match(/[\p{L}\p{N}]+/gu) || [];
  return { title, drawing, beside, among: buttonsOf('unit').length > 0 };
}

// Presses the buttons of a way, one after the other. false if one isn't there.
async function press(way) {
  const plain = (name) => name.replace(/[^\p{L}\p{N}]+/gu, ' ').trim() || name; // "2. Density" may be "✓ 2. Density" by now
  for (const { kind, name } of way) {
    const main = document.querySelector('main') || document.body;
    const all = kind === 'control' ? controls(main).map((c) => [c.name, c.e]) : buttonsOf(kind);
    const exact = all.filter(([other]) => other === name);
    const fit = (exact.length ? exact : all.filter(([other]) => plain(other) === plain(name))).map(([, e]) => e);
    const e = fit.find((x) => x.checkVisibility()) || fit[0];
    if (!e) return false;
    if (e.click) e.click();
    else e.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
    await settled();
  }
  return true;
}

// Everything that can be done on this lesson's screen. others: buttons that lead to another lesson.
async function explore(way, most) {
  const main = () => document.querySelector('main') || document.body;
  const alike = (a, b) => { const [one, two] = [new Set(a), new Set(b)], both = [...one].filter((w) => two.has(w)).length; return both / Math.max(1, one.size + two.size - both); };
  const home = place();
  const positions = [];
  const note = (how) => {
    const says = words(main());
    if (positions.length < most && !positions.some((p) => p.says.join('|') === says.join('|'))) positions.push({ how, says });
  };
  const sliders = () => [...main().querySelectorAll('input[type="range"]')].filter((e) => e.checkVisibility());
  const named = (e, i) => (e.ariaLabel || e.labels?.[0]?.innerText || e.closest('label, div')?.innerText || '').split(/[:=]/)[0].replace(/\s+/g, ' ').trim().slice(0, 40) || `slider ${i + 1}`;
  async function slide(after) {
    for (let i = 0; i < sliders().length; i++) {
      const [{ min, max, step, value }, name] = [sliders()[i], named(sliders()[i], i)];
      const [low, high] = [Number(min || 0), Number(max || 100)];
      const size = Number(step) || (step === 'any' ? (high - low) / 10 : 1);
      const all = Math.max(1, Math.round((high - low) / size));
      const count = all <= 20 ? all : 10;
      const move = async (to) => {
        const e = sliders()[i];
        if (!e) return false;
        e.value = to;
        for (const type of ['input', 'change']) e.dispatchEvent(new Event(type, { bubbles: true }));
        await settled();
        return true;
      };
      for (let k = 0; k <= count && positions.length < most; k++) {
        const to = Number((low + Math.round((k * all) / count) * size).toFixed(6));
        if (!await move(to)) break;
        note(`${after}${after ? ', then ' : ''}slider "${name}" at ${to}`);
      }
      await move(value);
    }
  }

  const others = [];
  await ranHere(false);
  note('at the start');
  await slide('');
  // The other units have their own turn
  const unit = way.find(({ kind }) => kind === 'unit').name;
  const names = controls(main()).filter(({ e }) => !e.matches('[data-view], [data-start]') && !e.closest('nav') && (e.dataset.unit ?? unit) === unit).map(({ name }) => name);
  for (const name of names.slice(0, 80)) {
    const { e } = controls(main()).find((c) => c.name === name) || {};
    if (!e) continue;
    const [before, screen] = [words(main()).join('|'), location.hash];
    await ranHere(true);
    const options = e.tagName === 'SELECT' ? [...e.options].map((o) => o.value) : [undefined];
    for (const option of options) {
      if (option !== undefined) { e.value = option; e.dispatchEvent(new Event('change', { bubbles: true })); }
      else if (e.click) e.click();
      else e.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
      await settled();
      const now = place();
      const likeHome = alike(home.beside, now.beside);
      if (!now.among || !now.drawing || likeHome < 0.4 || (now.title !== home.title && likeHome < 0.8)) {
        // Somewhere else: a lesson, if the row of units is still there. Then back to where we were.
        if (now.among && now.drawing) others.push({ step: { kind: 'control', name }, place: now });
        if (location.hash !== screen) location.hash = screen;
        const back = await press(way);
        await ranHere(false);
        if (!back) return { positions, others, colors: colorsHere(main()) };
        break;
      }
      if (words(main()).join('|') === before && option === undefined) break; // nothing that can be read has changed
      const how = option === undefined ? `after "${name}"` : `"${option}" chosen`;
      note(how);
      await slide(how);
    }
  }
  await ranHere(true);
  return { positions, others, colors: colorsHere(main()) };
}

// Tables of colored boxes: which boxes have the same color, and what the legend says about it
function colorsHere(root) {
  const seen = (e) => e.checkVisibility() && e.getBoundingClientRect().width > 0;
  const text = (e) => (e.innerText ?? e.textContent).replace(/\s+/g, ' ').trim();
  const color = (e) => { const c = getComputedStyle(e).backgroundColor; return /, 0\)$/.test(c) ? '' : c; };
  const found = [];
  for (const table of root.querySelectorAll('*')) {
    const boxes = [...table.children].filter((e) => e instanceof HTMLElement && seen(e) && color(e) && text(e) && text(e).length < 40);
    if (boxes.length < 12) continue;
    const groups = Map.groupBy(boxes, color);
    if (groups.size < 2) continue;
    let legend = []; // the closest one
    for (let around = table.parentElement; around && new Set(legend.map(color)).size < 2; around = root.contains(around.parentElement) && around.parentElement) {
      legend = [...around.querySelectorAll('*')].filter((e) => e instanceof HTMLElement && !table.contains(e) && !e.contains(table) && seen(e) && groups.has(color(e)) && text(e) && text(e).length < 40);
    }
    for (const [c, members] of groups) {
      const names = [...new Set(legend.filter((e) => color(e) === c).map(text))];
      found.push({ how: names.length ? `the color of "${names.join('" and "')}"` : 'a color that the legend doesn\'t explain', says: members.map(text) });
    }
  }
  return found;
}
