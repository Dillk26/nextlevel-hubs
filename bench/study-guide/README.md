# Study guide tests

These tests have the study guide builder (`scripts/build_hub.js`) make a study guide, with real AI calls: by Gemini 4 Neon, which writes the whole page itself, or by Claude Opus 5.6, which makes it in steps. They run on GitHub, on the test branch only, and never touch `main` or the live pages.

**The request is made up.** `packet.mjs` holds a chemistry final for a student called Sam: 8 units, 64 questions, a lab graph with 5 more, two graded quizzes with 10 more, three pages of class notes, and 60 vocabulary words. `make.mjs` turned it into 20 pages (`packet/`): a printed PDF of 12 pages, and 8 pictures that look like tilted phone photos. Every question has one right answer. The answers stay in `packet.mjs`; the AI never sees them. `node packet.mjs` prints them.

**The spending limit holds.** Before each request to Gemini, the builder works out what the longest answer would cost, and gives the answer a shorter limit if that doesn't fit into the budget, or stops. Every Claude request goes through `meter.mjs`, which works out what the longest possible answer would cost. A request that doesn't fit into what's left waits until the others are done. If it still doesn't fit, its answer gets a shorter limit, or the request is refused. An answer that gets lost on the way counts at its highest possible price.

## Starting a run

A run costs real money. It starts when `run-request.json` is pushed to the test branch:

```json
{ "ai": "gemini", "budgetUsd": 3 }
```

This makes one guide by Gemini. For Claude it's `{ "ai": "claude", "levels": ["medium"], "budgetUsd": 12 }`: one guide for each thinking level in the list, and each gets an equal share of the budget. The results land in `results/run-<number>/`: each guide, its log, cost and time, and Gemini's answers as they came.

If a guide by Claude stops halfway, its finished steps are kept in `results/steps/`. The next run goes on from there instead of paying for them again, as long as nothing in `scripts/guide/` was changed.

## Trying the builder for free

In `stand-in/`, a program answers in the AI's place, so these tests cost nothing. Run them after every change to the study guide builder:

| `node bench/study-guide/stand-in/…` | What it tries |
|---|---|
| `gemini.mjs` | Gemini: pages in several answers, broken code, dead buttons, a busy Gemini, lost answers, the spending limit |
| `facts.mjs` | The check of what the drawings say: whether the browser reads every position, and whether wrong facts are corrected without breaking the page |
| `answers.mjs` | How a finished page judges what a student types: 273 ways to write an answer, and what it says about typical mistakes |
| `page.mjs` | The ready-made part of every page in a browser: questions, controls, exam, saved progress |
| `look.mjs` | Whether the builder notices broken and badly made screens, drawings and questions: 29 planted mistakes, and three things that only look like one |
| `failures.mjs` | Answers that can't be read or get lost, a busy Claude, an empty account, going on where a build stopped |
| `limit.mjs` | Whether the spending limit holds |
| `build.mjs` | A complete guide for the 20 pages, to look at |

`npm ci --prefix sat-act` and `pip install pillow pillow-heif numpy opencv-python-headless pypdfium2` are needed once, and a Chrome or Chromium browser.

## How a guide is judged

Decided before the run:

1. The look, screen by screen, on a laptop and a phone, next to the style examples in `scripts/guide/examples/`: one big drawing first, something to do with it, few words, a color for each unit, and nothing tiny, pale, crowded or cut off.
2. Right answers: to the 79 questions in the packet, and to the questions the AI made up itself.
3. What's covered: all 8 units, all 60 words, the lab graph, the 5 quiz mistakes, the class notes and the tutor's notes.
4. Whether everything works in a browser, on a phone too.
5. Price and time.

One guide is a small sample. A clear difference means something; a small one can be chance.

## Results

### Run 4: bigger drawings, typed answers, a second try and a pile of misses

The same 20 pages, with four changes to Gemini's instructions. It's one guide against one guide, so read it as a direction.

| | Run 3 | Run 4 |
|---|---|---|
| Price | $1.96 | $2.56, 49 cents of it for a correction that wasn't needed |
| Time | 11 minutes | 14 minutes |
| A lesson's drawing on a laptop | usually 607 × 300 pixels | 713 × 476 pixels in every lesson |
| Words beside it | 92 on average | 65 |
| Questions with a typed answer | 4 of 187 | 79 of 163 |
| After a mistake | the steps | a line about this mistake and a second try, then the steps |
| Missed questions | listed after the exam only | in a pile that empties as they're answered right |
| Right answers | all | all |
| Wrong facts in drawings | 1 | 3 |
| Topics without a lesson | 1 | 8 |

What was wrong with it:

- **Three facts in the drawings.** Cubes of the same size raise the water to different heights, depending on the metal. Soap stands at pH 6, coffee at 3 and 4. The periodic table calls aluminum, gallium, tin and lead transition metals. The builder's check in the browser finds broken drawings, not wrong ones. That's why there is now [a check of the facts](../drawings/README.md) too, which found and corrected all three.
- **Eight topics are only in the questions:** significant figures, unit conversions, isotopes, electron configurations, types of reactions, the combined gas law, calculating with q = mcΔT, and what makes a reaction faster.
- **The correction came from the builder's own check.** It let half a percent pass, so it took the typical mistake 28.4 for the right answer 28.5 and blamed the page. For the same reason it judged students wrong: 4.3 L where the answer is 4.27 L was simply a miss.
- A quiz counts a missing unit as wrong and doesn't say why. On a laptop, two of the eight units are cut off in the lessons' row.

Since then, a listed mistake is always a mistake, however close it comes. A number that's right but rounded too far gets "Right, but rounded too far" and can be corrected. And a harmless entry in the list of mistakes no longer starts a paid correction: with Gemini's answers from this run played back, the builder has nothing left to say about the questions. The instructions now ask for a lesson or a button for every topic, and for a second look at what a drawing says in each position. How much that helps has to be seen in the next real guide.

How this was checked: all 163 answers, the lines about mistakes, the 60 cards and the lessons were read and calculated again, every button and slider of all 18 drawings was tried, and the page was used like a student would, on a laptop and a phone.

### Run 3: Gemini writes the whole guide, for $1.96

This run used the 20 pages and Gemini 4 Neon, with instructions of its own ([`gemini.md`](../../scripts/guide/gemini.md)) and pictures of pages with the right style. The page is 242,913 characters long. Gemini wrote it in two answers: the first reached the most it can write at once, and the second went on in the middle of a line without a break.

| | |
|---|---|
| 1. Look | Colorful and playful, few words, a drawing to play with in each of the 19 lessons, a color for each unit. Weak: some text is only 9 to 12 pixels tall, one label is too wide for its box, and the menu is out of reach once you scroll down, although its code was meant to keep it there |
| 2. Right answers to the packet's questions | 79 of 79, with right steps |
| 2. Right answers to its own new questions | 108 of 108: 8 quizzes, 2 games, a final exam with 40 multiple choice questions and 4 problems |
| 3. Covered | All 8 units, 60 words, the lab graph, the 5 quiz mistakes, the class notes and the tutor's notes |
| 4. Works in a browser and on a phone | Yes. Every button and slider of every drawing was tried, and what they show is right, except one: 9 slices of bread and 4 of cheese are called a tie |
| 5. Price and time | $1.96, 11 minutes |

What was wrong with it is about practicing, not about chemistry:

- **It gave answers away.** The gray example in the answer box of all four exam problems was the right answer ("e.g. 4.50 L"). In most questions with a graph, the point that they ask for was already marked. The notes about old quiz mistakes stood above the question, some with the answer in them.
- **The right answer was B in half of the questions, and D in 3 of 159.**
- **Two right ways to type an answer were refused:** 3.000 mol instead of 3.00 mol, and mol/L instead of M.

The instructions now cover all of this, and the builder replaces any example in an answer box by itself. It also tries the finished page in a browser now, on a laptop and a phone, and Gemini corrects what doesn't work. How much the new instructions help has to be seen in the next real guide.

How this was checked: every question, hint, step, word and lesson was read one by one, and every calculation done again. The packet's answers were compared with `packet.mjs`. A quiz, both games, the flashcards and the exam were played in a browser.

### Run 2: 20 pages don't fit into one answer

This run used the 20 pages and the new design instructions, at medium. It didn't produce a page. Claude's first answer reached the most it can write at once, 128,000 tokens (54,182 of them were thinking), after 17 minutes, and the page wasn't finished. When the builder asked for the rest, the Claude account ran out of credit. The first answer cost $2.85, the second at most about $0.90.

Since then, a guide by Claude is made in steps ([`scripts/guide/guide.mjs`](../../scripts/guide/guide.mjs)):

1. **The plan.** Claude reads the uploads and writes down the units, the lessons, the file's questions with their answers, and the words. This is the only step that sees the uploads.
2. **At the same time: the screens, the drawings and new questions.** Several requests share the drawings, a few units each. The checking of answers, the progress and the controls of the drawings are ready-made (`page.js`), so Claude doesn't write them again for each guide.
3. **A second look.** The builder opens everything in a browser, on a laptop and a phone. Claude gets the pictures and a list of what doesn't work or is hard to read, and corrects it.

So the length of one answer is no longer the limit, and a build that stops doesn't have to start over. This was only tried with stand-in answers, never with real AI: going by what Claude wrote in runs 1 and 2, a guide for 20 pages would cost about $7 to $8, perhaps up to $9.50. That's why Gemini writes the study guides (run 3).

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
