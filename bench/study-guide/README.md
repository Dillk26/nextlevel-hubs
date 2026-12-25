# Does Claude's thinking level change a study guide?

The study guide builder uses Claude Opus 5.6 at the thinking level `medium`. This test has the same builder make the same guide at two levels, so that the pages, prices and times can be compared. It runs on GitHub, on the test branch only, and never touches `main` or the live pages.

**The request is made up.** `packet.mjs` holds a chemistry final for a student called Sam: 5 units, 32 questions, a lab graph with 5 questions, a graded quiz with 5 more, and 30 vocabulary words. `make.mjs` turned it into a printed PDF and three pictures that look like tilted phone photos (`packet/`). Every question has one right answer. The answers stay in `packet.mjs`; the AI never sees them. `node packet.mjs` prints them.

**The spending limit holds.** Every Claude request goes through `meter.mjs`. It works out what the longest possible answer would cost and lowers that length, or refuses the request, before the limit could be passed. An answer that gets lost on the way counts at its highest possible price.

## Starting a run

A run costs real money. It starts when `run-request.json` is pushed to the test branch:

```json
{ "levels": ["high", "medium"], "budgetUsd": 5 }
```

The results (each page, its log, and cost, time and thinking tokens) land in `results/run-<number>/`.

## How the guides are compared

Decided before the first run:

1. Right answers to the 42 questions in the packet.
2. Right answers to the practice questions the AI made up itself.
3. What's covered: all 5 units, all 30 words, the lab graph, the 3 quiz mistakes, and the notes about limiting reactant, percent yield, units and significant figures.
4. Whether everything on the page works in a browser, on a phone too.
5. Price and time.

One guide per level is a small sample. A clear difference in 1 to 4 means something; a small one can be chance.

## Results

### Run 1: medium stays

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
