# Drawing check tests

The builder has a second look at what the drawings in a study guide say, because the check in the browser only finds what is broken, not what is wrong (`scripts/guide/facts.mjs`):

1. **The browser reads every drawing, for free.** It opens each lesson, presses each button, moves each slider step by step, and writes down the words and numbers that are there then. In a periodic table and the like, it also says which boxes have which color, and what the legend says about it. A guide becomes about 7,000 to 12,000 tokens of text that way.
2. **Gemini reads this as a teacher** and lists what is certainly wrong.
3. **It corrects that in the code,** and sees only the lines that belong to those drawings, about a hundredth of the page for each. It checks each point again first, and may say that the page is right after all.
4. **The browser tries the page again, for free.** The correction is only used if everything still works and no drawing is gone. What still says the same is told to the person who approves the page, in the review email.

It reads the lessons and the windows that a button in the header opens. It doesn't see the pictures themselves, so it can't tell that an arrow points the wrong way, and it doesn't read the drawings beside the questions.

This test has it check finished guides whose wrong facts are known, with real AI calls. It runs on GitHub, on the test branch only.

| Guide | Wrong in its drawings |
|---|---|
| Run 4 | Cubes of the same size raise the water to different heights (35.0, 36.5 and 38.0 mL). At pH 6 it says "Like: Soap", at 3 and 4 "Coffee". The periodic table has aluminum, gallium, tin and lead in the color of the transition metals. |
| Run 3 | 9 slices of bread and 4 of cheese are an "Exact tie!", though one slice is left over. |

**A run costs real money.** It starts when `run-request.json` is pushed to the test branch. `budgetUsd` is the limit for all guides in it together: before each request, the builder works out what the longest answer would cost, and doesn't ask if that doesn't fit. The guides are checked in the order of the list, so the last one is left out if the money is gone by then. The questions, the answers and the corrected pages land in `results/run-<number>/`.

The same for free, with a stand-in for Gemini: `node bench/study-guide/stand-in/facts.mjs`

## Results

### Run 1: all three mistakes in run 4's guide

| | |
|---|---|
| Found | all 3 known mistakes, in 19 drawings with 128 lines of text |
| False alarms | none |
| Corrected | all 3, in 4 places of the code. Every other drawing says the same as before |
| Price | $0.41: 22 cents for the check, 19 cents for the correction |
| Time | 4 minutes |

- **The other two parts didn't run.** Gemini thinks for about 100 tokens on each line before it answers, which costs more than the text itself. After 41 cents, the longest answer to one more question didn't fit into the $0.50, so nothing more was asked. Still open: the guide from run 3, and whether a second check of the same guide finds the same.
- **"Coffee" is still at pH 3 and 4,** though real coffee is close to 5. The check only reports what is certainly wrong.
- Three mistakes in one guide are a small sample, and they were known when the check was written.

Changed since then: the answer to the check may be longer, because a guide with as many lines as run 3's (195) would have come close to the limit. And the review email doesn't only name the drawings, but also says what was wrong and why, so that the tutor can judge the correction.
