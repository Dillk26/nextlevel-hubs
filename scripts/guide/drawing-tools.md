## How to write a drawing

`draw` returns a list of shapes, and everything that is drawn is SVG text made by short functions. They are ready to use, like all of JavaScript.

### A scene, for a stop

```js
hub.scene('3.2', {
  start: { push: 1, lid: true, open: '' }, // what can change, and how it is at first
  controls: [ // buttons and sliders below the drawing, in this order; one to three
    { set: 'push', name: 'Pressure', from: 1, to: 6, step: 0.5, show: (push) => `${push} atm` }, // a slider
    { set: 'gas', name: 'Gas', pick: [['he', 'Helium'], ['ne', 'Neon']] }, // buttons, one of them is on
    { set: 'lid', name: 'Lid' }, // a switch, true or false
    { press: 'Let go', does: (s) => { s.push = 1; } }, // a button that does something once
  ],
  draw: (s) => [ /* shapes */ ], // the whole drawing, each time something changed. 600 wide, 400 high
  tap: (s, name) => { s.open = name; }, // when a part made with tap(name, …) was tapped. That works better than small buttons
  won: (s) => s.push === 3, // is the stop's challenge done? Not true at the start, and easy to reach with the controls
  move: (box, s, t) => box.querySelector('.wave').setAttribute('transform', `translate(${Math.sin(t * 2) * 9} 0)`), // for what moves by itself; t: seconds
});
```

Leave out what a scene doesn't need. `draw` works out everything from `s`; it never changes `s`.

### A picture, for a question

```js
hub.picture('q12', [480, 260], (solved) => [ /* shapes */ ]);
hub.picture(['q13', 'q14'], [480, 220], (solved, question) => ramp(question.id === 'q13' ? 20 : 35, solved)); // one drawing for several questions
```

480 wide, 180 to 340 high. It stands on a card in the unit's soft color, so it needs no background. While `solved` is false it must not give the answer away: a "?" stands in its place. Then it shows the answer.

### The shapes

| | |
|---|---|
| `T(x, y, text, size, color, anchor)` | text; y is its lower edge, anchor is 'middle' (normal), 'start' or 'end'. `<sub>` and `<sup>` work: `T(90, 40, 'H<sub>2</sub>O')` |
| `big(x, y, text, size, color, anchor)` | the same in the headline font |
| `lines(x, y, [rows], size, color, anchor)` | text in several rows |
| `pill(x, y, text, back, color, size)` | a label in a round box that always fits it; x, y is its middle |
| `R(x, y, w, h, corner, fill, stroke, wide)` | a rectangle with round corners |
| `C(x, y, r, fill, stroke, wide)` | a circle |
| `ball(x, y, r, color, text)` | a circle that looks round, with an optional letter on it |
| `P(d, fill, stroke, wide)` | any path |
| `L(x1, y1, x2, y2, color, wide)` | a line |
| `arrow(x1, y1, x2, y2, color, wide, bend)` | an arrow; bend 0.3 makes it a curve |
| `E(x, y, emoji, size)` | an emoji, placed by its middle |
| `G(x, y, scale, ...shapes)` | moves and scales shapes that were drawn around 0, 0: draw a thing once in a function, use it often |
| `tap(name, ...shapes)` | makes shapes tappable |
| `graph({ x: [from, to, step], y: [from, to, step], xName, yName, curves: [{ f or points, color }], bars: [[x, y, color]], dots: [{ x, y, text, color }], at: [left, top, width, height], more: (X, Y) => shapes })` | a graph with its axes and numbers. `X(5)` and `Y(20)` say where 5 and 20 are in the drawing. `ink` is the color of its numbers, for a dark background |
| `some(n, seed)` | n times three random numbers from 0 to 1, always the same: for stars, bubbles, leaves |
| `mix('#…', '#…', 0.4)` | a color between two others |
| `show(12.3456, 3)` | a number as text: 12.3 |
| `width(text, size)` | how wide a text will be |

After `wide`, the shapes take more attributes as text: `R(0, 0, 90, 20, 4, '#fff', '', 0, 'class="wave" opacity=".5"')`. Any other SVG can be written as text, too. `fill="url(#shine)"` over a shape makes it look round. HTML tags don't work in a drawing.

Colors: `'var(--main)'`, `'var(--bright)'`, `'var(--soft)'` and `'var(--deep)'` are the unit's own, `INK` is the dark text color, and any other color can be used next to them.

### An example, from an app about the sea

```js
{{example}}
```
