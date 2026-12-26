// Stand-in answers of an artist: a scene for each stop and a picture for each question, from a few templates.
// bad: { '3.2': 'throws' | 'nan' | 'dead' | 'syntax' | 'missing' | 'overlap' | 'won' | 'never' | 'changes' | 'tiny' | 'out', q12: 'gives away' | … }
const SHARED = `const room = (hour = 0) => [R(0, 0, 600, 400, 0, 'var(--soft)'), R(0, 318, 600, 82, 0, 'var(--bright)', '', 0, 'opacity=".35"'), some(9, 4).map(([a, b, c]) => C(a * 600, b * 300, 8 + c * 16, 'var(--bright)', '', 0, 'opacity=".18"'))];
const flask = (x, y, k, level, color) => G(x, y, k, P('M-22 -90V-30L-70 60Q-78 84 -52 84H52Q78 84 70 60L22 -30V-90Z', '#ffffffcc', INK, 5), P(\`M\${-70 + (1 - level) * 40} \${60 - level * 70}H\${70 - (1 - level) * 40}L70 60Q78 84 52 84H-52Q-78 84 -70 60Z\`, color), R(-30, -98, 60, 14, 6, INK));`;

const scenes = {
  slider: (id, title) => `hub.scene('${id}', {
  start: { heat: 20 },
  controls: [{ set: 'heat', name: '🔥 Heat', from: 0, to: 100, step: 5, show: (heat) => \`\${heat} °C\` }],
  draw: ({ heat }) => [room(), flask(210, 200, 1.5, 0.3 + heat / 160, mix('#38bdf8', '#ef4444', heat / 100)),
    R(470, 60, 34, 250, 17, '#fff', INK, 4), R(476, 304 - heat * 2.3, 22, heat * 2.3, 11, '#ef4444'), pill(487, 350, \`\${heat} °C\`, INK, '#fff', 22),
    big(210, 48, ${JSON.stringify(title)}, 30)],
  won: ({ heat }) => heat >= 80,
});`,
  pick: (id, title) => `hub.scene('${id}', {
  start: { gas: 'he' },
  controls: [{ set: 'gas', name: 'Gas', pick: [['he', 'Helium'], ['ne', 'Neon'], ['ar', 'Argon']] }],
  draw: ({ gas }) => { const [n, color, name] = { he: [2, '#f59e0b', 'Helium'], ne: [10, '#ef4444', 'Neon'], ar: [18, '#7c3aed', 'Argon'] }[gas];
    return [room(), ball(300, 200, 46, color, name.slice(0, 2)), [90, 132, 170].map((r) => C(300, 200, r - 20, 'none', 'var(--main)', 3, 'stroke-dasharray="4 10"')),
      Array.from({ length: n }, (_, i) => { const ring = i < 2 ? 70 : i < 10 ? 112 : 150, all = i < 2 ? 2 : i < 10 ? 8 : 8, a = (i / all) * 6.283; return ball(300 + Math.cos(a) * ring, 200 + Math.sin(a) * ring, 12, '#0ea5e9'); }),
      pill(90, 40, name, color === '#f59e0b' ? '#92400e' : color, '#fff', 24), big(520, 380, \`\${n} e⁻\`, 30)]; },
  won: ({ gas }) => gas === 'ne',
});`,
  tap: (id, title) => `hub.scene('${id}', {
  start: { open: '', night: false },
  controls: [{ set: 'night', name: '🌙 Night' }, { press: 'Close all', does: (s) => { s.open = ''; } }],
  draw: ({ open, night }) => [R(0, 0, 600, 400, 0, night ? '#1e1b4b' : '#bae6fd'), night ? some(40, 2).map(([a, b, c]) => C(a * 600, b * 260, 1 + c * 2, '#fff')) : ball(90, 80, 40, '#fbbf24'),
    ['Air', 'Water', 'Rock'].map((name, i) => tap(name, R(40 + i * 180, 150, 160, 190, 22, ['#38bdf8', '#0369a1', '#92400e'][i], open === name ? '#fbbf24' : '#fff', open === name ? 9 : 4), E(120 + i * 180, 225, ['💨', '🌊', '🪨'][i], 64), big(120 + i * 180, 318, name, 28, '#fff'))),
    open && pill(300, 376, \`\${open} is matter\`, 'var(--main)', '#fff', 22)],
  tap: (s, name) => { s.open = name; },
  won: ({ open }) => open === 'Rock',
});`,
  graph: (id, title) => `hub.scene('${id}', {
  start: { p: 1, n: 1 },
  controls: [{ set: 'p', name: 'Push', from: 1, to: 6, step: 0.5, show: (p) => \`\${p} atm\` }, { press: '➕ Gas', does: (s) => { s.n = Math.min(3, s.n + 1); } }, { press: 'Start again', does: (s) => { s.p = 1; s.n = 1; } }],
  draw: ({ p, n }) => { const v = (12 * n) / p / 3;
    return [room(), R(50, 60, 150, 280, 10, '#fff', INK, 5), R(56, 334 - v * 20, 138, v * 20, 4, 'var(--soft)'), R(44, 322 - v * 20, 162, 16, 6, INK), some(8 * n, 9).map(([a, b]) => C(68 + a * 112, 328 - b * (v * 20 - 12), 6, 'var(--main)')), G(125, 300 - v * 20, 1, R(-9, -30, 18, 50, 5, INK), P('M-34 -26H34V-44H-34Z', '#ef4444')),
      graph({ x: [0, 6, 1], y: [0, 12, 3], xName: 'pressure (atm)', yName: 'volume (L)', curves: [{ f: (x) => (x ? 4 * n / x : 99) }], dots: [{ x: p, y: v, text: \`\${show(v, 2)} L\` }], at: [230, 20, 350, 330], ink: 'var(--ink)' })]; },
  won: ({ p, n }) => (4 * n) / p <= 1,
  move: (box, s, t) => box.querySelectorAll('circle').forEach((c, i) => c.setAttribute('transform', \`translate(\${Math.sin(t * 3 + i) * 3} \${Math.cos(t * 2 + i) * 3})\`)),
});`,
};
const spoil = {
  throws: (code) => code.replace('draw: (', 'draw: (').replace(/draw: \(\{([^}]*)\}\) => /, (m) => `${m}nowhere || `),
  nan: (code) => code.replace('room(),', 'room(), C(300 * undefined, 20, 5),'),
  dead: (code) => code.replace('0.3 + heat / 160', '0.5').replace(/heat \/ 100\)/, '0.5)').replace(/R\(476.*?'#ef4444'\), pill\(.*?22\),/s, ''),
  syntax: (code) => code.replace('won: (', 'won: (('),
  overlap: (code) => code.replace('room(),', "room(), T(300, 370, 'first label', 22), T(330, 374, 'second label', 22),"),
  tiny: (code) => code.replace('room(),', "room(), T(300, 380, 'a very small label', 11),"),
  out: (code) => code.replace('room(),', "room(), T(560, 120, 'a label that runs out', 24),"),
  won: (code) => code.replace(/won: .*,/, 'won: () => true,'),
  never: (code) => code.replace(/won: .*,/, 'won: () => false,'),
  changes: (code) => code.replace(/draw: \(\{ (\w+)[^}]*\}\) => \[/, (m, name) => `draw: (s) => [(s.${name} += 1, ''), (({ ${name} }) => [`).replace(/\],\n {2}won/, '])(s)],\n  won'),
  'gives away': (code) => code.replace("solved ? answer : '?'", 'answer'),
};
export function drawings(ids, { titles = {}, answers = {}, bad = {} } = {}) {
  const kinds = Object.keys(scenes);
  const out = ids.map((id, i) => {
    if (bad[id] === 'missing') return '';
    const code = id.includes('.')
      ? scenes[kinds[(Number(id.split('.')[0]) + Number(id.split('.')[1])) % 4]](id, titles[id] || 'Look!')
      : `hub.picture('${id}', [480, 240], (solved, question) => { const answer = ${JSON.stringify(answers[id] || 'Yes')}; return [flask(120, 130, 1, 0.6, 'var(--bright)'), arrow(220, 130, 290, 130, 'var(--main)', 7), R(305, 70, 150, 120, 20, '#fff', 'var(--main)', 5), big(380, 145, solved ? answer : '?', Math.min(46, 1500 / width(answer, 12)))]; });`;
    return `<script data-for="${id}">\n${bad[id] ? spoil[bad[id]](code) : code}\n</script>`;
  });
  return `<script data-for="shared">\n${SHARED}\n</script>\n${out.filter(Boolean).join('\n')}`;
}
