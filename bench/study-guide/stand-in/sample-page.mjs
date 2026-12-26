// A small study page with the attributes that the screens of a guide are asked to have. Mistakes can be switched on, for
// look.mjs, to see whether they are found.
export function samplePage(mistakes = []) {
  const has = (name) => mistakes.includes(name);
  const units = ['Atoms', 'Gases', 'Acids'];
  const part = (size, press) => `<svg viewBox="0 0 340 120" width="100%"><g role="button" tabindex="0" aria-label="Neon" onclick="${press}"><rect x="20" y="20" width="${size}" height="${size}" rx="3" fill="#6d28d9"/></g><text x="150" y="60" font-size="20">tap the square</text></svg>`;
  const extra = '<div class="card" style="grid-column:1/-1"><button style="position:relative">Quiz<b style="position:absolute;right:-9px;top:-9px;background:#be123c;color:#fff;border-radius:9px;padding:0 6px">12</b></button></div>'
    + (has('cut off') ? '<div class="card" style="height:40px;overflow:hidden"><p style="margin:0">A long text in a card that is not tall enough for it, so that its last lines are missing for good on every screen, wide or narrow, because it goes on and on.</p></div>' : '')
    + (has('tiny part') ? part(9, '') : '')
    + (has('part throws') ? part(40, 'nobody()') : '')
    + (has('wide row') ? '<nav style="position:fixed;left:0;right:0;bottom:0;background:#fff">Bar</nav><div class="row" style="width:900px;background:#fde68a">A row that is too wide</div>' : '');
  // Questions for hub (scripts/guide/answers.js), with one mistake or none
  const asked = {
    'own answer': { digits: 2 }, 'right mistake': { slips: [['4.27', 'Round at the end.']] }, 'mistake close by': { slips: [['4.26', 'Round at the end.']] }, 'hint tells': { hint: 'It is a little more than 4 L: 4.27 L.' },
    'same choice': { number: undefined, choices: ['4.27 L', '8.00 L', '8.00 L', '3.74 L'], answer: 0 }, questions: {},
  };
  const question = Object.entries(asked).filter(([name]) => has(name)).map(([, wrong]) => ({ id: 'w1', ask: 'A balloon holds 4.00 L at 20 °C. How big is it at 40 °C?', unit: 2, number: '4.27 L', digits: 3, slips: [['8.00', 'You doubled °C.']], hint: 'Kelvins!', ...wrong }));
  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Sample</title>
<link href="https://fonts.googleapis.com/css2?family=Fredoka:wght@500;700&family=Nunito:wght@400;700&display=swap" rel="stylesheet">
<style>
body{margin:0;font:17px/1.5 Nunito,sans-serif;background:#eef4ff;color:#1c2340}h1,h2{font-family:Fredoka,sans-serif}
header{background:linear-gradient(120deg,#4f46e5,#c026d3);color:#fff;padding:16px 24px${has('tall header') || has('header scrolls away') ? ';position:sticky;top:0;height:170px' : ''}}${has('tall header') ? 'main{min-height:1500px}' : ''}${has('header scrolls away') ? 'html,body{overflow-x:hidden;height:100%}main{min-height:1500px}' : ''}
nav{display:flex;flex-wrap:wrap;gap:8px;padding:12px 24px}
button{border:0;border-radius:14px;padding:12px 18px;background:#fff;color:#1c2340;box-shadow:0 2px 6px #0002;cursor:pointer}
main{max-width:1150px;margin:auto;padding:16px;display:grid;gap:16px;grid-template-columns:repeat(auto-fit,minmax(260px,1fr))}
.card{background:#fff;border-radius:18px;padding:18px}.answer{font-size:${has('small box') ? 13 : 17}px;padding:10px;width:150px}
</style></head><body>
<header><h1>Sam's Sample Lab</h1></header><nav id="menu"></nav><main id="main"></main>
<script>
const UNITS = ${JSON.stringify(units)};
${question.length ? `hub.prepare(${JSON.stringify(question)});` : ''}
let playing = '';
const main = document.getElementById('main'), menu = document.getElementById('menu');
const views = {
  Home: () => '<div class="card"><h2>Ready, Sam?</h2><p>Three short stops today.</p></div>',
  Lessons: () => UNITS.map((u) => '<button data-unit="' + u + '" onclick="lesson(\\'' + u + '\\')"><b>' + u + '</b><br>Open the lesson</button>').join(''),
  Practice: () => ${has('open game') ? 'playing || ' : ''}['Quiz', 'Match game'].map((g) => '<button data-start="' + g + '" onclick="play(\\'' + g + '\\')">Start: ' + g + '</button>').join(''),
  Exam: () => ${has('empty') ? "''" : `'<div class="card"><h2>Final exam</h2><p>Forty questions in ninety minutes.</p><button data-start="Exam" onclick="play(\\'Exam\\')">Begin</button></div>'`},
};
function show(v) { menu.innerHTML = Object.keys(views).map((k) => '<button data-view="' + k + '" onclick="show(\\'' + k + '\\')">' + k + '</button>').join(''); main.innerHTML = views[v](); }
function lesson(u) {
  ${has('dead units') ? 'return;' : ''}
  main.innerHTML = '<div class="card"${has('wide') ? ' style="width:760px"' : ''}><h2>' + u + '</h2><svg viewBox="0 0 500 260" width="100%"><rect x="60" y="60" width="160" height="70" rx="12" fill="#c7d2fe"/><text x="140" y="102" font-size="22" text-anchor="middle">${has('label') ? 'a label that is far too long for its box' : 'nucleus'}</text><circle cx="360" cy="130" r="70" fill="#fbcfe8"/><text x="360" y="136" font-size="22" text-anchor="middle">' + u + '</text></svg></div><div class="card"${has('pale') ? ' style="background:#fff;color:#d8dbe6"' : ''}>One idea about ' + u + '.</div>${extra}<div class="card"><input class="answer" type="text" placeholder="your answer"><button onclick="check(this)">Check</button><p></p></div>';
}
function check(b) { b.nextElementSibling.textContent = b.previousElementSibling.value === '12' ? 'Right!' : 'Not yet'; }
function play(g) { const score = ${has('nan') ? 'UNITS.missing / 2' : has('open game') ? "g === 'Match game' ? UNITS.missing / 2 : 3" : '3'}; main.innerHTML = '<div class="card"><h2>' + g + '</h2><p>Your score: ' + score + '</p><button onclick="${has('throws') ? 'nowhere()' : 'show(\\\'Practice\\\')'}">Next card</button></div>'; playing = main.innerHTML; }
show('Home');
</script></body></html>`;
}
