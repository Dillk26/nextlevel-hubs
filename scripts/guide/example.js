const NIGHT = [R(0, 0, 600, 400, 0, '#1b1464'), some(60, 3).map(([a, b, c]) => C(a * 600, b * 400, 1 + c * 1.8, '#fff', '', 0, `opacity="${0.3 + c * 0.6}"`))];

hub.scene('2.3', { // Spring tides and neap tides. Challenge: "Find the day with the weakest tide"
  start: { day: 4 },
  controls: [
    { set: 'day', name: '🌙 Move the Moon', from: 0, to: 29, step: 1, show: (day) => `day ${day}` },
    { press: 'One week later', does: (s) => { s.day = (s.day + 7) % 30; } },
  ],
  draw: ({ day }) => {
    const angle = (day / 29.5) * 2 * Math.PI, [mx, my] = [350 - Math.cos(angle) * 150, 196 + Math.sin(angle) * 142]; // the Moon
    const [px, py] = [Math.cos(2 * angle) + 0.46, Math.sin(2 * angle)], pull = Math.hypot(px, py); // Moon and Sun together: 0.54 to 1.46
    const bulge = 78 + 18 * pull, turn = -(Math.atan2(py, px) / 2) * (180 / Math.PI), height = 1.4 * pull;
    const [name, color] = pull > 1.35 ? ['Spring tide', '#e11d48'] : pull < 0.65 ? ['Neap tide', '#0f766e'] : ['In between', '#475569'];
    return [
      NIGHT,
      C(-70, 196, 170, '#fb923c', '', 0, 'opacity=".25"'), ball(-70, 196, 140, '#fbbf24'), big(34, 205, 'Sun', 28, '#7c2d12'), arrow(94, 196, 130, 196, '#fbbf24', 7),
      C(350, 196, 146, 'none', '#ffffff55', 2, 'stroke-dasharray="3 10"'),
      `<g transform="rotate(${turn} 350 196)">${['#38bdf8', 'url(#shine)'].map((fill) => `<ellipse cx="350" cy="196" rx="${bulge}" ry="${152 - bulge}" fill="${fill}"/>`).join('')}</g>`, // the water
      ball(350, 196, 46, '#22c55e'), P('M322 170q16-18 34-8t24 2q2 18-14 20t-18 16q-20-4-26-30Z', '#15803d'), big(350, 214, 'Earth', 22, '#fff'),
      ball(mx, my, 25, '#e2e8f0'), C(mx - 7, my - 5, 5, '#cbd5e1'), C(mx + 8, my + 7, 4, '#cbd5e1'),
      pill(508, 34, name, color, '#fff', 22),
      R(540, 74, 28, 270, 14, '#ffffff2e'), R(540, 344 - 125 * height, 28, 125 * height, 14, '#38bdf8'), T(554, 376, `${height.toFixed(1)} m`, 22, '#fff'), // the gauge
    ];
  },
  won: ({ day }) => day === 7 || day === 22,
});

hub.picture('q9', [480, 230], (solved) => [ // "The water rises by 1.8 m. How far below the deck of the pier is it then?"
  R(302, 34, 14, 162, 4, '#92400e'), R(222, 22, 174, 16, 6, '#b45309'), pill(309, 62, 'pier', '#78350f'),
  P('M52 164H196L172 204H76Z', '#e11d48'), L(122, 164, 122, 62, '#92400e', 7), P('M130 66V148H190Z', '#fff', INK, 3), // the boat
  P('M0 196Q120 184 240 196T480 196V230H0Z', '#38bdf8'),
  arrow(424, 120, 424, 44, INK, 4), arrow(424, 120, 424, 192, INK, 4), pill(424, 120, '3.0 m', INK),
  solved && [arrow(232, 190, 232, 104, 'var(--main)', 7), pill(232, 84, '+ 1.8 m', 'var(--main)'), R(0, 98, 480, 4, 0, 'var(--main)', '', 0, 'opacity=".5"')],
]);
