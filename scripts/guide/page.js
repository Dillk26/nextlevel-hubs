// The tools inside every study guide: they show and check questions, keep the student's progress, and run the drawings a
// student can play with. They have no look of their own. guide.mjs puts this file into the page after GUIDE (the lessons,
// questions and words) and before the drawings and screens Claude makes for this one guide. screen-tools.md and
// drawing-tools.md tell Claude how to use it.
const hub = (() => {
  // ---------- Text. What stands in GUIDE may contain these tags without attributes, and nothing else that a browser acts on.
  const TAGS = 'b|i|sub|sup|br|math|mrow|mi|mn|mo|mtext|msup|msub|msubsup|mfrac|msqrt|mroot|mover|munder|munderover|mtable|mtr|mtd';
  const allowed = new RegExp(`&lt;(/?(?:${TAGS}))&gt;`, 'g');
  const html = (text) => String(text ?? '').replace(/&(?!#?\w+;)/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(allowed, '<$1>');
  const [LOW, HIGH, FLAT] = ['₀₁₂₃₄₅₆₇₈₉₊₋₍₎', '⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻⁽⁾', '0123456789+-()'];
  const flat = (letters, row) => [...letters].map((c) => FLAT[row.indexOf(c)]).join('');
  // As a keyboard would write it: x² → x^2, H₂O → H2O, 3 × 10<sup>4</sup> → 3 x 10^4
  const typed = (text) => String(text ?? '')
    .replace(/<sup>(.*?)<\/sup>/g, '^$1').replace(/<[^>]*>/g, '')
    .replace(/[⁰¹²³⁴-⁹⁺⁻⁽⁾]+/g, (m) => `^${flat(m, HIGH)}`).replace(/[₀-₉₊₋₍₎]+/g, (m) => flat(m, LOW))
    .replace(/[−–—]/g, '-').replace(/[×✕·⋅*]/g, 'x').replace(/[’‘`]/g, "'").replace(/[“”]/g, '"').replace(/[º˚]/g, '°').replace(/½/g, '1/2').replace(/¼/g, '1/4').replace(/¾/g, '3/4')
    .replace(/\s+/g, ' ').trim();
  const node = (markup) => { const t = document.createElement('template'); t.innerHTML = markup.trim(); return t.content.firstElementChild; };
  const list = (x) => (x === undefined || x === null || x === '' ? [] : [].concat(x));

  // ---------- Numbers: 1,250 | -3.50 | x = 5 | 1.2e3 | 1.2 x 10^3 | 3/4 | 1 1/2 | $12.50 | 75 %. least and most: how many
  // significant figures it shows (the zeros of 1200 may or may not count). half: half a step of its last decimal.
  function readNumber(text) {
    const t = typed(text).replace(/^(?:[a-z]\w{0,3}\s*)?[=≈~]\s*/i, '').replace(/(\d),(?=\d{3}(?!\d))/g, '$1');
    const parts = t.match(/^(-?)\s*(?:(\d+)\s+)?(\d+)\s*\/\s*(\d+)(?!\s*\d)\s*(.*)$/);
    if (parts) return { value: (parts[1] ? -1 : 1) * (Number(parts[2] || 0) + parts[3] / parts[4]), rest: parts[5], fraction: true };
    const m = t.match(/^([+-]?)\s*(\$?)\s*([+-]?)(\d+\.?\d*|\.\d+)(?:\s*x\s*10\s*\^?\s*([+-]?\d+)|e([+-]?\d+))?\s*(.*)$/i);
    if (!m) return null;
    const digits = m[4].replace('.', '').replace(/^0+/, ''), most = digits.length || 1, power = Number(m[5] || m[6] || 0), [, after = ''] = m[4].split('.');
    return { value: Number(`${m[1] || m[3]}${m[4]}`) * 10 ** power, most, least: m[4].includes('.') ? most : digits.replace(/0+$/, '').length || 1, half: after && 0.5 * 10 ** (power - after.length), rest: m[2] + m[7] };
  }

  // ---------- Units: "grams per milliliter", "g / ml" and "g/mL" are the same.
  const LONG = Object.entries({
    m: 'meters?|metres?', g: 'grams?', s: 'seconds?|secs?', min: 'minutes?|mins?', h: 'hours?|hrs?|hr', d: 'days?', yr: 'years?|yrs?', l: 'liters?|litres?', mol: 'moles?', k: 'kelvins?|°k',
    atm: 'atmospheres?', pa: 'pascals?', j: 'joules?', n: 'newtons?', w: 'watts?', v: 'volts?', a: 'amperes?|amps?', 'ω': 'ohms?', hz: 'hertz', cal: 'calories?', '%': 'percent|per ?cent', '$': 'dollars?|usd',
    ft: 'foot|feet', in: 'inch(?:es)?', mi: 'miles?', lb: 'pounds?|lbs', oz: 'ounces?', gal: 'gallons?', '°c': '(?:degrees?|deg|°) ?(?:celsius|c)|celsius', '°f': '(?:degrees?|deg|°) ?(?:fahrenheit|f)|fahrenheit', '°': 'degrees?|deg',
  }).map(([short, words]) => [new RegExp(`(^|[^a-z°])(milli|centi|deci|kilo|micro|nano|mega)?(?:${words})(?![a-z])`, 'g'), short]);
  const PREFIX = { milli: 'm', centi: 'c', deci: 'd', kilo: 'k', micro: 'µ', nano: 'n', mega: 'm' };
  function unitOf(text) {
    let u = typed(text).toLowerCase().replace(/μ/g, 'µ').replace(/\bcc\b/g, 'cm^3').replace(/[.()x]/g, ' '); // an x is a times sign here
    for (const [words, short] of LONG) u = u.replace(words, (_, before, prefix) => before + (PREFIX[prefix] || '') + short);
    u = u.replace(/\bsquared?\s+([a-zµ]+)/g, '$1^2').replace(/\bcubic\s+([a-zµ]+)/g, '$1^3').replace(/\s*\bsquared\b/g, '^2').replace(/\s*\bcubed\b/g, '^3')
      .replace(/\s+per\s+|^per\s+|\s*\/\s*/g, '/').replace(/([a-zµ]+)\^?-1\b/g, '/$1').replace(/([a-zµ]+)\^?-2\b/g, '/$1^2').replace(/(^|[^\d^])([a-zµ]+)([23])\b/g, '$1$2^$3').replace(/[\s^]/g, '').replace(/^mol\/l$/, 'm').replace(/^c$/, '°c').replace(/^f$/, '°f');
    return /^[a-z]{4,}$/.test(u) ? u.replace(/s$/, '') : u; // apples = apple
  }

  // ---------- Is it right? A part is { choices, right } | { number, unit, digits, within } | { text, exact } | { open }.
  // The answer to an open part is { text, right }: the student compares it with ours and says whether it was right.
  const word = (text, exact) => { const t = typed(text).replace(/[\s^"]/g, '').replace(/(?<!\d)[.,;:!?]|[.,;:!?](?!\d)/g, ''); return exact ? t : t.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, ''); };
  const bare = (text) => typed(text).replace(/^(?:the|an?|to)\s+/i, '');
  function checkPart(part, answer) {
    if (part.open) return answer?.right === undefined ? { empty: true } : { right: answer.right };
    if (part.choices) return answer === undefined || answer === null || answer === '' ? { empty: true } : { right: Number(answer) === part.right };
    if (!String(answer ?? '').trim()) return { empty: true };
    if (part.text) {
      const same = (exact) => list(part.text).some((t) => word(t, exact) === word(answer, exact) || word(bare(t), exact) === word(bare(answer), exact));
      if (same(part.exact)) return { right: true };
      return part.exact && same(false) ? { right: false, almost: true, say: 'Almost. Capital letters and accents count here.' } : { right: false };
    }
    const [mine, goal] = [readNumber(answer), readNumber(part.number)];
    if (!mine) return { right: false };
    // 2.667 and 8/3 are right where our answer says 2.67. With fewer digits, the next number could be a wrong answer.
    const off = Math.abs(mine.value - goal.value), rounding = Math.abs(goal.value) * 1e-9 + 1e-12;
    if (off > Math.max(part.within || 0, part.digits ? Math.abs(goal.value) * 0.005 : 0, goal.most > 2 && goal.half) + rounding) return { right: false };
    const units = list(part.unit);
    if (units.length && !units.some((u) => unitOf(u) === unitOf(mine.rest))) return { right: false, almost: true, say: mine.rest ? `Right number, but the unit should be ${units[0]}.` : 'Right number. Now add the unit!' };
    if (part.digits && !mine.fraction && (mine.most < part.digits || mine.least > part.digits)) return { right: false, almost: true, say: `Right value. Now write it with ${part.digits} significant figures.` };
    return { right: true };
  }
  function solution(part) {
    if (part.open) return html(part.open);
    if (part.choices) return html(part.choices[part.right]);
    if (part.text) return html(list(part.text)[0]);
    const [unit] = list(part.unit);
    return html(unit === '$' ? `$${part.number}` : [part.number, unit].filter(Boolean).join(/^[%°]$/.test(unit) ? '' : ' '));
  }
  function check(question, answers) {
    const parts = question.parts.map((part, i) => ({ right: false, almost: false, say: '', ...checkPart(part, answers?.[i]), solution: solution(part) }));
    const near = parts.find((p) => p.almost);
    return {
      empty: parts.some((p) => p.empty), right: parts.every((p) => p.right), almost: Boolean(near) && parts.every((p) => p.right || p.almost), say: near?.say || '',
      points: parts.reduce((sum, p) => sum + (p.right ? 1 : p.almost ? 0.5 : 0), 0) / parts.length, parts,
    };
  }

  // ---------- What the student has done, kept in this browser. done: a stop is 'seen' or 'won', a question 'right', 'almost'
  // or 'wrong'. The page may keep its own things in saved, too.
  const KEY = `study guide ${location.pathname}`;
  let saved = {};
  try { saved = JSON.parse(localStorage.getItem(KEY)) || {}; } catch { /* a private window: nothing is kept */ }
  saved.done ||= {};
  saved.answers ||= {};
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(saved)); } catch { /* same */ } };
  const mark = (id, what) => { if (saved.done[id] === 'won') return; saved.done[id] = what; save(); };
  const progress = (unit) => {
    const all = [...GUIDE.stops, ...GUIDE.questions, ...GUIDE.practice].filter((x) => !unit || x.unit === unit);
    return all.length ? Math.round((all.filter((x) => saved.done[x.id]).length / all.length) * 100) : 0;
  };
  function reset() {
    if (!confirm('Start over? This erases your progress.')) return;
    try { localStorage.removeItem(KEY); } catch { /* same */ }
    location.reload();
  }

  // ---------- A mistake in one drawing must not stop the page. It still shows up as an error for our own check.
  const report = (name, message) => setTimeout(() => { throw new Error(`${name}: ${message}`); });
  const attempt = (name, run) => { try { return run(); } catch (err) { report(name, err.message); return undefined; } };
  function drawn(name, size, run) {
    const shapes = [attempt(name, run)].flat(3).filter(Boolean).join('');
    const odd = shapes.match(/\S*(NaN|undefined|Infinity|\[object \w+\])/);
    if (odd) report(name, `it draws "${odd[0].slice(-60)}"`);
    return shapes && pen.svg(...size, shapes);
  }
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  const paint = (unit) => Object.entries(GUIDE.units[unit - 1]?.colors || {}).map(([name, color]) => `--${name}:${color}`).join(';');

  // ---------- Scenes: a drawing (600 x 400), what can change in it, and the controls for that
  const SCENE = [600, 400];
  const scenes = new Map();
  const scene = (id, what) => { scenes.set(id, what); };
  // A stop whose drawing is missing shows its unit's icon, so that there is never a hole in the page.
  const instead = (unit) => ({ draw: () => [pen.R(0, 0, ...SCENE, 0, 'var(--soft)'), pen.C(300, 200, 130, 'var(--bright)'), pen.E(300, 200, GUIDE.units[unit - 1].icon, 140)] });
  // Puts the scene of a stop into box. won() runs when the student has reached the stop's challenge.
  function stage(id, box, won) {
    const unit = parseInt(id, 10);
    box.innerHTML = `<div class="drawing" style="${paint(unit)}"></div><div class="controls" style="${paint(unit)}"></div>`;
    if (!saved.done[id]) mark(id, 'seen');
    play(id, scenes.get(id) || instead(unit), box, () => { mark(id, 'won'); won?.(); });
  }
  function play(id, { start = {}, controls = [], draw, tap, move, won: reached }, box, won) {
    const [name, s, [art, bar], update] = [`the drawing of stop ${id}`, structuredClone(start), box.children, []];
    let [since, done] = [performance.now(), false];
    const redraw = () => {
      const held = art.contains(document.activeElement) && document.activeElement.dataset.tap;
      const picture = drawn(name, SCENE, () => draw(s));
      if (picture) art.innerHTML = picture;
      art.querySelectorAll('[data-tap]').forEach((e) => { e.setAttribute('role', 'button'); e.setAttribute('tabindex', '0'); });
      if (held) [...art.querySelectorAll('[data-tap]')].find((e) => e.dataset.tap === held)?.focus();
      since = performance.now();
      if (move) attempt(name, () => move(art, s, 0));
      update.forEach((run) => run());
      if (!done && reached && attempt(name, () => reached(s))) { done = true; won(); }
    };
    const change = (run) => { attempt(name, run); redraw(); };
    for (const c of controls) {
      const label = html(c.name);
      let e;
      if (c.press) {
        e = node(`<button type="button" class="control press">${html(c.press)}</button>`);
        e.onclick = () => change(() => c.does(s));
      } else if (c.pick) {
        e = node(`<div class="control pick" role="group">${label && `<span class="name">${label}</span>`}</div>`);
        for (const option of c.pick) {
          const [value, text] = Array.isArray(option) ? option : [option, option];
          const b = node(`<button type="button">${html(text)}</button>`);
          b.onclick = () => change(() => { s[c.set] = value; });
          update.push(() => b.setAttribute('aria-pressed', s[c.set] === value));
          e.append(b);
        }
      } else if (c.to !== undefined) {
        e = node(`<label class="control slider"><span class="name">${label}</span><output></output><input type="range" min="${c.from}" max="${c.to}" step="${c.step || 'any'}"></label>`);
        const [shown, input] = [e.querySelector('output'), e.querySelector('input')];
        input.oninput = () => change(() => { s[c.set] = Number(input.value); });
        update.push(() => {
          input.value = s[c.set];
          input.style.setProperty('--at', `${((s[c.set] - c.from) / (c.to - c.from)) * 100}%`);
          shown.innerHTML = html(attempt(name, () => (c.show ? c.show(s[c.set], s) : s[c.set])));
        });
      } else {
        e = node(`<button type="button" class="control toggle">${label}</button>`);
        e.onclick = () => change(() => { s[c.set] = !s[c.set]; });
        update.push(() => e.setAttribute('aria-pressed', Boolean(s[c.set])));
      }
      bar.append(e);
    }
    const tapped = (event) => {
      const e = event.target.closest?.('[data-tap]');
      if (!e || !tap || (event.type === 'keydown' && event.key !== 'Enter' && event.key !== ' ')) return;
      event.preventDefault();
      change(() => tap(s, e.dataset.tap));
    };
    art.onclick = tapped;
    art.onkeydown = tapped;
    redraw();
    if (!move || calm.matches) return;
    const frame = (now) => {
      if (!art.isConnected) return;
      if (!document.hidden && art.checkVisibility()) { try { move(art, s, Math.max(0, now - since) / 1000); } catch { return; } }
      requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  }

  // ---------- Pictures of questions. solved: the question has been answered, so the picture may show the solution
  const pictures = new Map();
  const picture = (ids, size, draw) => list(ids).forEach((id) => pictures.set(id, { size, draw }));
  function figure(question, solved = false, answers = []) {
    const { size, draw } = pictures.get(question.id) || {};
    const shapes = draw && drawn(`the picture of question ${question.id}`, size, () => draw(solved, question, answers));
    return shapes ? `<div class="figure" style="${paint(question.unit)}">${shapes}</div>` : '';
  }

  // ---------- A question as the student sees it. The page's own CSS gives it a look. mode:
  //   learn    the student answers, can ask for a hint, and gets feedback and the steps. Then done(result, answers) runs
  //   exam     no feedback; changed(answers) runs after every change
  //   review   finished, with the student's answers
  const words = {
    check: 'Check', hint: '💡 Hint', right: ['🎉 Yes!', '⭐ Exactly!', '🙌 Nailed it!', '💪 That’s it!'], wrong: '🔧 Not yet. Here is how it goes:', first: 'Give it a try first. A guess is fine!',
    all: 'Fill in every part first.', compare: 'Compare it with this answer. Did you have the same idea?', had: '✅ I had that', missed: '🔧 Not yet', number: 'number', unit: 'number + unit', text: 'type your answer', open: 'write your answer, or say it out loud',
  };
  const table = (rows) => `<div class="table"><table><thead><tr>${rows[0].map((c) => `<th>${html(c)}</th>`).join('')}</tr></thead><tbody>${rows.slice(1).map((r) => `<tr>${r.map((c) => `<td>${html(c)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
  const reading = (id) => { const r = GUIDE.readings.find((x) => x.id === id); return r ? `<details class="reading" open><summary>${html(r.title)}</summary><div>${html(r.text)}</div></details>` : ''; };
  const isNumber = (text) => Boolean(readNumber(text));
  // Questions from the files keep the order of their choices. In new ones it's mixed, always the same way, unless they are numbers.
  function order(question, choices) {
    const all = choices.map((_, k) => k);
    if (question.from || choices.length < 3 || choices.every(isNumber)) return all;
    let seed = [...question.id].reduce((sum, c) => sum * 31 + c.charCodeAt(0), 7) % 2147483647;
    for (let i = all.length - 1; i > 0; i--) { seed = (seed * 16807) % 2147483647; const j = seed % (i + 1); [all[i], all[j]] = [all[j], all[i]]; }
    return all;
  }
  function question(q, { mode = 'learn', answers = [], changed, done } = {}) {
    const [mine, learn] = [structuredClone(answers), mode === 'learn'];
    const el = node(`<article class="question" style="${paint(q.unit)}">${figure(q, mode === 'review', mine)}<div class="work">${q.read ? reading(q.read) : ''}<div class="ask">${html(q.ask)}</div>${q.table ? table(q.table) : ''}
      ${q.missed ? `<p class="missed">✏️ ${html(q.missed)}</p>` : ''}<div class="parts${q.parts.length > 1 ? ' many' : ''}"></div><p class="note" aria-live="polite" hidden></p><div class="actions"></div><ol class="steps" hidden></ol></div></article>`);
    const [box, note, actions, steps] = ['.parts', '.note', '.actions', '.steps'].map((name) => el.querySelector(name));
    el.classList.toggle('with-figure', Boolean(el.querySelector('.figure')));
    const redraw = (solved) => { const old = el.querySelector('.figure'); if (old) old.innerHTML = node(figure(q, solved, mine) || '<i></i>').innerHTML; };
    const say = (kind, text) => { note.className = `note ${kind}`; note.innerHTML = text; note.hidden = false; };
    const put = (i, answer) => { mine[i] = answer; redraw(false); changed?.(mine); };
    const oneChoice = q.parts.length === 1 && q.parts[0].choices;

    const rows = q.parts.map((part, i) => {
      const row = node(`<div class="part">${part.label ? `<span class="label">${html(part.label)}</span>` : ''}</div>`);
      if (part.choices) {
        const longest = Math.max(...part.choices.map((c) => typed(c).length));
        const tiles = node(`<div class="tiles${longest > 26 ? ' long' : longest < 14 ? ' short' : ''}" role="group"></div>`);
        order(q, part.choices).forEach((k, at) => {
          const [, icon, rest] = part.choices[k].match(/^(\p{Extended_Pictographic}[\p{Emoji_Modifier}\uFE0F\u200D\p{Extended_Pictographic}]*)\s+(\S.*)$/u) || [];
          const tile = node(`<button type="button" class="tile" data-choice="${k}"><span class="mark">${icon || 'ABCDEFGH'[at]}</span><span>${html(rest || part.choices[k])}</span></button>`);
          const pick = () => tiles.querySelectorAll('.tile').forEach((t) => { t.classList.toggle('picked', Number(t.dataset.choice) === mine[i]); });
          tile.onclick = () => { put(i, k); pick(); if (oneChoice && learn) submit(); };
          tiles.append(tile);
          tile.classList.toggle('picked', mine[i] === k);
        });
        row.append(tiles);
      } else {
        const field = node(part.open ? '<textarea class="answer" rows="3"></textarea>' : '<input class="answer" type="text" autocomplete="off" autocapitalize="off" spellcheck="false">');
        field.setAttribute('aria-label', typed(part.label) || 'Your answer');
        field.placeholder = part.open ? words.open : part.text ? words.text : list(part.unit).length ? words.unit : words.number;
        field.value = (part.open ? mine[i]?.text : mine[i]) ?? '';
        field.oninput = () => put(i, part.open ? { text: field.value } : field.value);
        field.onkeydown = (event) => {
          if (event.key !== 'Enter' || part.open) return;
          const fields = [...box.querySelectorAll('input')], next = fields[fields.indexOf(field) + 1];
          if (next && !next.value) next.focus(); else if (learn) submit();
        };
        row.append(field);
      }
      box.append(row);
      return row;
    });

    // Open parts: first show our answer, then the student says whether it's the same idea.
    function compare() {
      const open = q.parts.map((part, i) => i).filter((i) => q.parts[i].open && mine[i]?.right === undefined);
      for (const i of open) {
        if (rows[i].querySelector('.solution')) continue;
        rows[i].querySelector('.answer').disabled = true;
        const choice = node(`<div class="compare"><div class="solution">${solution(q.parts[i])}</div><button type="button" class="had">${words.had}</button><button type="button" class="not">${words.missed}</button></div>`);
        choice.onclick = (event) => {
          const b = event.target.closest('button');
          if (!b) return;
          put(i, { text: mine[i]?.text || '', right: b.className === 'had' });
          choice.querySelectorAll('button').forEach((x) => x.remove());
          submit();
        };
        rows[i].append(choice);
      }
      if (open.length) say('tip', words.compare);
      return open.length > 0;
    }
    let warned = false;
    function submit() {
      const closed = check(q, q.parts.map((part, i) => (part.open ? { right: true } : mine[i])));
      if (closed.empty) return say('tip', q.parts.length > 1 ? words.all : words.first);
      if (closed.almost && !warned) { warned = true; return say('warn', `✋ ${closed.say}`); } // one more try
      return compare() || finish();
    }
    function finish() {
      const result = check(q, mine);
      el.classList.add('done', result.right ? 'right' : result.almost ? 'almost' : 'wrong');
      q.parts.forEach((part, i) => {
        const fine = result.parts[i].right || result.parts[i].almost;
        rows[i].classList.add(fine ? 'right' : 'wrong');
        rows[i].querySelectorAll('.tile').forEach((t) => { t.disabled = true; const k = Number(t.dataset.choice); if (k === part.right) t.classList.add('right'); else if (k === mine[i]) t.classList.add('wrong'); });
        rows[i].querySelectorAll('.answer').forEach((field) => { field.disabled = true; });
        if (!part.choices && !result.parts[i].right && !rows[i].querySelector('.solution')) rows[i].append(node(`<div class="solution">${result.parts[i].solution}</div>`));
      });
      actions.innerHTML = '';
      steps.innerHTML = list(q.steps).map((step, i) => `<li style="--i:${i}">${html(step)}</li>`).join('');
      steps.hidden = !list(q.steps).length;
      redraw(true);
      if (!learn) return;
      if (result.right) say('good', words.right[q.ask.length % words.right.length]);
      else if (result.almost) say('warn', `✋ ${result.say}`);
      else say('bad', words.wrong);
      mark(q.id, result.right ? 'right' : result.almost ? 'almost' : 'wrong');
      saved.answers[q.id] = mine;
      save();
      if (result.right) celebrate(el);
      done?.(result, mine);
      if (el.isConnected) (steps.hidden ? note : steps).scrollIntoView({ block: 'nearest', behavior: calm.matches ? 'instant' : 'smooth' });
    }

    if (learn && !oneChoice) { const b = node(`<button type="button" class="check">${words.check}</button>`); b.onclick = submit; actions.append(b); }
    if (learn && q.hint) { const b = node(`<button type="button" class="hint">${words.hint}</button>`); b.onclick = () => { say('tip', `💡 ${html(q.hint)}`); b.remove(); }; actions.append(b); }
    if (mode === 'review') finish();
    return el;
  }

  // A little confetti in the units' colors
  function celebrate(at, many = 26) {
    if (calm.matches) return;
    const { left, top, width, height } = at.getBoundingClientRect();
    const colors = GUIDE.units.map((u) => u.colors.bright);
    for (let i = 0; i < many; i++) {
      const bit = node(`<i style="position:fixed;z-index:99;left:${left + width / 2}px;top:${Math.max(80, Math.min(innerHeight - 80, top + Math.min(height / 2, 240)))}px;width:11px;height:11px;border-radius:3px;pointer-events:none;background:${colors[i % colors.length]}"></i>`);
      document.body.append(bit);
      const [angle, far] = [Math.random() * 6.28, 80 + Math.random() * 220];
      bit.animate([{ transform: 'none', opacity: 1 }, { transform: `translate(${Math.cos(angle) * far}px,${Math.sin(angle) * far + 140}px) rotate(${far * 3}deg)`, opacity: 0 }], { duration: 900 + far * 2, easing: 'cubic-bezier(.1,.7,.4,1)' }).onfinish = () => bit.remove();
    }
  }

  // Runs the page once everything is there: all drawings, and the fonts, so that labels can be measured. ready is for our
  // own check, which has to wait for that.
  let started;
  const ready = new Promise((r) => { started = r; });
  function start(run) {
    const go = async () => {
      const fonts = ['--text', '--display'].map((name) => document.fonts.load(`700 20px ${getComputedStyle(document.documentElement).getPropertyValue(name) || 'serif'}`).catch(() => {}));
      await Promise.race([Promise.all(fonts), new Promise((r) => { setTimeout(r, 2500); })]);
      try { run(); } finally { started(); }
    };
    if (document.readyState === 'loading') addEventListener('DOMContentLoaded', go); else go();
  }
  const shuffle = (items) => { const a = [...items]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };

  return { start, ready, html, node, paint, question, check, words, figure, stage, saved, save, progress, reset, celebrate, shuffle, scene, picture, scenes, pictures };
})();

// ---------- The pen: short names for the shapes in a drawing. Each returns SVG text.
const pen = (() => {
  const INK = 'var(--ink)';
  const ruler = document.createElement('canvas').getContext('2d');
  const font = (kind) => getComputedStyle(document.documentElement).getPropertyValue(kind) || 'sans-serif';
  const plain = (text) => String(text ?? '').replace(/<[^>]*>/g, '');
  const small = (text) => (String(text).match(/<su[bp]>.*?<\/su[bp]>/g) || []).map(plain).join('');
  // How wide a text will be. Its raised or lowered parts are smaller.
  const width = (text, size = 20, kind = '--text') => { ruler.font = `700 ${size}px ${font(kind)}`; return ruler.measureText(plain(text)).width - ruler.measureText(small(text)).width * 0.32; };
  // HTML's <sub> and <sup> would end the drawing in a browser. Here they become shifted pieces of text.
  function letters(text) {
    let [out, at] = ['', 0];
    for (const [, tag, inside, rest] of String(text ?? '').matchAll(/<(su[bp])>(.*?)<\/\1>|(<[^>]*>|[^<]+)/g)) {
      if (rest?.startsWith('<')) continue;
      const [to, size] = tag ? [tag === 'sub' ? 0.22 : -0.36, 0.68] : [0, 1];
      const words = hub.html(plain(inside ?? rest));
      out += tag || at ? `<tspan dy="${((to - at) / size).toFixed(2)}em"${tag ? ' font-size=".68em"' : ''}>${words}</tspan>` : words;
      at = to;
    }
    return out;
  }
  const fixed = (n) => Number(Number(n).toFixed(1));
  const line = (color, wide) => (color ? ` stroke="${color}" stroke-width="${wide}" stroke-linecap="round" stroke-linejoin="round"` : '');
  const T = (x, y, text, size = 20, color = INK, anchor = 'middle', more = '') => `<text x="${x}" y="${y}" font-size="${size}" fill="${color}" text-anchor="${anchor}" ${more}>${letters(text)}</text>`;
  const big = (x, y, text, size = 32, color = INK, anchor = 'middle') => T(x, y, text, size, color, anchor, 'class="display"');
  const R = (x, y, w, h, r = 0, fill = '#fff', stroke = '', wide = 3, more = '') => `<rect x="${x}" y="${y}" width="${w < 0 ? 0 : w}" height="${h < 0 ? 0 : h}" rx="${r}" fill="${fill}"${line(stroke, wide)} ${more}/>`;
  const C = (x, y, r, fill = '#fff', stroke = '', wide = 3, more = '') => `<circle cx="${x}" cy="${y}" r="${r < 0 ? 0 : r}" fill="${fill}"${line(stroke, wide)} ${more}/>`;
  const P = (d, fill = 'none', stroke = '', wide = 3, more = '') => `<path d="${d}" fill="${fill}"${line(stroke, wide)} ${more}/>`;
  const L = (x1, y1, x2, y2, color = INK, wide = 3, more = '') => `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"${line(color, wide)} ${more}/>`;
  const E = (x, y, emoji, size = 36) => `<text x="${x}" y="${y}" font-size="${size}" text-anchor="middle" dominant-baseline="central">${emoji}</text>`;
  const G = (x, y, scale, ...parts) => `<g transform="translate(${x} ${y}) scale(${scale})">${parts.flat(3).join('')}</g>`;
  const tap = (name, ...parts) => `<g data-tap="${name}">${parts.flat(3).join('')}</g>`;
  function arrow(x1, y1, x2, y2, color = INK, wide = 5, bend = 0) {
    const [mx, my] = [(x1 + x2) / 2 - (y2 - y1) * bend, (y1 + y2) / 2 + (x2 - x1) * bend]; // where a bent arrow leans to
    const angle = Math.atan2(y2 - my, x2 - mx), head = wide * 2.6, [bx, by] = [x2 - Math.cos(angle) * head, y2 - Math.sin(angle) * head], [px, py] = [Math.sin(angle) * head * 0.62, Math.cos(angle) * head * 0.62];
    return `${P(`M${fixed(x1)} ${fixed(y1)}Q${fixed(mx)} ${fixed(my)} ${fixed(bx)} ${fixed(by)}`, 'none', color, wide)}${P(`M${fixed(x2)} ${fixed(y2)}L${fixed(bx - px)} ${fixed(by + py)}L${fixed(bx + px)} ${fixed(by - py)}Z`, color, color, 2)}`;
  }
  // A label in a box that always fits it. x, y is its middle.
  const pill = (x, y, text, back = INK, color = '#fff', size = 19) => { const w = width(text, size) + size * 1.4; return `${R(fixed(x - w / 2), fixed(y - size * 0.9), fixed(w), fixed(size * 1.8), fixed(size * 0.9), back)}${T(x, fixed(y + size * 0.35), text, size, color)}`; };
  const ball = (x, y, r, color, text = '', size = r * 0.85, ink = '#fff') => `${C(x, y, r, color)}${C(x, y, r, 'url(#shine)')}${text === '' ? '' : T(x, fixed(y + size * 0.36), text, size, ink)}`;
  const lines = (x, y, rows, size = 20, color = INK, anchor = 'middle') => rows.map((row, i) => T(x, fixed(y + i * size * 1.25), row, size, color, anchor)).join('');
  // Threes of numbers from 0 to 1 that look random but are the same every time: for stars, bubbles or leaves
  const some = (n, seed = 1) => { let s = seed * 7919 + 1; const next = () => { s = (s * 16807) % 2147483647; return s / 2147483647; }; next(); return Array.from({ length: n }, () => [next(), next(), next()]); };
  const mix = (from, to, share) => `#${[1, 3, 5].map((i) => Math.round(parseInt(from.slice(i, i + 2), 16) * (1 - share) + parseInt(to.slice(i, i + 2), 16) * share).toString(16).padStart(2, '0')).join('')}`;
  const show = (v, digits = 6) => Number(Number(v).toPrecision(digits)).toLocaleString('en-US', { maximumFractionDigits: 8 }).replace('-', '−');

  // A graph inside the box at = [x, y, width, height]. x and y are [from, to, step]. curves: [{ points | f, color, dash }],
  // bars: [[x, y, color]], dots: [{ x, y, text, color, guides }]. more(X, Y) adds shapes; X and Y turn the graph's numbers
  // into places in the drawing.
  function graph({ x, y, xName = '', yName = '', curves = [], bars = [], dots = [], at = [0, 0, 480, 320], ink = INK, back = '#fff', xText = show, yText = show, more }) {
    const size = 17, steps = ([from, to, step]) => Array.from({ length: Math.floor((to - from) / step + 1e-9) + 1 }, (_, i) => from + i * step);
    const left = Math.max(...steps(y).map((v) => width(yText(v), size))) + 16;
    const [l, r, t, b] = [at[0] + left, at[0] + at[2] - 16, at[1] + (yName ? 40 : 14), at[1] + at[3] - (xName ? 56 : 30)];
    const [X, Y] = [(v) => fixed(l + ((v - x[0]) / (x[1] - x[0])) * (r - l)), (v) => fixed(b - ((v - y[0]) / (y[1] - y[0])) * (b - t))];
    let out = R(l, t, r - l, b - t, 6, back);
    for (const v of steps(x)) out += `${L(X(v), t, X(v), b, '#8882', 1.5)}${T(X(v), b + 22, xText(v), size, ink)}`;
    for (const v of steps(y)) out += `${L(l, Y(v), r, Y(v), '#8882', 1.5)}${T(l - 9, Y(v) + 6, yText(v), size, ink, 'end')}`;
    const [zeroX, zeroY] = [X(Math.max(x[0], Math.min(x[1], 0))), Y(Math.max(y[0], Math.min(y[1], 0)))];
    for (const [bx, by, color = 'var(--main)'] of bars) { const wide = (X(x[0] + x[2]) - l) * 0.62; out += R(fixed(X(bx) - wide / 2), Math.min(Y(by), zeroY), fixed(wide), Math.abs(zeroY - Y(by)), 6, color); }
    out += L(l, zeroY, r, zeroY, ink, 3) + L(zeroX, t, zeroX, b, ink, 3);
    for (const { points, f, color = 'var(--main)', dash = '', wide = 6, from = x[0], to = x[1] } of curves) {
      const all = points || Array.from({ length: 161 }, (_, i) => from + ((to - from) * i) / 160).map((v) => [v, f(v)]);
      const [low, high] = [y[0] - (y[1] - y[0]) * 1e-6, y[1] + (y[1] - y[0]) * 1e-6];
      let [d, on] = ['', false]; // a curve that leaves the graph starts again where it comes back
      for (const [u, v] of all) { const inside = v >= low && v <= high; if (inside) d += `${on ? 'L' : 'M'}${X(u)} ${Y(v)}`; on = inside; }
      if (d) out += P(d, 'none', color, wide, dash && `stroke-dasharray="${dash}"`);
    }
    out += more ? [more(X, Y)].flat(3).join('') : '';
    for (const { x: dx, y: dy, text = '', color = '#f59e0b', guides = true } of dots) {
      if (guides) out += L(X(dx), zeroY, X(dx), Y(dy), color, 3.5, 'stroke-dasharray="8 8"') + L(X(dx), Y(dy), zeroX, Y(dy), color, 3.5, 'stroke-dasharray="8 8"');
      out += C(X(dx), Y(dy), 10, color, '#fff', 4);
      if (text) { const half = width(text, 18) / 2 + 13; out += pill(Math.min(r - half, Math.max(l + half, X(dx))), Y(dy) - t > 44 ? Y(dy) - 28 : Y(dy) + 30, text, INK, '#fff', 18); }
    }
    if (xName) out += T((l + r) / 2, b + 48, xName, 18, ink);
    if (yName) out += T(at[0] + 4, at[1] + 22, yName, 18, ink, 'start');
    return out;
  }
  const svg = (w, h, ...parts) => `<svg viewBox="0 0 ${w} ${h}" role="img"><defs><radialGradient id="shine" cx=".35" cy=".3" r=".75"><stop offset="0" stop-color="#fff" stop-opacity=".6"/><stop offset=".45" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".22"/></radialGradient></defs>${parts.flat(3).join('')}</svg>`;
  return { INK, T, big, R, C, P, L, E, G, tap, arrow, pill, ball, lines, some, mix, show, graph, width, svg };
})();
