// Opens a finished page in a browser the way a student would: every screen and every lesson, on a laptop and on a phone.
// Takes pictures, presses the buttons, and lists what a program can see is wrong. Nothing is sent anywhere.
//
// It finds its way by the attributes the page was asked to have: data-view (main menu), data-unit (opens a lesson) and
// data-start (starts a quiz, a game or the exam). Without data-view, the buttons in <nav> are the main menu.
//
// lookAtDrawings does the same for the drawings of a study guide (scripts/guide), one by one.
import fs from 'node:fs';
import { chromium } from 'playwright-core';

export const BROWSER = [process.env.BROWSER_PATH, '/usr/bin/chromium', '/usr/bin/google-chrome', '/opt/pw-browsers/chromium'].find((file) => file && fs.existsSync(file));
const ADDRESS = 'https://page.test/';
const FROM_ELSEWHERE = /^https:\/\/(fonts\.googleapis\.com|fonts\.gstatic\.com|cdn\.tailwindcss\.com)\//;
const SIZES = {
  // The laptop pictures are three quarters of their real size: still easy to read, for half the price.
  laptop: { viewport: { width: 1280, height: 860 }, deviceScaleFactor: 0.75 },
  phone: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true },
};
const LIMIT_MINUTES = 5;
const MOST_FAULTS = 60;

export const canLook = Boolean(BROWSER);

// Runs work(browser), and closes the browser after it. One at a time: the test builder is a small computer.
let last = Promise.resolve();
export function withBrowser(work) {
  const run = async () => {
    const env = Object.fromEntries(['PATH', 'HOME'].filter((name) => process.env[name]).map((name) => [name, process.env[name]])); // not the builder's keys
    const proxy = process.env.HTTPS_PROXY && { server: process.env.HTTPS_PROXY };
    const browser = await chromium.launch({ executablePath: BROWSER, env, proxy });
    let timer;
    const tooLong = new Promise((_, reject) => { timer = setTimeout(() => reject(new Error(`looking at the page took over ${LIMIT_MINUTES} minutes`)), LIMIT_MINUTES * 60000); });
    try {
      return await Promise.race([work(browser), tooLong]);
    } finally {
      clearTimeout(timer);
      await browser.close();
    }
  };
  last = last.catch(() => {}).then(run);
  return last;
}

// errors: what doesn't work. faults: what looks wrong. pictures: JPEG, laptop screens one by one, phone screens five in a
// row. most: how many screens it goes to.
export function lookAt(html, { pictures = true, most = 24 } = {}) {
  return withBrowser(async (browser) => {
    const shots = { laptop: [], phone: [] };
    const look = (size) => walk(browser, html, size, most, async (page, name) => {
      if (pictures) shots[size].push({ name, jpeg: await picture(page, size === 'phone' ? 1500 : 2300) });
      return [...await page.evaluate(faultsHere, size), ...(size === 'phone' ? await page.evaluate(tallHeader) : [])];
    });
    const press = () => walk(browser, html, 'laptop', most, (page) => page.evaluate(pressEverything));
    const ask = async () => {
      const page = await open(browser, html, SIZES.laptop, () => {});
      const wrong = await page.evaluate(wrongQuestions).catch((err) => ({ errors: [`the questions can't be read: ${err.message.split('\n')[0]}`], faults: [] }));
      await page.context().close();
      return wrong;
    };
    const [laptop, phone, pressed, questions] = await Promise.all([look('laptop'), look('phone'), press(), ask()]);
    const once = (where, { found }) => {
      const first = new Map(); // a fault that is on every screen is told once
      for (const { name, wrong } of found) for (const fault of wrong) if (!first.has(fault)) first.set(fault, `${where}, ${name}: ${fault}`);
      return [...first.values()];
    };
    return {
      screens: laptop.found.map(({ name }) => name),
      errors: [...new Set([...laptop.errors, ...phone.errors, ...pressed.errors, ...once('pressing the buttons', pressed), ...questions.errors])],
      faults: [...questions.faults, ...once('laptop', laptop), ...once('phone', phone)].slice(0, MOST_FAULTS),
      pictures: pictures ? [...shots.laptop.map(({ name, jpeg }) => ({ title: `Laptop: ${name}`, jpeg })), ...await inRows(browser, shots.phone)] : [],
    };
  });
}

// Opens the page in a window of its own. It has no saved progress, also when it is started again. helpers: functions that
// the ones which run inside the page call there, by name.
export async function open(browser, html, options, onError, helpers = {}) {
  const context = await browser.newContext({ ...options, reducedMotion: 'reduce', serviceWorkers: 'block' });
  const page = await context.newPage();
  page.setDefaultTimeout(8000);
  page.on('pageerror', (err) => onError(err.message));
  page.on('dialog', (dialog) => dialog.dismiss().catch(() => {}));
  await page.route('**/*', (route) => {
    const url = route.request().url();
    if (url === ADDRESS) return route.fulfill({ contentType: 'text/html; charset=utf-8', body: html });
    return FROM_ELSEWHERE.test(url) ? route.continue() : route.abort();
  });
  await page.addInitScript(`localStorage.clear(); sessionStorage.clear(); Object.assign(window, { ${Object.entries({ buttonsOf, drawingFaults, ...helpers }).map(([name, code]) => `${name}: ${code}`).join(', ')} })`);
  await start(page);
  return page;
}

// Loads the page and waits until its fonts are there and its own code has started.
export async function start(page) {
  await page.goto(ADDRESS, { waitUntil: 'load', timeout: 45000 });
  await page.addStyleTag({ content: '*, ::before, ::after { transition-duration: 1ms !important; transition-delay: 0s !important }' }); // or a button is measured halfway to its new color
  await page.evaluate(() => Promise.race([Promise.all([document.fonts.ready, typeof hub === 'object' && hub.ready]), new Promise((r) => { setTimeout(r, 4000); })]));
}

// Goes to every screen once and calls visit(page, name) there, which returns a list of what is wrong.
async function walk(browser, html, size, most, visit) {
  const [found, errors] = [[], new Set()];
  let at = 'the first screen';
  const page = await open(browser, html, SIZES[size], (message) => errors.add(`the code stops on "${at}": ${message}`));
  const names = (kind) => page.evaluate((k) => [...new Set(buttonsOf(k).map(([name]) => name))], kind);
  const press = async (kind, name) => {
    at = name;
    const there = await page.evaluate(([k, n]) => {
      const same = buttonsOf(k).filter(([other]) => other === n).map(([, e]) => e);
      const e = same.find((x) => x.checkVisibility()) || same[0];
      if (e?.click) e.click();
      else e?.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })); // a part of a drawing has no click()
      window.scrollTo(0, 0);
      return Boolean(e);
    }, [kind, name]);
    if (there) await page.waitForTimeout(300);
    return there;
  };
  // Through the main menu to a lesson, a quiz or a game. Where the last game is still open instead of the list with the
  // others, their buttons aren't there. Then the page starts again.
  const go = async ({ view, kind, name }) => {
    const pressBoth = async () => (!view || await press('view', view)) && (!kind || press(kind, name));
    if (await pressBoth()) return true;
    await start(page);
    return pressBoth();
  };

  // Where to go: the whole main menu, then the first of each kind of thing that can be opened (a lesson, a quiz, the
  // cards, the exam), then the second of each, and so on. "quiz 2" and "quiz-gases" are the same kind as "quiz 1".
  const views = await names('view');
  const stops = views.length ? views.map((view) => ({ view })) : [{}];
  const [known, more] = [new Set(), []];
  for (const kind of ['unit', 'start']) {
    for (const view of views) {
      await go({ view });
      for (const name of await names(kind)) {
        if (known.has(kind + name)) continue;
        known.add(kind + name);
        const like = `${kind} ${name.match(/^\p{L}*/u)[0].toLowerCase()}`;
        more.push({ view, kind, name, like, before: more.filter((stop) => stop.like === like).length });
      }
    }
  }
  stops.push(...more.sort((a, b) => a.before - b.before));

  const shown = { view: new Set(), unit: new Set(), start: new Set() };
  const visits = stops.slice(0, most);
  for (const { view, kind, name } of visits) {
    if (!await go({ view, kind, name })) continue;
    const title = [view ?? 'the first screen', kind && `${kind} "${name}"`].filter(Boolean).join(', ');
    const { text, empty, odd } = await page.evaluate(whatItShows);
    shown[kind ?? 'view'].add(text);
    if (empty) errors.add(`"${title}" shows nothing`);
    // "The slope is undefined" can be right. It isn't when those words are nowhere in the file.
    for (const words of odd) if (!html.includes(words)) errors.add(`"${title}" shows "${words}"`);
    found.push({ name: title, wrong: await visit(page, title) });
  }
  for (const [kind, texts] of Object.entries(shown)) {
    const pressed = visits.filter((stop) => (stop.kind ?? 'view') === kind).length;
    if (pressed > 1 && texts.size === 1) errors.add(`none of the ${pressed} buttons with data-${kind} changes what is shown`);
  }
  await page.context().close();
  return { found, errors: [...errors] };
}

async function picture(page, tallest) {
  const { width, height } = await page.evaluate(() => ({ width: document.documentElement.clientWidth, height: document.documentElement.scrollHeight }));
  return page.screenshot({ type: 'jpeg', quality: 72, fullPage: true, animations: 'disabled', clip: { x: 0, y: 0, width, height: Math.min(height, tallest) } });
}

async function inRows(browser, shots) {
  const page = await browser.newPage({ viewport: { width: 2010, height: 900 } });
  const rows = [];
  for (let i = 0; i < shots.length; i += 5) {
    const five = shots.slice(i, i + 5);
    await page.setContent(`<body style="margin:0;display:flex;gap:15px;align-items:flex-start;background:#777">${five.map(({ jpeg }) => `<img src="data:image/jpeg;base64,${jpeg.toString('base64')}">`).join('')}`);
    rows.push({ title: `Phone, from left to right: ${five.map(({ name }) => name).join(' | ')}`, jpeg: await page.screenshot({ type: 'jpeg', quality: 72, fullPage: true }) });
  }
  await page.close();
  return rows;
}

// Tries the drawings of a study guide (scripts/guide) one by one, in every state their controls allow. ids: stops ("3.2")
// and questions ("q12"). found: for each id its errors (what doesn't work) and faults (what looks wrong). pictures: several
// drawings on each, every stop at its start and changed, every question without and with its solution.
export function lookAtDrawings(html, ids, { pictures = true } = {}) {
  return withBrowser(async (browser) => {
    const loading = [];
    const page = await open(browser, html, { viewport: { width: 1700, height: 900 } }, (message) => loading.push(message));
    const [found, views] = [new Map(), []];
    for (const id of ids) {
      const seen = await page.evaluate(tryDrawing, id);
      if (!seen.views.length) seen.errors.push(...loading.filter((message) => { const [, name = 'shared'] = message.match(/^the script (.+?): /) || []; return name === 'shared' || name.split(' ').includes(id); }));
      found.set(id, { errors: seen.errors, faults: seen.faults });
      views.push(seen.views);
    }
    const sheets = [];
    if (pictures) {
      for (const [kind, columns, width, most] of [['a stop', 2, 600, 3], ['a question', 4, 400, 10]]) {
        const same = views.filter((pair) => pair[0]?.kind === kind);
        for (let i = 0; i < same.length; i += most) {
          const some = same.slice(i, i + most);
          const clip = await page.evaluate(showTogether, { views: some.flat(), columns, width });
          sheets.push({ title: `Drawings ${some.map(([{ id }]) => id).join(', ')}`, jpeg: await page.screenshot({ type: 'jpeg', quality: 78, fullPage: true, clip }) });
        }
      }
    }
    return { found, pictures: sheets };
  });
}

// The rest runs inside the page.

function buttonsOf(kind) {
  if (kind !== 'view') return [...document.querySelectorAll(`[data-${kind}]`)].filter((e) => e.checkVisibility()).map((e) => [e.dataset[kind], e]);
  const marked = [...document.querySelectorAll('[data-view]')].filter((e) => e.matches('button, a, [role="tab"]'));
  if (marked.length) return marked.map((e) => [e.dataset.view, e]);
  return [...document.querySelectorAll('nav button, nav a, [role="tab"]')].map((e) => [e.textContent.trim().replace(/\s+/g, ' '), e]);
}

function whatItShows() {
  const main = document.querySelector('main') || document.body;
  const text = document.body.innerText;
  const drawn = [...main.querySelectorAll('svg, canvas, img')].some((e) => e.checkVisibility());
  return { text, empty: main.innerText.trim().length < 20 && !drawn, odd: [...new Set(text.match(/\S*[ \n]?(\bundefined\b|\bNaN\b|\[object \w+\])/g) || [])] };
}

// Scrolls down to see what is still at the top then. "sticky" in the code doesn't say that it really stays.
async function tallHeader() {
  window.scrollTo({ top: 500, behavior: 'instant' });
  await new Promise((r) => { setTimeout(r, 150); });
  const stays = scrollY > 250 && [...document.body.querySelectorAll('*')].filter((e) => /sticky|fixed/.test(getComputedStyle(e).position) && e.checkVisibility()).map((e) => e.getBoundingClientRect())
    .find(({ top, width, height }) => top > -2 && top < 2 && width > innerWidth * 0.8 && height > 130 && height < innerHeight * 0.6); // taller is a window over the page
  window.scrollTo({ top: 0, behavior: 'instant' });
  return stays ? [`the header stays on the screen and takes ${Math.round(stays.height)} of its ${innerHeight} pixels`] : [];
}

function faultsHere(size) {
  const phone = size === 'phone';
  const out = new Set();
  const seen = (e) => e.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true }) && e.getBoundingClientRect().width > 1;
  const quote = (text) => `"${text.trim().replace(/\s+/g, ' ').slice(0, 45)}"`;
  const style = (e) => getComputedStyle(e);
  const cuts = (e) => { for (let p = e; p && p !== document.body; p = p.parentElement) if (style(p).overflowX !== 'visible') return true; return false; };

  const wide = document.documentElement.clientWidth; // innerWidth grows when something sticks out on a phone
  const over = document.documentElement.scrollWidth - wide;
  if (over > 2) {
    const sticksOut = (e) => e.getBoundingClientRect().right > wide + 2;
    // A bar that is fixed to the screen grows with the page: it is never the cause itself
    const cause = [...document.body.querySelectorAll('*')].find((e) => sticksOut(e) && !sticksOut(e.parentElement) && seen(e) && !cuts(e.parentElement) && style(e).position !== 'fixed');
    out.add(`the page is ${over} pixels wider than the screen${cause ? `, because of <${cause.tagName.toLowerCase()} class="${cause.getAttribute('class') || ''}"> ${quote(cause.textContent)}` : ''}`);
  }

  // Text: too wide for its box, too small, or too close to the color behind it
  const channels = (color) => (color.match(/[\d.]+/g) || []).map(Number);
  const light = (rgb) => rgb.slice(0, 3).map((c) => c / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)).reduce((sum, c, i) => sum + c * [0.2126, 0.7152, 0.0722][i], 0);
  const behind = (e) => {
    for (let p = e; p; p = p.parentElement) {
      if (style(p).backgroundImage !== 'none' || p instanceof SVGElement) return null; // a color blend or a drawing: can't be said
      const rgb = channels(style(p).backgroundColor);
      if (rgb.length === 3) return rgb;
      if (rgb[3] > 0) return null;
    }
    return [255, 255, 255];
  };
  const small = [];
  const range = document.createRange();
  for (const e of document.body.querySelectorAll('*')) {
    if (e instanceof SVGElement || !seen(e)) continue;
    const words = [...e.childNodes].filter((n) => n.nodeType === 3 && n.textContent.trim());
    const own = words.map((n) => n.textContent).join('').trim();
    if (!own || !/[\p{L}\p{N}]/u.test(own)) continue;
    // Where the words themselves are, so that a badge on the corner of a button doesn't count
    const spots = words.map((n) => { range.selectNode(n); return range.getBoundingClientRect(); });
    let holder = e;
    while (!holder.clientWidth && holder.parentElement) holder = holder.parentElement; // a <span> has no box of its own
    const box = holder.getBoundingClientRect();
    if (!/auto|scroll/.test(style(holder).overflowX) && spots.some((s) => s.right > box.right + 3 || s.left < box.left - 3)) out.add(`the text ${quote(own)} is wider than its box`);
    for (let p = e; p && p !== document.body; p = p.parentElement) {
      if (/auto|scroll/.test(style(p).overflowY)) break;
      const { top, bottom } = p.getBoundingClientRect();
      if (style(p).overflowY !== 'visible' && spots.some((s) => s.top >= top - 2 && s.top < bottom - 4 && s.bottom > bottom + 6)) { out.add(`the text ${quote(own)} is cut off at the bottom`); break; }
    }
    if (parseFloat(style(e).fontSize) < (e.closest('sup, sub') ? 9.5 : 12.5) && own.length > 1) small.push(own);
    const [text, back] = [channels(style(e).color), behind(e)];
    if (back && text.length === 3) {
      const [a, b] = [light(text), light(back)].sort((x, y) => y - x);
      if ((a + 0.05) / (b + 0.05) < 2.6) out.add(`the text ${quote(own)} is hard to read: ${style(e).color} on rgb(${back.join(', ')})`);
    }
  }
  if (small.length) out.add(`${small.length} pieces of text are smaller than 13 pixels, such as ${quote(small[0])}`);
  if (phone) {
    const buttons = [...document.querySelectorAll('button, [role="button"], select, input:not([type="checkbox"]):not([type="radio"]):not([type="range"])')].filter(seen);
    const name = (e) => quote(e.textContent.trim() || e.ariaLabel || e.placeholder || e.tagName);
    const low = buttons.filter((e) => !(e instanceof SVGElement) && e.getBoundingClientRect().height < 32);
    if (low.length) out.add(`${low.length} buttons or boxes are less than 32 pixels tall, such as ${name(low[0])}`);
    const parts = buttons.filter((e) => e instanceof SVGElement && Math.min(e.getBoundingClientRect().height, e.getBoundingClientRect().width) < 16); // a periodic table can't have large ones
    if (parts.length) out.add(`${parts.length} parts of a drawing that can be tapped are smaller than 16 pixels, such as ${name(parts[0])}`);
    const zooms = [...document.querySelectorAll('input:not([type]), input[type="text"], input[type="number"], select, textarea')].filter((e) => seen(e) && parseFloat(style(e).fontSize) < 16);
    if (zooms.length) out.add(`${zooms.length} answer boxes have text smaller than 16 pixels, so an iPhone zooms in when one is tapped`);
  }

  for (const svg of document.body.querySelectorAll('svg')) {
    const { width } = svg.getBoundingClientRect();
    if (width < 90 || !seen(svg)) continue;
    if (svg.closest('.drawing, .figure')) { // from a study guide. These are checked one by one (lookAtDrawings), so here only their size counts
      const least = svg.viewBox.baseVal.width * (phone ? 0.5 : 0.65);
      if (width < least) out.add(`a drawing is only ${Math.round(width)} pixels wide, so its labels are hard to read. It needs ${Math.round(least)} or more`);
      continue;
    }
    const { wrong, tiny } = drawingFaults(svg, phone ? 10 : 11);
    [...wrong, tiny].filter(Boolean).forEach((fault) => out.add(fault));
  }
  return [...out];
}

// What is wrong with the labels in one drawing. tiny: labels that are less than "smallest" pixels tall.
function drawingFaults(svg, smallest) {
  const wrong = new Set();
  const style = (e) => getComputedStyle(e);
  const seen = (e) => e.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true }) && e.getBoundingClientRect().width > 1;
  const quote = (text) => `"${text.trim().replace(/\s+/g, ' ').slice(0, 45)}"`;
  // The box of a text has empty room around the letters, a lot of it in some fonts. This leaves that out.
  const pen = document.createElement('canvas').getContext('2d');
  const ink = (e, m) => {
    const box = e.getBoundingClientRect();
    pen.font = `${style(e).fontStyle} ${style(e).fontWeight} ${style(e).fontSize} ${style(e).fontFamily}`;
    const t = pen.measureText(e.textContent);
    if (box.height > 1.6 * (t.fontBoundingBoxAscent + t.fontBoundingBoxDescent) * m.a) return box; // more than one line
    const base = box.top + t.fontBoundingBoxAscent * m.a;
    const plain = Math.abs(t.width * m.a - box.width) < 2; // no smaller parts such as the 2 in CO₂
    const [left, right] = plain ? [box.left - t.actualBoundingBoxLeft * m.a, box.left + t.actualBoundingBoxRight * m.a] : [box.left, box.right];
    return new DOMRect(left, base - t.actualBoundingBoxAscent * m.a, right - left, (t.actualBoundingBoxAscent + t.actualBoundingBoxDescent) * m.a);
  };
  const frame = svg.getBoundingClientRect();
  const labels = [...svg.querySelectorAll('text')].filter((e) => e.textContent.trim() && seen(e)).map((e) => ({ e, m: e.getScreenCTM() })).filter(({ m }) => m && Math.abs(m.b) < 0.01).map(({ e, m }) => ({ e, name: quote(e.textContent), box: ink(e, m), size: parseFloat(style(e).fontSize) * m.a }));
  const rects = [...svg.querySelectorAll('rect')].map((rect) => ({ rect, b: rect.getBoundingClientRect() })).filter(({ b }) => b.width > 24 && b.width < frame.width * 0.7);
  labels.forEach(({ e, name, box }, i) => {
    const boxes = rects.filter(({ rect }) => rect.parentNode.contains(e)).map(({ b }) => b); // not a cloud behind it
    if (box.left < frame.left - 2 || box.right > frame.right + 2 || box.top < frame.top - 3 || box.bottom > frame.bottom + 3) wrong.add(`the label ${name} runs out of its drawing`);
    const [x, y] = [(box.left + box.right) / 2, (box.top + box.bottom) / 2];
    const [around] = boxes.filter((b) => b.left < x && b.right > x && b.top < y && b.bottom > y).sort((a, b) => a.width - b.width);
    if (around && box.width > around.width + 1 && box.width < around.width * 2) wrong.add(`the label ${name} is wider than its box`);
    for (const other of labels.slice(i + 1)) {
      const across = Math.min(box.right, other.box.right) - Math.max(box.left, other.box.left);
      const down = Math.min(box.bottom, other.box.bottom) - Math.max(box.top, other.box.top);
      if (across > 3 && down > 0.4 * Math.min(box.height, other.box.height) && name !== other.name && /[\p{L}\p{N}]/u.test(name + other.name)) wrong.add(`the labels ${name} and ${other.name} overlap`);
    }
  });
  const small = labels.filter((l) => l.size < smallest);
  return { wrong: [...wrong], tiny: small.length ? `${small.length} labels in a drawing are only ${Math.min(...small.map((l) => l.size)).toFixed(0)} pixels tall, such as ${small[0].name}` : '' };
}

// Everything a student can do with one drawing of a study guide. views: { id, kind, title, svg, paint }
function tryDrawing(id) {
  const [errors, faults] = [new Map(), new Map()]; // what is wrong, and where it was seen first
  const note = (list, what, how) => { if (!list.has(what)) list.set(what, how); };
  const plain = (text) => String(text ?? '').replace(/<[^>]*>/g, '').trim();
  const attempt = (how, run) => { try { return run(); } catch (err) { note(errors, err.message, how); return undefined; } };
  const [scene, picture] = [hub.scenes.get(id), hub.pictures.get(id)];
  if (!scene && !picture) return { errors: ['it is missing'], faults: [], views: [] };
  const question = [...GUIDE.questions, ...GUIDE.practice, ...GUIDE.exam].find((q) => q.id === id);
  const [w, h] = scene ? [600, 400] : picture.size;
  const paint = hub.paint(scene ? parseInt(id, 10) : question.unit);
  const box = document.createElement('div');
  box.style.cssText = `width:${w}px;${paint}`;
  box.className = 'drawing';
  document.body.replaceChildren(box);
  const draw = (how, run) => {
    const shapes = [attempt(how, run)].flat(3).filter(Boolean).join('');
    const odd = shapes.match(/\S*(NaN|undefined|Infinity|\[object \w+\])/);
    if (odd) note(errors, `it draws "${odd[0].slice(-60)}"`, how);
    box.innerHTML = pen.svg(w, h, shapes);
    if (!shapes) return '';
    const { wrong, tiny } = drawingFaults(box.firstChild, scene ? 17 : 15);
    [...wrong, tiny].filter(Boolean).forEach((what) => note(faults, what, how));
    return box.innerHTML;
  };
  const view = (title, svg) => ({ id, kind: scene ? 'a stop' : 'a question', title: `${id} ${title}`, svg, paint });
  const told = (list) => [...list].slice(0, 5).map(([what, how]) => (how ? `${what} (${how})` : what));
  const answer = (views) => ({ errors: told(errors), faults: told(faults), views });

  if (picture) {
    const tight = (text) => plain(text).replace(/\s/g, '');
    const open = draw('before it is solved', () => picture.draw(false, question, []));
    const labels = [...box.querySelectorAll('text')].map((e) => tight(e.textContent));
    for (const { number, unit } of question.parts) {
      const goal = tight(`${number}${[].concat(unit ?? [])[0]}`);
      if (number && unit && labels.includes(goal) && !tight(question.ask + JSON.stringify(question.table || '')).includes(goal)) note(faults, `it already shows the answer ${number} ${[].concat(unit)[0]}`, 'before it is solved');
    }
    return answer([view('open', open), view('solved', draw('with its solution', () => picture.draw(true, question, [])))]);
  }

  // A scene: first as it is, then after each thing a student can do, then sliders at both ends together with the rest
  const { start = {}, controls = [], tap, move, won } = scene;
  const after = (s, { how, run }) => { const next = structuredClone(s); attempt(how, () => run(next)); return next; };
  const show = (s, how) => {
    const before = JSON.stringify(s);
    const svg = draw(how, () => scene.draw(s));
    if (JSON.stringify(s) !== before) note(errors, 'draw() changes s', how);
    if (move) attempt(how, () => { move(box, s, 0); move(box, s, 0.7); });
    return svg;
  };
  const values = ({ from, to, step }, many) => {
    const [size, all] = step ? [step, Math.floor((to - from) / step + 1e-9)] : [(to - from) / 40, 40];
    const count = Math.max(1, Math.min(all, many));
    return Array.from({ length: count + 1 }, (_, i) => Number((from + Math.round((i * all) / count) * size).toFixed(6)));
  };
  const actions = (c, many) => {
    const name = plain(c.name);
    if (c.press) return [{ how: `after "${plain(c.press)}"`, run: (s) => c.does(s) }];
    if (c.pick) return c.pick.map((option) => { const [value, text] = Array.isArray(option) ? option : [option, option]; return { how: `${name} ${plain(text)}`.trim(), run: (s) => { s[c.set] = value; } }; });
    if (c.to !== undefined) return values(c, many).map((value) => ({ slider: true, how: `${name} ${plain(attempt(name, () => (c.show ? c.show(value, start) : value)))}`, run: (s) => { s[c.set] = value; } }));
    return [{ how: `${name} switched`, run: (s) => { s[c.set] = !s[c.set]; } }];
  };
  const first = show(start, 'at the start');
  const parts = [...new Set([...box.querySelectorAll('[data-tap]')].map((e) => e.dataset.tap))];
  if (parts.length && !tap) note(errors, 'parts of it can be tapped, but it has no tap()');
  if (!controls.length && !parts.length && !errors.size) note(faults, 'there is nothing to play with');
  const taps = tap ? parts.map((part) => ({ how: `after a tap on "${part}"`, run: (s) => tap(s, part) })) : [];

  let changed;
  const later = [];
  for (const [i, group] of [...controls.map((c) => actions(c, 4)), taps].entries()) {
    const seen = group.map((action) => { const s = after(start, action); later.push({ s, action }); return show(s, action.how); });
    changed ||= seen.findLast((svg) => svg && svg !== first);
    if (controls[i] && !controls[i].press && !errors.size && seen.every((svg) => svg === first)) note(faults, `"${plain(controls[i].name)}" changes nothing in the drawing`);
  }
  const ends = controls.filter((c) => c.to !== undefined).flatMap((c) => actions(c, 1));
  const both = later.filter(({ action }) => !action.slider).flatMap(({ s, action }) => ends.map((end) => [after(s, end), `${action.how}, ${end.how}`]));
  both.slice(0, 40).forEach(([s, how]) => show(s, how));

  // Can the challenge be done? Tries what the controls can do, one after the other.
  let done;
  if (!won) note(errors, 'it has no won(), so its challenge can never be done');
  else if (attempt('won', () => won(structuredClone(start)))) note(faults, 'its challenge is already done at the start');
  else {
    const [all, queue, known, until] = [[...controls.flatMap((c) => actions(c, 60)), ...taps], [start], new Set([JSON.stringify(start)]), performance.now() + 2000];
    while (queue.length && !done && known.size < 4000 && performance.now() < until) {
      const s = queue.shift();
      for (const action of all) {
        const next = after(s, action), key = JSON.stringify(next);
        if (known.has(key)) continue;
        known.add(key);
        if (attempt('won', () => won(next))) { done = next; break; }
        queue.push(next);
      }
    }
    if (!done && !queue.length && !errors.size) note(faults, 'its challenge can\'t be done with the controls');
  }
  return answer([view('at the start', first), done ? view('when the challenge is done', show(done, 'when the challenge is done')) : view('changed', changed || first)]);
}

// Several drawings side by side, for one picture of them
function showTogether({ views, columns, width }) {
  document.body.innerHTML = `<div style="display:grid;grid-template-columns:repeat(${columns},${width}px);gap:14px;padding:14px;width:max-content;align-items:start;background:#fff">${views.map(({ title, svg, paint }) => `<div style="${paint}"><b style="display:block;font:700 17px sans-serif;color:#111;margin-bottom:4px">${title}</b><div class="drawing" style="background:var(--soft);border-radius:12px;overflow:hidden">${svg}</div></div>`).join('')}</div>`;
  const { x, y, width: w, height: h } = document.body.firstChild.getBoundingClientRect();
  return { x, y, width: w, height: h };
}

// The questions of a study guide (scripts/guide/answers.js): each has to accept its own answer and none of the typical
// mistakes, and nothing that a student can read before answering may say the answer.
function wrongQuestions() {
  const [errors, faults] = [[], []];
  const plain = (x) => String(x ?? '').replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim();
  if (window.hub?.all.size === 0) errors.push('the questions never went through hub.prepare');
  for (const q of window.hub?.all || []) {
    const name = `the question "${plain(q.ask || q.id).slice(0, 70)}"`;
    const { solution } = hub.check(q, '');
    const slips = [].concat(q.slips ?? []).filter(q.choices ? Boolean : Array.isArray);
    if (q.choices) {
      const twice = q.choices.map(plain).find((choice, i, all) => all.indexOf(choice) < i);
      if (!q.choices[q.answer]) errors.push(`${name} has no right choice (answer: ${q.answer})`);
      if (twice !== undefined) errors.push(`${name} has the choice "${twice}" twice`);
    } else {
      if (!hub.check(q, solution).right) errors.push(`${name} doesn't accept its own answer "${plain(solution)}"`);
      // Only a remark: the student's answer is judged correctly, the line about this mistake just never shows
      for (const [wrong] of slips) if (hub.check(q, wrong).right || /add the unit/.test(hub.check(q, wrong).say)) faults.push(`${name} lists the right answer "${plain(wrong)}" as a mistake`);
    }
    const goal = q.number ? plain(solution).match(/[\d.,]*/)[0] : plain(solution);
    const whole = new RegExp(`(?<![\\w.])${goal.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\w]|\\.\\d)`, 'i');
    const lines = [['hint', q.hint], ...slips.map((slip) => ['line about a mistake', q.choices ? slip : slip[1]])];
    if (goal.length > 3) for (const [kind, line] of lines) if (whole.test(plain(line))) faults.push(`the ${kind} "${plain(line).slice(0, 70)}" says the answer of ${name}`);
  }
  return { errors, faults };
}

// Presses up to 60 buttons, one after the other, with something typed in every box. Returns the mistakes that caused.
function pressEverything() {
  const out = new Set();
  let last = '';
  const caught = (e) => out.add(`"${last}" gives the mistake "${e.message}"`);
  window.addEventListener('error', caught);
  for (let i = 0; i < 60; i++) {
    for (const box of document.querySelectorAll('input:not([type]), input[type="text"], input[type="number"], textarea')) {
      if (box.value) continue;
      box.value = '12';
      box.dispatchEvent(new Event('input', { bubbles: true }));
    }
    const all = [...document.querySelectorAll('button, [role="button"], summary, input[type="range"], input[type="checkbox"], input[type="radio"]')]
      .filter((e) => !e.disabled && !e.dataset.view && !e.closest('nav') && e.checkVisibility() && !/reset|erase|clear all/i.test(e.textContent + (e.ariaLabel || '')));
    if (!all.length) break;
    const e = all[i % all.length];
    last = (e.textContent.trim() || e.ariaLabel || e.id || e.tagName).replace(/\s+/g, ' ').slice(0, 40);
    if (e.type === 'range') {
      e.value = i % 2 ? e.max : e.min;
      e.dispatchEvent(new Event('input', { bubbles: true }));
    } else if (e.click) e.click();
    else e.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
  }
  window.removeEventListener('error', caught);
  return [...out];
}
