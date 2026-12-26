// How the finished pages judge what a student types (hub.check in scripts/guide/page.js): many ways to write an answer
import fs from 'node:fs'; import vm from 'node:vm';
const page = vm.createContext({ GUIDE: {}, location: { pathname: '' }, matchMedia: () => ({}), document: { createElement: () => ({ getContext: () => ({}) }) } });
const check = vm.runInContext(`${fs.readFileSync(new URL('../../../scripts/guide/page.js', import.meta.url), 'utf8')}\nhub.check`, page);
const n = (number, more = {}) => ({ number, ...more });
const table = [
  [n('1250'), { right: ['1250', '1,250', ' 1250 ', '1250.0', 'x = 1250', 'x=1250', '1.25e3', '1.25 x 10^3', '1.25*10^3', '1.25 × 10³', '= 1250', '1250 apples'], wrong: ['125', '12500', '1251', 'abc', '-1250', '1 250'] }],
  [n('-3.5'), { right: ['-3.5', '−3.5', '–3.5', '- 3.5', '-3.50', '-7/2', '-3 1/2', 'x = -3.5'], wrong: ['3.5', '-3.6', '-3'] }],
  [n('0.75'), { right: ['0.75', '.75', '3/4', '¾', '6/8', '75e-2'], wrong: ['0.8', '3/5', '75'] }],
  [n('1/3'), { right: ['1/3', '2/6', '0.333333333333'], wrong: ['0.3', '3'] }],
  [n('2.67'), { right: ['2.67', '2.667', '8/3', '2.6667', '2 2/3'], wrong: ['2.7', '2.6', '2.68', '2.66', '3'] }],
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
for (const [part, wanted] of table) for (const [say, tries] of Object.entries(wanted)) for (const t of tries) {
  all++;
  const r = check({ parts: [part] }, [t]);
  const got = r.empty ? 'empty' : r.right ? 'right' : r.almost ? 'almost' : 'wrong';
  if (got !== say) { bad++; console.log(`BAD ${JSON.stringify(part)}: ${JSON.stringify(t)} is ${got}, should be ${say} (${r.say})`); }
}
console.log(`${all - bad} of ${all} fine`);
