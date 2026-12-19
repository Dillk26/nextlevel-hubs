# SAT/ACT model test

Compares two AI models as **question writers** for the SAT/ACT homework lane, with a third model as a **blind answer checker**:

| Role | Model |
|---|---|
| Writer | Gemini 4 Neon (thinking HIGH) |
| Writer | Claude Opus 5.5 (effort high) |
| Checker | Claude Haiku 5.5 (solves every question without seeing the key) |

## What it runs

Inputs are two College Board question-bank exports (student copies, 10 questions each), downloaded from Google Drive at run time. They are never committed.

| Task | What the writer does |
|---|---|
| `walk-math`, `walk-rw` | Turns every question in the packet into homework data: question text, choices, answer, steps, why each wrong choice is wrong, figure |
| `gen-math`, `gen-rw` | Writes 10 new, original questions in the same skills and difficulty mix |

Every writer output is then solved blind by the checker. Both writers get the same prompts and JSON schema (`prompts.mjs`).

## Cost guard

`config.json` sets a hard cap (`budgetUsd`). Before each call, the worst case (estimated input plus maximum output tokens) is reserved; a call that could push spending past the cap is skipped. Actual cost per call is logged in `results/<run>/summary.json`.

## Running it

- **On GitHub:** change `run-request.json` on the `claude/friendly-lamport-qg7vpg` branch and push. The `SAT/ACT model test (bench)` workflow runs, then commits `results/<run>/` back to the branch. It needs the `ANTHROPIC_API_KEY` and `GEMINI_API_KEY` repository secrets, and the two Drive files shared as "Anyone with the link".
- **Locally:** `npm ci`, `node fetch-pdfs.mjs`, then `node run.mjs` with both keys set. `node run.mjs --dry` builds every request without calling any API.

Scoring against the official answer keys is done separately; the keys are not stored in this repository.
