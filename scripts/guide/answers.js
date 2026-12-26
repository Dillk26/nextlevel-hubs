// Checks the answers in a study guide, however a student writes them: numbers with their units, words, and tapped choices.
// The builder puts this file into the page before Gemini's own script (gemini.mjs), and gemini.md tells Gemini how to use it.
window.hub = (() => {
  // ---------- Text
  const [LOW, HIGH, FLAT] = ['₀₁₂₃₄₅₆₇₈₉₊₋₍₎', '⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻⁽⁾', '0123456789+-()'];
  const flat = (letters, row) => [...letters].map((c) => FLAT[row.indexOf(c)]).join('');
  // As a keyboard would write it: x² → x^2, H₂O → H2O, 3 × 10<sup>4</sup> → 3 x 10^4
  const typed = (text) => String(text ?? '')
    .replace(/<sup>(.*?)<\/sup>/g, '^$1').replace(/<[^>]*>/g, '')
    .replace(/[⁰¹²³⁴-⁹⁺⁻⁽⁾]+/g, (m) => `^${flat(m, HIGH)}`).replace(/[₀-₉₊₋₍₎]+/g, (m) => flat(m, LOW))
    .replace(/[−–—]/g, '-').replace(/[×✕·⋅*]/g, 'x').replace(/[’‘`]/g, "'").replace(/[“”]/g, '"').replace(/[º˚]/g, '°').replace(/½/g, '1/2').replace(/¼/g, '1/4').replace(/¾/g, '3/4')
    .replace(/\s+/g, ' ').trim();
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

  // ---------- Is it right? A question has choices and answer (the place of the right one), or number (the right answer with
  // its unit, or several), with digits and within, or words (all right spellings), with exact.
  const word = (text, exact) => { const t = typed(text).replace(/[\s^"]/g, '').replace(/(?<!\d)[.,;:!?]|[.,;:!?](?!\d)/g, ''); return exact ? t : t.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, ''); };
  const bare = (text) => typed(text).replace(/^(?:the|an?|to)\s+/i, '');
  // The place of the tapped choice. Its text is understood, too.
  const placeOf = ({ choices }, given) => (/^\d$/.test(given) ? Number(given) : choices.indexOf(given));
  function checkWords({ words, exact }, given) {
    const same = (strict) => list(words).some((t) => word(t, strict) === word(given, strict) || word(bare(t), strict) === word(bare(given), strict));
    if (same(exact)) return { right: true };
    return exact && same(false) ? { almost: true, say: 'Almost. Capital letters and accents count here.' } : {};
  }
  function checkNumber(number, { digits, within }, given) {
    const [mine, goal] = [readNumber(given), readNumber(number)];
    if (!mine || !goal) return {};
    // 2.667 and 8/3 are right where our answer says 2.67. With fewer digits, the next number could be a wrong answer.
    // Whoever rounds on the way ends up close by, 18.01 instead of 18.02. That is right too, unless the question says how close.
    const off = Math.abs(mine.value - goal.value), tiny = Math.abs(goal.value) * 1e-9 + 1e-12;
    const unit = goal.rest.trim(), sameUnit = !unit || unitOf(unit) === unitOf(mine.rest);
    if (off > Math.max(within ?? (digits ? Math.abs(goal.value) * 0.005 : 0), goal.most > 2 && goal.half) + tiny) {
      // 4.3 where the answer is 4.27: right, only rounded too far. Not with one digit, and not 120 for 123 in a plain calculation.
      const step = 10 ** (Math.floor(Math.log10(Math.abs(mine.value))) - mine.least + 1);
      const rounded = mine.least > 1 && (goal.fraction || mine.least < (digits || goal.most)) && (digits || mine.half) && off <= step / 2 + tiny;
      return rounded ? { almost: true, say: `Right, but rounded too far.${digits ? ` Give ${digits} significant figures${sameUnit ? '' : ' and the unit'}.` : ''}` } : {};
    }
    if (!sameUnit) return { almost: true, say: mine.rest.trim() ? `Right number, but the unit should be ${unit}.` : 'Right number. Now add the unit!' };
    if (digits && !mine.fraction && (mine.most < digits || mine.least > digits)) return { almost: true, say: `Right value. Now write it with ${digits} significant figures.` };
    return { right: true };
  }
  // slips: what went wrong when a student gives exactly this wrong answer. For choices one line at the place of each choice,
  // otherwise pairs of a wrong answer and its line. A number belongs to the nearest one, but not if the right answer is as near.
  function slipOf({ choices, words, number, slips }, given) {
    if (choices) return slips?.[placeOf({ choices }, given)];
    const pairs = list(slips).filter(Array.isArray);
    if (words) return pairs.find(([wrong]) => word(wrong) === word(given))?.[1];
    const mine = readNumber(given), far = (text) => Math.abs(mine?.value - readNumber(text)?.value);
    const [nearest] = pairs.filter(([wrong]) => far(wrong) <= Math.abs(readNumber(wrong).value) * 0.005).sort(([a], [b]) => far(a) - far(b));
    return nearest && !list(number).some((right) => far(right) <= far(nearest[0])) ? nearest[1] : '';
  }
  function check(question, given) {
    const { choices, answer, words, number } = question;
    const tries = choices ? [{ right: placeOf(question, given) === Number(answer) }]
      : !String(given ?? '').trim() ? [{ say: 'Type your answer first.' }]
        : words ? [checkWords(question, given)] : list(number).map((n) => checkNumber(n, question, given));
    const slip = slipOf(question, given); // a typical wrong number is wrong, however close it comes: 28.4 for 28.5
    const { right = false, almost = false, say = '' } = (slip && !choices && !words && {}) || tries.find((r) => r.right) || tries.find((r) => r.almost) || tries[0] || {};
    return { right, almost, say: say || (!right && slip) || '', solution: choices ? choices[answer] : list(words ?? number)[0] };
  }

  // ---------- Before the first question is shown: the right answers go to other places, the same at every visit. all: every
  // question of the page, for our own check (sat-act/lib/look.mjs).
  const PLACES = [2, 0, 3, 1, 3, 0, 2, 1, 0, 3, 1, 2];
  const all = new Set();
  let turn = 0;
  const questionsIn = (x) => {
    if (!x || typeof x !== 'object') return [];
    return x.choices || x.words || x.number !== undefined ? [x] : Object.values(x).flatMap(questionsIn);
  };
  // For choices: a line at the place of each, also when the right one was left out or when they came as pairs
  function linesOf({ choices, answer, slips }) {
    const lines = list(slips);
    if (lines.some(Array.isArray)) return choices.map((choice, i) => lines.find((pair) => pair?.[0] === choice || pair?.[0] === i)?.[1] || '');
    if (lines.length === choices.length - 1) lines.splice(answer, 0, '');
    return choices.map((_, i) => lines[i] || '');
  }
  function prepare(questions) {
    for (const q of questionsIn(questions)) {
      if (all.has(q)) continue;
      all.add(q);
      if (!q.choices?.[q.answer]) continue;
      q.slips = linesOf(q);
      const to = PLACES[turn++ % PLACES.length] % q.choices.length;
      for (const row of [q.choices, q.slips]) [row[q.answer], row[to]] = [row[to], row[q.answer]];
      q.answer = to;
    }
    return questions;
  }
  return { prepare, check, all };
})();
