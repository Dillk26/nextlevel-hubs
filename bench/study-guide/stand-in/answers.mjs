// How the finished pages judge what a student types (hub.check in scripts/guide/page.js and answers.js): many ways to write an answer
import fs from 'node:fs'; import vm from 'node:vm';
const page = vm.createContext({ GUIDE: {}, location: { pathname: '' }, matchMedia: () => ({}), document: { createElement: () => ({ getContext: () => ({}) }) } });
const check = vm.runInContext(`${fs.readFileSync(new URL('../../../scripts/guide/page.js', import.meta.url), 'utf8')}\nhub.check`, page);
const n = (number, more = {}) => ({ number, ...more });
const table = [
  [n('1250'), { right: ['1250', '1,250', ' 1250 ', '1250.0', 'x = 1250', 'x=1250', '1.25e3', '1.25 x 10^3', '1.25*10^3', '1.25 × 10³', '= 1250', '1250 apples'], wrong: ['125', '12500', '1251', 'abc', '-1250', '1 250'] }],
  [n('-3.5'), { right: ['-3.5', '−3.5', '–3.5', '- 3.5', '-3.50', '-7/2', '-3 1/2', 'x = -3.5'], wrong: ['3.5', '-3.6', '-3'] }],
  [n('0.75'), { right: ['0.75', '.75', '3/4', '¾', '6/8', '75e-2'], wrong: ['0.8', '3/5', '75'] }],
  [n('1/3'), { right: ['1/3', '2/6', '0.333333333333'], wrong: ['0.3', '3'] }],
  [n('2.67'), { right: ['2.67', '2.667', '8/3', '2.6667', '2 2/3'], wrong: ['2.6', '2.68', '2.66', '3'] }],
  [n('0.5'), { right: ['0.5', '1/2', '½', '.50'], wrong: ['0.45', '0.54', '5'] }],
  [n('3.50', { unit: 'g/mL', digits: 3 }), { right: ['3.50 g/mL', '3.50g/ml', '3.50 g per mL', '3.50 grams per milliliter', '3.50 g mL^-1', '3.50 g·mL⁻¹'], almost: ['3.50', '3.5 g/mL', '3.500 g/mL', '3.50 kg/L', '3.50 g'], wrong: ['3.40 g/mL', '35.0 g/mL', 'g/mL', '-3.50 g/mL'] }],
  [n('25', { unit: '°C' }), { right: ['25 °C', '25°C', '25 C', '25 degrees celsius', '25 degrees C', '25 deg C', '25 Celsius', '25º C', '25˚C'], almost: ['25', '25 K', '25 °F'], wrong: ['24 °C'] }],
  [n('90', { unit: '°' }), { right: ['90°', '90 degrees', '90 deg', '90º'], almost: ['90'], wrong: ['91°'] }],
  [n('12.50', { unit: '$' }), { right: ['$12.50', '$12.5', '12.50$', '12.50 dollars', '12.5 USD', '$ 12.50'], almost: ['12.50'], wrong: ['$12.05'] }],
  [n('75', { unit: '%' }), { right: ['75%', '75 %', '75 percent', '75 per cent'], almost: ['75'], wrong: ['0.75'] }],
  [n('9.8', { unit: ['m/s²', 'N/kg'] }), { right: ['9.8 m/s²', '9.8 m/s^2', '9.8 m/s2', '9.8 m s^-2', '9.8 meters per second squared', '9.8 N/kg', '9.8 newtons per kilogram'], almost: ['9.8 m/s', '9.8'], wrong: ['9.9 m/s^2'] }],
  [n('54', { unit: 'cm³' }), { right: ['54 cm³', '54 cm^3', '54 cm3', '54 cubic centimeters', '54 cc', '54 centimeters cubed'], almost: ['54 cm', '54 cm²', '54 mL'], wrong: ['45 cm^3'] }],
  [n('6.02 x 10^23'), { right: ['6.02 x 10^23', '6.02e23', '6.02 × 10²³', '6.02*10^23', '6.02 x 10^{23}'.replace(/[{}]/g, ''), '6.022 x 10^23'], wrong: ['6.02 x 10^22', '6.02', '6.03e23'] }],
  [n('18.02', { unit: 'g/mol', digits: 4 }), { right: ['18.02 g/mol', '18.02 grams per mole', '18.02g/mol', '18.01 g/mol'], almost: ['18 g/mol', '18.0 g/mol', '18.02'], wrong: ['17 g/mol'] }],
  [n('1200', { digits: 2 }), { right: ['1200', '1.2 x 10^3', '1.2e3'], almost: ['1.20 x 10^3'], wrong: ['1210'] }],
  [n('32.5', { unit: 'mL', within: 0.2 }), { right: ['32.5 mL', '32.4 mL', '32.6 ml', '32.7 milliliters'], almost: ['32.5'], wrong: ['32.8 mL', '33 mL'] }],
  [n('12', { unit: 'apples' }), { right: ['12 apples', '12 apple'], almost: ['12'], wrong: ['13 apples'] }],
  [n('0'), { right: ['0', '0.0', '-0'], wrong: ['1', 'o'] }],
  [n('2', { unit: 'mol/L' }), { right: ['2 mol/L', '2 M', '2 moles per liter'], almost: ['2 mol'], wrong: ['3 M'] }],
  [{ text: ['iron(III) oxide', 'ferric oxide'] }, { right: ['iron(III) oxide', 'Iron (III) Oxide', 'iron (iii) oxide', 'ferric oxide.', 'the ferric oxide'], wrong: ['iron(II) oxide', 'iron oxide'] }],
  [{ text: ['H₂O'] }, { right: ['H2O', 'h2o', 'H₂O', 'H<sub>2</sub>O'], wrong: ['HO', 'H2O2'] }],
  [{ text: ['Fe<sup>3+</sup>'] }, { right: ['Fe3+', 'Fe^3+', 'Fe³⁺', 'fe 3+'], wrong: ['Fe2+', 'Fe'] }],
  [{ text: ['él habló'], exact: true }, { right: ['él habló', ' él  habló. '], almost: ['el hablo', 'Él habló'], wrong: ['ella habló'] }],
  [{ text: ['mitochondrion', 'mitochondria'] }, { right: ['Mitochondria', 'the mitochondrion', 'a mitochondrion!'], wrong: ['nucleus'] }],
  [{ text: ['1776'] }, { right: ['1776', 'in 1776'.slice(3)], wrong: ['1777'] }],
  [{ text: ['3:2'] }, { right: ['3:2', '3 : 2'], wrong: ['2:3', '32'] }],
  [{ text: ['1s²2s²2p⁶'] }, { right: ['1s2 2s2 2p6', '1s^2 2s^2 2p^6', '1s²2s²2p⁶'], wrong: ['1s2 2s2 2p5'] }],
  [{ text: ["Newton's second law"] }, { right: ['newton’s second law', "Newton's second law"], wrong: ["Newton's third law"] }],
  [{ choices: ['a', 'b', 'c'], right: 1 }, { right: [1, '1'], wrong: [0, 2], empty: [undefined, null, ''] }],
  [{ open: 'because' }, { right: [{ text: 'x', right: true }], wrong: [{ text: 'x', right: false }], empty: [{ text: 'x' }, undefined] }],
];
let bad = 0, all = 0;
const expect = (what, got, wanted) => { all++; if (JSON.stringify(got) !== JSON.stringify(wanted)) { bad++; console.log(`BAD ${what}: ${JSON.stringify(got)}, should be ${JSON.stringify(wanted)}`); } };

// The same list for the script in Gemini's pages (scripts/guide/answers.js)
const hub = vm.runInContext(`${fs.readFileSync(new URL('../../../scripts/guide/answers.js', import.meta.url), 'utf8')}\nwindow.hub`, vm.createContext({ window: {} }));
const how = (r) => (r.empty ? 'empty' : r.right ? 'right' : r.almost ? 'almost' : 'wrong');
for (const [part, wanted] of table) for (const [say, tries] of Object.entries(wanted)) for (const t of tries) {
  expect(`${JSON.stringify(part)}, ${JSON.stringify(t)}`, how(check({ parts: [part] }, [t])), say);
  if (part.open) continue;
  const { text: words, right: answer, number, unit = '', ...rest } = part;
  const goals = number && [].concat(unit).map((u) => (u === '$' ? `$${number}` : `${number} ${u}`));
  expect(`hub, ${JSON.stringify(part)}, ${JSON.stringify(t)}`, how(hub.check({ ...rest, words, answer, number: goals, unit: 5 }, t)), say === 'empty' ? 'wrong' : say);
}

// Only the script in Gemini's pages: rounded too far is almost right, and a question can say how close is close enough
const newer = [
  [{ number: '4.27 L', digits: 3 }, { right: ['4.27 L', '4.26 L', '4.28 L'], almost: ['4.3 L', '4.3', '4.273 L'], wrong: ['4.2 L', '4.4 L', '4 L', '5 L', '43 L'] }],
  [{ number: '8780 J', digits: 3 }, { right: ['8780 J', '8.78e3 J', '8790 J', '8800 J'], almost: ['8.8e3 J', '8778 J'], wrong: ['9000 J', '8600 J', '4180 J'] }],
  [{ number: '0.0800 M', digits: 3 }, { right: ['0.0800 M'], almost: ['0.08 M', '0.080 M', '0.0800'], wrong: ['0.1 M', '0.8 M'] }],
  [{ number: '28.5 g', digits: 3, within: 0 }, { right: ['28.5 g', '28.5 grams'], almost: ['28.5', '28.46 g', '29 g'], wrong: ['28.4 g', '28.6 g', '30 g'] }],
  [{ number: '1/3' }, { right: ['1/3', '2/6'], almost: ['0.33', '0.333'], wrong: ['0.3', '0.34', '3'] }],
  [{ number: '2.67' }, { right: ['2.67', '8/3'], almost: ['2.7'], wrong: ['2.6', '3'] }],
  [{ number: '145' }, { right: ['145'], wrong: ['150', '140', '144', '146'] }],
  [{ number: '-3.55' }, { right: ['-3.55'], almost: ['-3.6'], wrong: ['3.6', '-3.4', '0'] }],
  [{ number: '36.5 mL', digits: 3, within: 0.2 }, { right: ['36.4 mL', '36.7 mL'], almost: ['36.5'], wrong: ['36.2 mL', '35 mL'] }],
];
for (const [part, wanted] of newer) for (const [say, tries] of Object.entries(wanted)) for (const t of tries) expect(`hub, ${JSON.stringify(part)}, ${JSON.stringify(t)}`, how(hub.check(part, t)), say);

const balloon = { unit: 5, number: '4.27 L', digits: 3, slips: [['8.00', 'You doubled °C.'], ['3.74', 'Upside down.']] };
const said = (q, given) => { const { right, almost, say, solution } = hub.check(q, given); return [right, almost, say, solution]; };
expect('a typical mistake', said(balloon, '8 L'), [false, false, 'You doubled °C.', '4.27 L']);
expect('the same without a unit', said(balloon, '8.0'), [false, false, 'You doubled °C.', '4.27 L']);
expect('another mistake', said(balloon, '5 L'), [false, false, '', '4.27 L']);
expect('no unit', said(balloon, '4.27'), [false, true, 'Right number. Now add the unit!', '4.27 L']);
expect('nothing', said(balloon, ' '), [false, false, 'Type your answer first.', '4.27 L']);
expect('right', said(balloon, '4.27 liters'), [true, false, '', '4.27 L']);
expect('another unit', said(balloon, '4270 mL')[0], false);
expect('rounded too far', said(balloon, '4.3 L'), [false, true, 'Right, but rounded too far. Give 3 significant figures.', '4.27 L']);
expect('and without a unit', said(balloon, '4.3')[2], 'Right, but rounded too far. Give 3 significant figures and the unit.');
// From the fourth run: typical mistakes that come close to the right answer
const round = { number: '28.5 g', digits: 3, slips: [['28.4', 'Look at the next digit.'], ['28.46', 'Four figures.']] }, liquid = { number: '0.789 g/mL', digits: 3, slips: [['1.27', 'Upside down.'], ['0.788', 'Round up.']] };
expect('a mistake close by', [said(round, '28.4 g'), said(round, '28.46 g'), said(liquid, '0.788 g/mL'), said({ number: '2.4 L', digits: 2, within: 0.1, slips: [['2.5', 'Divide again.']] }, '2.5 L')].map((r) => [r[0], r[1], r[2]]), [[false, false, 'Look at the next digit.'], [false, false, 'Four figures.'], [false, false, 'Round up.'], [false, false, 'Divide again.']]);
expect('the right answers next to them', [said(round, '28.5 g')[0], said(liquid, '0.789 g/mL')[0], said(liquid, '0.790 g/mL')[0], said(liquid, '0.7886 g/mL')[1]], [true, true, true, true]);
expect('the right answer in the list of mistakes', said({ number: '2.50 mol', digits: 3, slips: [['2.5', 'Keep the zero.']] }, '2.50 mol')[0], true);
expect('a wrong name', said({ words: ['copper(II) chloride'], slips: [['copper chloride', 'Which copper?']] }, 'Copper Chloride'), [false, false, 'Which copper?', 'copper(II) chloride']);
expect('dollars', said({ number: '$12.50' }, '12.5 dollars'), [true, false, '', '$12.50']);
expect('a power of ten', said({ number: ['3.01 × 10²³ molecules', '3.01 × 10²³ particles'] }, '3.01e23 particles'), [true, false, '', '3.01 × 10²³ molecules']);
expect('a capital letter', said({ words: ['CO'], exact: true }, 'Co')[1], true);

// Each choice keeps its line, and the right answers are spread
const quiz = (from) => Array.from({ length: 24 }, (_, i) => ({ id: `${from}${i}`, choices: ['right', 'w1', 'w2', 'w3'], answer: 0, slips: i % 2 ? ['', 'one', 'two', 'three'] : ['one', 'two', 'three'] }));
const lists = { 1: quiz('a'), 2: { title: 'Atoms', questions: quiz('b') }, exam: [balloon] };
hub.prepare(lists);
const seen = [...lists[1], ...lists[2].questions];
expect('all of them are known', hub.all.size, 49);
expect('spread over A to D', [0, 1, 2, 3].map((place) => seen.filter((q) => q.answer === place).length), [12, 12, 12, 12]);
expect('each choice keeps its line', seen.every((q) => q.choices.every((c, i) => said(q, i)[0] === (c === 'right') && said(q, String(i))[2] === { right: '', w1: 'one', w2: 'two', w3: 'three' }[c])), true);
const odd = [{ choices: ['a', 'b', 'c'], answer: 1, slips: [['a', 'Not a.'], [2, 'Not c.']] }, { choices: ['a', 'b'], answer: 5 }, { choices: ['a', 'b', 'c', 'd'], answer: 3 }, { number: '5', slips: 'Think again.' }];
hub.prepare(odd);
expect('lines that came as pairs', ['a', 'b', 'c'].map((c) => said(odd[0], odd[0].choices.indexOf(c))[2]), ['Not a.', '', 'Not c.']);
expect('no lines, a choice that is not there, a line without its answer', [said(odd[2], 0)[2], said(odd[1], 0)[0], said(odd[3], '4')[2]], ['', false, '']);
const before = JSON.stringify(lists);
hub.prepare(lists[1]);
expect('a second time changes nothing', JSON.stringify(lists), before);
expect('the text instead of the place', said(seen[0], 'right')[0], true);
console.log(`${all - bad} of ${all} fine`);
