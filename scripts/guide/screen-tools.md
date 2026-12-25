## What is already there

Before your script runs, the page has `GUIDE` (the content), `hub` (the tools) and `pen` (for drawing). The fonts are loaded. `:root` has `--text` and `--display` (the fonts), `--ink` (dark, for text) and `--page` (very light, behind everything).

### GUIDE

This is what is in it. Long lists are cut short here:

```json
{{guide}}
```

### hub

| | |
|---|---|
| `hub.start(run)` | runs your code once everything is there. Put all of your code that shows something in it |
| `hub.html(text)` | makes HTML from any text in GUIDE. Use it every time, or `<b>`, `<sub>` and math don't work |
| `hub.paint(unit)` | for a style attribute: gives an element the unit's colors. Inside it are `--main` (strong, white text on it can be read), `--bright` (lively), `--soft` (very light) and `--deep` (dark, for text on soft): `<section style="${hub.paint(stop.unit)}">` |
| `hub.stage(stop.id, box, won)` | puts a stop's drawing and its controls into the element `box`. won() runs when the challenge is done. The drawing is 600 × 400 and gets as wide as its box |
| `hub.question(q, options)` | returns an element (not text) with a whole question: picture, text, answers, hint, feedback and steps. Options: `mode: 'learn'` (normal) checks the answer, and then `done(result, answers)` runs. `mode: 'exam'` checks nothing; `changed(answers)` runs after every change. `mode: 'review'` shows it finished. `answers`: what was answered before |
| `hub.check(q, answers)` | `{ right, almost, points }`; points from 0 to 1, for the exam's score |
| `hub.figure(q)` | only a question's picture, as HTML text; empty if it has none |
| `hub.progress(unit)` | how much of a unit is done, in percent; without a number, of everything |
| `hub.saved`, `hub.save()` | what is kept in this browser. `hub.saved.done[id]` is 'seen' or 'won' for a stop, and 'right', 'almost' or 'wrong' for a question. Put your own things in it as well (known cards, best scores, where {{student}} stopped), then call `hub.save()` |
| `hub.reset()` | asks first, then erases the progress and starts over |
| `hub.celebrate(element)` | confetti |
| `hub.shuffle(list)`, `hub.node(html)` | a mixed copy of a list; an element made from HTML text |
| `hub.words` | the words that questions use, such as `check: 'Check'`, `hint: '💡 Hint'`, `right: ['🎉 Yes!', …]`, `wrong: '🔧 Not yet. Here is how it goes:'`. Change them so that they fit the theme |

### Drawing

`pen.svg(width, height, ...shapes)` makes a drawing from shapes, such as `pen.svg(400, 300, pen.C(200, 150, 90, 'var(--bright)'), pen.big(200, 160, 'Go!', 40, '#fff'))`. The shapes: `T(x, y, text, size, color, anchor)`, `big(…)` (the same in the headline font), `pill(x, y, text, back, color, size)` (a label in a round box), `R(x, y, w, h, corner, fill, stroke, wide)`, `C(x, y, r, fill, stroke, wide)`, `ball(x, y, r, color, text)`, `P(d, fill, stroke, wide)`, `L(x1, y1, x2, y2, color, wide)`, `arrow(x1, y1, x2, y2, color, wide, bend)`, `E(x, y, emoji, size)`, `G(x, y, scale, ...shapes)`. You can also write SVG yourself.

### Class names that need a look from you

Only the basics are there (drawings are as wide as their box, tiles stand side by side). Colors, borders, corners, sizes and places are yours:

- a stage: `.drawing` and `.controls`, with `.control.slider` (`.name`, `output`, `input[type=range]`; its `--at` is how far it stands, such as 40%), `.control.pick` (`.name` and buttons), `.control.toggle` and `.control.press` (buttons). What is on has `aria-pressed="true"`
- a question: `.question` has `.figure` (if there is a picture; then it also has the class `with-figure`) and `.work`. In `.work`, in this order: `.reading` (a `<details>`), `.ask`, `.table`, `.missed`, `.parts` (and `.many`), `.note`, `.actions`, `ol.steps`
- `.part` has a `.label`, then `.tiles` (`.short` or `.long`, by the length of the answers) with a `.tile` for each answer, or an `input.answer` or `textarea.answer`. A `.tile` has a `.mark` (its letter or emoji) and a `<span>`, and becomes `.picked`, `.right` or `.wrong`. A `.solution` appears under a part that was wrong. `.compare` has two buttons, `.had` and `.not`
- `.note` is `.good`, `.warn`, `.bad` or `.tip`. `.actions` has the buttons `.check` and `.hint`. Each `li` in `.steps` has its number in `--i`, from 0
- a finished question has `.done`, and `.right`, `.almost` or `.wrong`
