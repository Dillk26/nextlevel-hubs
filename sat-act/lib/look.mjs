// Opens a finished page in a browser the way a student would: every screen and every lesson, on a laptop and on a phone.
// Takes pictures, presses the buttons, and lists what a program can see is wrong. Nothing is sent anywhere.
//
// It finds its way by the attributes the page was asked to have: data-view (main menu), data-unit (opens a lesson) and
// data-start (starts a quiz, a game or the exam). Without data-view, the buttons in <nav> are the main menu.
import fs from 'node:fs';
import { chromium } from 'playwright-core';

const BROWSER = [process.env.BROWSER_PATH, '/usr/bin/chromium', '/usr/bin/google-chrome', '/opt/pw-browsers/chromium'].find((file) => file && fs.existsSync(file));
const ADDRESS = 'https://page.test/';
const FROM_ELSEWHERE = /^https:\/\/(fonts\.googleapis\.com|fonts\.gstatic\.com|cdn\.tailwindcss\.com)\//;
const SIZES = {
  // The laptop pictures are three quarters of their real size: still easy to read, for half the price.
  laptop: { viewport: { width: 1280, height: 860 }, deviceScaleFactor: 0.75 },
  phone: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true },
};
const LIMIT_MINUTES = 5;
const MOST_SCREENS = 24;
const MOST_FAULTS = 60;

export const canLook = Boolean(BROWSER);

// errors: what doesn't work. faults: what looks wrong. pictures: JPEG, laptop screens one by one, phone screens five in a row.
export async function lookAt(html, { pictures = true } = {}) {
  const env = Object.fromEntries(['PATH', 'HOME'].filter((name) => process.env[name]).map((name) => [name, process.env[name]])); // not the builder's keys
  const proxy = process.env.HTTPS_PROXY && { server: process.env.HTTPS_PROXY };
  const browser = await chromium.launch({ executablePath: BROWSER, env, proxy });
  let timer;
  const tooLong = new Promise((_, reject) => { timer = setTimeout(() => reject(new Error(`looking at the page took over ${LIMIT_MINUTES} minutes`)), LIMIT_MINUTES * 60000); });
  try {
    const shots = { laptop: [], phone: [] };
    const look = (size) => walk(browser, html, size, async (page, name) => {
      if (pictures) shots[size].push({ name, jpeg: await picture(page, size === 'phone' ? 1500 : 2300) });
      return page.evaluate(faultsHere, size);
    });
    const press = () => walk(browser, html, 'laptop', (page) => page.evaluate(pressEverything));
    const [laptop, phone, pressed] = await Promise.race([Promise.all([look('laptop'), look('phone'), press()]), tooLong]);
    const once = (where, { found }) => {
      const first = new Map(); // a fault that is on every screen is told once
      for (const { name, wrong } of found) for (const fault of wrong) if (!first.has(fault)) first.set(fault, `${where}, ${name}: ${fault}`);
      return [...first.values()];
    };
    return {
      screens: laptop.found.map(({ name }) => name),
      errors: [...new Set([...laptop.errors, ...phone.errors, ...pressed.errors, ...once('pressing the buttons', pressed)])],
      faults: [...once('laptop', laptop), ...once('phone', phone)].slice(0, MOST_FAULTS),
      pictures: pictures ? [...shots.laptop.map(({ name, jpeg }) => ({ title: `Laptop: ${name}`, jpeg })), ...await inRows(browser, shots.phone)] : [],
    };
  } finally {
    clearTimeout(timer);
    await browser.close();
  }
}

// Goes to every screen once and calls visit(page, name) there, which returns a list of what is wrong.
async function walk(browser, html, size, visit) {
  const context = await browser.newContext({ ...SIZES[size], reducedMotion: 'reduce', serviceWorkers: 'block' });
  const page = await context.newPage();
  page.setDefaultTimeout(8000);
  const [found, errors] = [[], new Set()];
  let at = 'the first screen';
  page.on('pageerror', (err) => errors.add(`the code stops on "${at}": ${err.message}`));
  page.on('dialog', (dialog) => dialog.dismiss().catch(() => {}));
  await page.route('**/*', (route) => {
    const url = route.request().url();
    if (url === ADDRESS) return route.fulfill({ contentType: 'text/html; charset=utf-8', body: html });
    return FROM_ELSEWHERE.test(url) ? route.continue() : route.abort();
  });
  await page.addInitScript(() => {
    window.buttonsOf = (kind) => {
      if (kind !== 'view') return [...document.querySelectorAll(`[data-${kind}]`)].filter((e) => e.checkVisibility()).map((e) => [e.dataset[kind], e]);
      const marked = [...document.querySelectorAll('[data-view]')].filter((e) => e.matches('button, a, [role="tab"]'));
      if (marked.length) return marked.map((e) => [e.dataset.view, e]);
      return [...document.querySelectorAll('nav button, nav a, [role="tab"]')].map((e) => [e.textContent.trim().replace(/\s+/g, ' '), e]);
    };
  });
  await page.goto(ADDRESS, { waitUntil: 'load', timeout: 45000 });
  await page.evaluate(() => document.fonts.ready);

  const names = (kind) => page.evaluate((k) => [...new Set(buttonsOf(k).map(([name]) => name))], kind);
  const go = async (kind, name) => {
    at = name;
    await page.evaluate(([k, n]) => {
      const same = buttonsOf(k).filter(([other]) => other === n).map(([, e]) => e);
      const e = same.find((x) => x.checkVisibility()) || same[0];
      if (e?.click) e.click();
      else e?.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })); // a part of a drawing has no click()
      window.scrollTo(0, 0);
    }, [kind, name]);
    await page.waitForTimeout(300);
  };

  // Where to go: the whole main menu, then the lessons, then what can be started. When there are too many, every part of
  // the menu still gets its first few.
  const views = await names('view');
  const stops = views.length ? views.map((view) => ({ view })) : [{}];
  const known = new Set();
  for (const kind of ['unit', 'start']) {
    const lists = [];
    for (const view of views) {
      await go('view', view);
      const fresh = (await names(kind)).filter((name) => !known.has(kind + name));
      fresh.forEach((name) => known.add(kind + name));
      lists.push(fresh.map((name) => ({ view, kind, name })));
    }
    for (let i = 0; i < Math.max(0, ...lists.map((list) => list.length)); i++) stops.push(...lists.filter((list) => list[i]).map((list) => list[i]));
  }

  const shown = { view: new Set(), unit: new Set(), start: new Set() };
  const visits = stops.slice(0, MOST_SCREENS);
  for (const { view, kind, name } of visits) {
    if (view) await go('view', view);
    if (kind) await go(kind, name);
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
  await context.close();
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

// The rest runs inside the page.

function whatItShows() {
  const main = document.querySelector('main') || document.body;
  const text = document.body.innerText;
  const drawn = [...main.querySelectorAll('svg, canvas, img')].some((e) => e.checkVisibility());
  return { text, empty: main.innerText.trim().length < 20 && !drawn, odd: [...new Set(text.match(/\S*[ \n]?(\bundefined\b|\bNaN\b|\[object \w+\])/g) || [])] };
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

  // Labels in drawings. The box of a text has empty room around the letters, a lot of it in some fonts: ink() leaves that out.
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
  for (const svg of document.body.querySelectorAll('svg')) {
    const frame = svg.getBoundingClientRect();
    if (frame.width < 90 || !seen(svg)) continue;
    const labels = [...svg.querySelectorAll('text')].filter((e) => e.textContent.trim() && seen(e)).map((e) => ({ e, m: e.getScreenCTM() })).filter(({ m }) => m && Math.abs(m.b) < 0.01).map(({ e, m }) => ({ e, name: quote(e.textContent), box: ink(e, m), size: parseFloat(style(e).fontSize) * m.a }));
    const rects = [...svg.querySelectorAll('rect')].map((rect) => ({ rect, b: rect.getBoundingClientRect() })).filter(({ b }) => b.width > 24 && b.width < frame.width * 0.7);
    labels.forEach(({ e, name, box }, i) => {
      const boxes = rects.filter(({ rect }) => rect.parentNode.contains(e)).map(({ b }) => b); // not a cloud behind it
      if (box.left < frame.left - 2 || box.right > frame.right + 2 || box.top < frame.top - 3 || box.bottom > frame.bottom + 3) out.add(`the label ${name} runs out of its drawing`);
      const [x, y] = [(box.left + box.right) / 2, (box.top + box.bottom) / 2];
      const [around] = boxes.filter((b) => b.left < x && b.right > x && b.top < y && b.bottom > y).sort((a, b) => a.width - b.width);
      if (around && box.width > around.width + 1 && box.width < around.width * 2) out.add(`the label ${name} is wider than its box`);
      for (const other of labels.slice(i + 1)) {
        const across = Math.min(box.right, other.box.right) - Math.max(box.left, other.box.left);
        const down = Math.min(box.bottom, other.box.bottom) - Math.max(box.top, other.box.top);
        if (across > 3 && down > 0.4 * Math.min(box.height, other.box.height) && name !== other.name) out.add(`the labels ${name} and ${other.name} overlap`);
      }
    });
    const tiny = labels.filter((l) => l.size < (phone ? 10 : 11));
    if (tiny.length) out.add(`${tiny.length} labels in a drawing are only ${Math.min(...tiny.map((l) => l.size)).toFixed(0)} pixels tall, such as ${tiny[0].name}`);
  }
  return [...out];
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
