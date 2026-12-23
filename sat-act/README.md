# SAT/ACT Homework (Lane 2)

Interactive SAT/ACT homework pages. The AI writes only the questions; every page uses the same fixed, tested template. This lane is separate from the v1.0 study hubs and the v1.2 tester: it has its own form, Sheet, Apps Script and GitHub workflow, and writes only to `hw/`.

## How it works

1. **A tutor fills out the form:** student, one or more test sections, one or more homework types, topics, difficulty, number of questions, and uploads for walkthroughs.
2. **The Apps Script starts a GitHub build** in about 3 seconds.
3. **GitHub builds the page:**
   - **Photos are straightened first,** also inside a PDF. When a page is photographed at a slight angle, both AIs misread its graphs ([the test](../bench/photos/README.md)).
   - **Gemini 4 Neon writes the questions:** step-by-step explanations, why each wrong choice is wrong, and figures. Each homework type the tutor ticks adds questions, in this order:
     - *Walkthrough:* every question on the uploaded pages, first. For a long PDF such as a full practice test, the tutor can use **Instructions for the AI** to pick part of it, for example "Use only questions 1–10 of Math Module 1" or "Use only Passage I of the Science test".
     - *Bank:* approved questions from the bank, with no AI.
     - *New questions:* written from the chosen topics.
   - **Questions on the same passage all show its graphs and tables.** Gemini draws each one for the questions that need it, and the builder adds it to the others.
   - **How the number of questions is used:** it's the total of bank and new questions, split evenly across the chosen sections (10 over two sections is 5 each). With both bank and new ticked, about half come from the bank and Gemini writes the rest, plus any the bank is short. A walkthrough is always added in full on top. With a walkthrough and no topics picked, the practice questions follow the homework's own topics.
   - **Missing or broken questions are caught.** The writer first lists every question it sees. Any it skipped are requested again, and broken items go back for one fix.
   - **Claude Haiku 5.5 checks every answer** without seeing the key. Disagreements are flagged. For uploaded questions it reads the page itself, and it also compares each redrawn graph and table with the page.
   - **The page is published** at `hw/<first-name>-<random code>/`.
4. **You get a review email** with a preview, the cost, and any flagged answers. **Approve & Send** emails the student the link, with the tutor CC'd.
5. **The student works through the page.** They answer each question, then press **Check Answer** to see the steps; the first answer is the one that counts. At the end, **Review & Submit** sends the results to the **Submissions** tab and emails them to the tutor, with the student CC'd. The email shows the score, missed questions, time per question, the "guessed" and "confused" flags, and any note from the student.
6. **New questions from approved homework are saved** in the **Question Bank** tab, but only if the checker agreed with them. Later homework can reuse them at no AI cost.

Typical cost is about 20–50¢ for a 10-question homework, and bank sets cost $0. On a personal Gmail account, Apps Script can email 100 recipients a day, shared with your other scripts, which is roughly 20 homeworks a day.

## Files

| Path | What it is |
|---|---|
| `template/homework.html` | The student page, in Gemini's design. The build fills only its `homework-data` block. |
| `brand/` | Logo files and brand settings (`next-level.json`). Swap these to white-label the pages. |
| `build-page.mjs` | Puts one set of questions into the template. It refuses questions that can't be shown or graded. |
| `worker.mjs` | The GitHub Actions builder: writer → completeness and validity checks → answer check → page → report back. |
| `lib/` | Model calls, prompts and schema, the SAT/ACT topic lists, and `figures.mjs`, which gives questions on one passage the same graphs and tables. |
| `tools/prep_images.py` | Rotates, levels, converts (HEIC→JPEG) and resizes phone photos. In a PDF, levels the pages that are photos. |
| `tools/straighten.py` | Levels a page that was photographed at an angle, so its graphs are read correctly. |
| `../apps-script/sat-act/Code.js` | The Apps Script for the new Google Sheet. |
| `../.github/workflows/build-sat-act-hw.yml` | The workflow, started only by the Apps Script. |

## Setup (once)

1. **GitHub secrets:** `GEMINI_API_KEY` (already there) and `ANTHROPIC_API_KEY`.
2. **Optional GitHub variables:** under Settings → Secrets and variables → Actions → Variables, set `SATACT_WRITER_MODEL` to switch the writer, for example `gemini-4-carbon` or `claude-opus-5-5`. The default is `gemini-4-neon`.
3. **Sheet and script:** create a new Google Sheet, then go to Extensions → Apps Script and paste `apps-script/sat-act/Code.js` into `Code.gs`.
4. **Script Properties:** add `GITHUB_TOKEN`, `GITHUB_OWNER` (`dillk26`), `GITHUB_REPO` (`nextlevel-hubs`) and `REVIEW_EMAIL`. `SITE_BASE` is optional and only needed for a custom domain.
5. **Form:** run `setupSatActForm`. Open the form's edit link from the log and add a **File upload** question titled `Homework pages (photos or PDF)`. A form made before sections and types became multi-select needs one change: in the form editor, switch **Test Section** and **Homework Type** to **Checkboxes**.
6. **Web app:** go to Deploy → New deployment → Web app, with Execute as **Me** and Who has access **Anyone**. Put the `/exec` URL in Script Properties as `WEB_APP_URL`. After any later code change, use Deploy → Manage deployments → Edit → New version.
7. **Approved Tutors:** list tutor emails on that tab. Only these emails can start builds.
8. **Check:** run `checkSetup` from the menu (SAT/ACT Homework → Check setup).

## Sample homework set (optional)

`../apps-script/sat-act/Samples.js` builds 12 sample pages through the normal pipeline from PDFs in your Drive. They include walkthroughs of College Board and ACT practice questions, new AI questions, and mixes of both. In Apps Script, add it as a second script file named `Samples`. Run `previewSampleHomework` to check that the PDFs are found, then run `buildSampleHomework`. The requests go on a **Samples** tab, separate from real ones. Each sample sends a review email, and its link appears in the tab's **Page URL** column. The set costs about $4 in AI usage.

## Testing without the Sheet

```bash
node sat-act/worker.mjs --local job.json --fake writer-output.json --out /tmp/hw-test
```

This builds a page from a saved writer output with no API calls; add `--fake-bank bank.json` to stand in for the question bank. The job file takes `modes` (any of `walkthrough`, `bank`, `generate`) and `sections` (`[{ "name": "SAT Math", "domains": [] }]`). `node sat-act/build-page.mjs --help` shows how to build a single page by hand.
