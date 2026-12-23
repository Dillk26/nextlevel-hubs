# Photo reading test

Tests how well the SAT/ACT homework builder reads graphs from tilted and curled photos, with real AI calls. The pages are made up: `make.py` draws them and "photographs" them from an angle, so there are no official questions and no names in here.

## Running it

Change `run-request.json` on the branch `claude/friendly-lamport-qg7vpg` and push. **Every such push spends money**, up to `budgetUsd`. GitHub then runs `.github/workflows/bench-photos.yml` and saves everything in `results/run-<n>/`. The top of `run.mjs` explains the fields.

**Spending guard:** nothing starts that could go over the budget. A builder run counts as $1 until its real cost is known, and it's stopped after 5 minutes.

## Results, December 23, 2026

A page photographed 2 to 5 degrees from the side looks fine to a person, but both AIs then read its graphs straight across the picture and get wrong values. Reminding them in the prompt doesn't fix that. Straightening the photo first does.

**The answer checker alone** (run 1, 109 calls, $0.26)

| What the checker gets | Right answers |
|---|---|
| The live way: the photo as taken, plus the graph as the writer misread it | 0 of 36 |
| The photo as taken, without the writer's graph | 19 of 63 |
| The straightened photo, without the writer's graph (the new way) | 63 of 63 |

| Comparing each redrawn graph with the page | Wrong graphs caught | False alarms |
|---|---|---|
| Photo as taken | 2 of 14 | 5 of 14 |
| Straightened photo (the new way) | 30 of 30 | 0 of 33 |

**The whole builder** (run 2, $1.15 for the four finished pages)

| Photo | Version | Right answers | Redrawn graphs | Cost | Time |
|---|---|---|---|---|---|
| Spring, tilted 4° | live | 0 of 3, and the checker agreed with all three | wrong | $0.36 | 150 s |
| Spring, tilted 4° | new | 3 of 3 | right | $0.27 | 112 s |
| Tank, tilted 5° | new | 3 of 3 | right | $0.25 | 104 s |
| Cooling, on a curled page | new | 3 of 3 | right | $0.27 | 112 s |

Run 2 was stopped by hand. Its fifth build (live, tank) got stuck for 27 minutes, so its cost isn't known. The same page normally costs about 25 to 36 cents, but a request has no firm maximum: Gemini's thinking doesn't count toward the output limit, and the most expensive one so far cost $1.15. The 5-minute limit was added after that, and the test version of the builder now gives up on a request after 10 quiet minutes.

**Not tested with real AI:** photos inside a PDF. They go through the same straightening step, and that step is covered by the free checks in `cloud/test`.
