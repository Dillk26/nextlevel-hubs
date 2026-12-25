# Study guide tests

The study guide builder uses Claude Opus 5.6 at the thinking level `medium`. These tests have the same builder make a study guide, with real AI calls. They run on GitHub, on the test branch only, and never touch `main` or the live pages.

**The request is made up.** `packet.mjs` holds a chemistry final for a student called Sam: 8 units, 64 questions, a lab graph with 5 more, two graded quizzes with 10 more, three pages of class notes, and 60 vocabulary words. `make.mjs` turned it into 20 pages (`packet/`): a printed PDF of 12 pages, and 8 pictures that look like tilted phone photos. Every question has one right answer. The answers stay in `packet.mjs`; the AI never sees them. `node packet.mjs` prints them.

**The spending limit holds.** Every Claude request goes through `meter.mjs`. It works out what the longest possible answer would cost and lowers that length, or refuses the request, before the limit could be passed. An answer that gets lost on the way counts at its highest possible price.

## Starting a run

A run costs real money. It starts when `run-request.json` is pushed to the test branch:

```json
{ "levels": ["medium"], "budgetUsd": 5 }
```

One guide is made for each thinking level in the list. The results land in `results/run-<number>/`: each guide, its log, and cost, time and thinking tokens. `first.html` is the guide before Claude saw pictures of it and improved it (`scripts/guide/guide.mjs`).

## How a guide is judged

Decided before the run:

1. The look, screen by screen, on a laptop and a phone, next to the style examples in `scripts/guide/examples/`: one big drawing first, something to do with it, few words, a color for each unit, and nothing tiny, pale, crowded or cut off.
2. Right answers: to the 79 questions in the packet, and to the questions the AI made up itself.
3. What's covered: all 8 units, all 60 words, the lab graph, the 5 quiz mistakes, the class notes and the tutor's notes.
4. Whether everything works in a browser, on a phone too.
5. Price and time, and whether the second look (`first.html` compared with `guide.html`) is worth what it costs.

One guide is a small sample. A clear difference means something; a small one can be chance.

## Results

### Run 1: high or medium thinking? Medium stays

This run used an earlier, shorter packet (6 pages, 5 units, 42 questions, 30 words) and earlier design instructions.

| | high | medium |
|---|---|---|
| 1. Right answers to the packet's questions | 42 of 42 | 42 of 42 |
| 2. Right answers to its own new questions | 132 of 132 | 107 of 107 |
| 3. Units, words, lab graph, quiz mistakes and notes covered | all | all |
| 4. Works in a browser and on a phone | yes | yes, but the text in the answer boxes and buttons is too small (13 pixels) |
| 5. Price | $2.16 | $1.52 |
| 5. Time | 13 minutes | 9 minutes |
| Short lessons | 28 | 20 |
| Interactive parts (sliders, builders) | 6 | 3 |

High wrote about a quarter more, for 41% more money. It wasn't more correct: neither page had a wrong answer, explanation or drawing.

How this was checked: every calculation was done again separately, and the other questions, lessons, explanations and hints were read one by one. The answers were then typed into each page's own answer checker in 1,945 ways: with and without spaces, units written out, powers of ten, wrong units, wrong numbers. Both pages accept nearly every way of writing a right answer. The exceptions are small, such as commas in an electron configuration (high) or "grams per cubic centimeter" (medium). Each practice final was taken in a browser: all right gives 100%, all wrong gives 0%, and progress is still there after a reload.

The small text on the medium page comes from one line of styling that browsers ignore (`font:17px/1.3 inherit`). iPhones normally zoom in when a student taps a box with text under 16 pixels. With one guide per level, it can't be said whether the thinking level had anything to do with it.
