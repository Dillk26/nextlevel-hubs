// A small study guide for the tests: what a good Claude would answer in each step of scripts/guide.
// stepOf(words) says which step a request belongs to, by the words in it. answers[step](words) is the answer.
const cells = {
  name: 'Cell City', headline: 'One city, one test', welcome: 'Everything from your pages is in here.',
  theme: 'A city at night, seen from above.', style: 'Round shapes with dark outlines.',
  fonts: { display: 'Fredoka', text: 'Nunito' }, ink: '#1e1b4b', page: '#f5f3ff',
  test: [['📝', '20 questions, 45 minutes']], fixes: [{ title: 'Energy', why: 'You mixed up two parts', unit: 1, stop: 1 }],
  units: [{
    name: 'Cells', short: 'Cells', icon: '🦠', goal: 'Know the parts', place: 'a small city with a power plant',
    colors: { main: '#0f766e', bright: '#2dd4bf', soft: '#ccfbf1', deep: '#134e4a' },
    stops: [
      { title: 'The power plant', idea: 'Mitochondria turn sugar into energy.', drawing: 'a cell with a power plant', play: 'the sugar, from 0 to 4 lumps', challenge: 'Make 3 energy', trick: 'Mighty mitochondria', trap: 'Plants have them too' },
      { title: 'The gate', idea: 'The membrane decides what comes in.', drawing: 'a wall with a gate', play: 'the sugar, from 0 to 4 lumps', challenge: 'Let 3 in', trick: 'Membrane means border', trap: 'It is not a wall' },
    ],
  }],
  readings: [],
  questions: [
    { from: 'Packet', label: '1', unit: 1, ask: 'Which part makes energy?', picture: 'a cell with two parts', parts: [{ choices: ['nucleus', 'mitochondrion'], right: 1 }], hint: 'Think of the power plant', steps: ['The mitochondrion turns sugar into energy.'] },
    { from: 'Packet', label: '2', unit: 1, ask: 'A cell is 20 µm wide. How wide is it when it is enlarged 100 times?', parts: [{ number: '2000', unit: 'µm' }], hint: 'Multiply', steps: ['20 times 100 is 2000.'] },
  ],
  words: [{ word: 'cell', icon: '🦠', meaning: 'the smallest living thing', unit: 1 }, { word: 'nucleus', icon: '🏛️', meaning: 'the city hall of a cell', unit: 1 }],
  formulas: [],
};
const more = {
  practice: [{ unit: 1, ask: 'What does the membrane do?', parts: [{ choices: ['It makes energy', 'It decides what comes in'], right: 1 }], hint: 'Think of the gate', steps: ['The membrane is the gate.'] }],
  exam: [{ unit: 1, ask: 'Which part is the city hall?', picture: 'a city hall in a cell', parts: [{ choices: ['nucleus', 'membrane'], right: 0 }], steps: ['The nucleus is in charge.'] }],
  sorts: [{ unit: 1, title: 'Part or no part?', groups: ['Part of a cell', 'Not a part'], items: [['nucleus', 0], ['membrane', 0], ['a chair', 1]] }],
};

const scene = (id) => `<script data-for="${id}">
hub.scene('${id}', {
  start: { sugar: 1 },
  controls: [{ set: 'sugar', name: 'Sugar', from: 0, to: 4 }],
  draw: ({ sugar }) => [R(0, 0, 600, 400, 0, 'var(--soft)'), city(300, 210, 60 + sugar * 25), big(300, 60, \`\${sugar} energy\`, 36)],
  won: ({ sugar }) => sugar === 3,
});
</script>`;
const picture = (id) => `<script data-for="${id}">
hub.picture('${id}', [480, 240], (solved) => [city(150, 120, 70), big(360, 140, solved ? 'Yes!' : '?', 50)]);
</script>`;

// The screens. With TYPO or HOPELESS in the notes, a bracket is missing from the code.
function screens(words) {
  const mistake = words.match(/TYPO|HOPELESS/);
  return `<!DOCTYPE html><html><head><title>Study page</title><style>body { margin: 0; font: 18px var(--text); } header, main { padding: 20px; } button { min-height: 44px; font-size: 16px; }</style></head><body>
<header><h1>Cells</h1><nav><button data-view="home">Home</button> <button data-view="learn">Learn</button> <button data-view="solve">Solve</button></nav></header><main id="main"></main>
<script>const cards = [{ q: 'cell' }${mistake ? ` /* ${mistake} */` : ']'};</script>
<script>
hub.start(() => {
  const main = document.getElementById('main');
  const views = {
    home: () => { main.innerHTML = '<h2>' + hub.html(GUIDE.headline) + '</h2>' + GUIDE.units.map((unit, i) => '<button data-unit="' + (i + 1) + '">' + unit.icon + ' ' + unit.name + '</button>').join(''); main.querySelector('[data-unit]').onclick = views.learn; },
    learn: () => { main.innerHTML = GUIDE.stops.map((stop) => '<section style="' + hub.paint(stop.unit) + '"><h2>' + hub.html(stop.title) + '</h2><div style="max-width:600px" class="stage"></div></section>').join(''); main.querySelectorAll('.stage').forEach((box, i) => hub.stage(GUIDE.stops[i].id, box)); },
    solve: () => { main.innerHTML = '<h2>Questions</h2>'; [...GUIDE.questions, ...GUIDE.practice, ...GUIDE.exam].forEach((q) => main.append(hub.question(q))); },
  };
  document.querySelectorAll('[data-view]').forEach((button) => { button.onclick = views[button.dataset.view]; });
  views.home();
});
</script>
<footer>${words.match(/last line of the page is "(.+?)"/)[1]}</footer></body></html>`;
}

const SAYS = [
  ["A browser can't run this script", 'correction'],
  ['You designed the screens of', 'screens, second look'],
  ['These are your drawings', 'drawings, second look'],
  ['You are one of the artists', 'drawings'],
  ['Design and build the screens', 'screens'],
  ['Write new questions for', 'new questions'],
  ['Plan a study app for', 'plan'],
];
export const stepOf = (words) => SAYS.find(([text]) => words.includes(text))?.[1];

export const answers = {
  plan: () => `\`\`\`json\n${JSON.stringify(cells, null, 1)}\n\`\`\``,
  'new questions': () => JSON.stringify(more),
  drawings: (words) => ['<script data-for="shared">\nconst city = (x, y, r) => [C(x, y, r, "var(--bright)", INK, 5), R(x - 12, y - 20, 24, 40, 5, INK)];\n</script>',
    ...[...words.matchAll(/^### (\S+), a (scene|picture)/gm)].map(([, id, kind]) => (kind === 'scene' ? scene(id) : picture(id)))].join('\n'),
  'drawings, second look': () => 'Nothing to change.',
  screens,
  'screens, second look': () => JSON.stringify({ edits: [{ find: '<h1>Cells', through: '</h1>', replace: '<h1>Cells up close</h1>' }] }),
  correction: (words) => JSON.stringify({ edits: words.includes('HOPELESS') ? [{ find: 'something else', replace: '' }] : [{ find: 'const', replace: 'let' }, { find: "'cell' }", replace: "'cell' }]" }] }),
};
