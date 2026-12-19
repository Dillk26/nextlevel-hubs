/**
 * ============================================================================
 * NEXT LEVEL SAT/ACT HOMEWORK — SAMPLE SET (optional helper next to Code.gs)
 *
 * Builds a set of sample homework pages through the normal pipeline (GitHub build, answer check,
 * review email, live page) from PDFs in your Google Drive, so the team can try every kind of homework:
 * walkthroughs of real SAT and ACT questions, new questions written by AI, and mixes of both.
 * The requests go on a "Samples" tab, separate from real requests. Submissions from sample pages
 * are logged and emailed like real ones, to the REVIEW_EMAIL address.
 *
 * Use it
 *   1. In Apps Script: Files > + > Script, name it "Samples", paste this file, and save.
 *   2. Run previewSampleHomework. The log lists each sample and whether its PDFs were found.
 *   3. Run buildSampleHomework. Every sample starts building; a review email arrives for each one.
 * The whole set costs about $4 in AI usage (about 20–50¢ per sample).
 * ============================================================================
 */

const SAMPLE_TUTOR = 'Alex';
const SAMPLE_STUDENT = 'Sam';

// The PDFs, found by name in your Drive.
const SAMPLE_PDFS = {
  satMath: 'questionbank-export-2026-12-18.pdf',
  satMathKey: 'questionbank-export-2026-12-18 (1).pdf',
  satRW: 'questionbank-export-2026-12-18 (2).pdf',
  satRWKey: 'questionbank-export-2026-12-18 (3).pdf',
  satTest: 'SAT Practice Test #5 – SAT Suite | College Board.pdf',
  satTestKey: 'Scoring Your Paper SAT Practice Test #5.pdf',
  actTest: 'ACT Practice Test 2.pdf',
};

const KEY_UPLOAD = 'Upload 2 is the answer key with explanations: use it to confirm the correct answers, and make items only from upload 1.';
const SAT_TEST_KEY = 'Upload 2 is the scoring guide: use its answer key to confirm the correct answers, and make no items from it.';
const ACT_TEST_KEY = 'If the PDF includes an answer key, use it to confirm the correct answers.';

// One entry per sample page. note: shown at the top of the page (here it tells the team what the sample shows).
// ai: the "Instructions for the AI" a tutor would type, here used to pick part of a long PDF.
const SAMPLE_SET = [
  {
    title: 'SAT Math · College Board question bank',
    sections: ['SAT Math'], types: [MODE_WALK], pdfs: ['satMath', 'satMathKey'], ai: KEY_UPLOAD,
    note: 'Walkthrough: real SAT Math questions from an uploaded PDF, each with a step-by-step explanation.',
  },
  {
    title: 'SAT Reading and Writing · College Board question bank',
    sections: ['SAT Reading and Writing'], types: [MODE_WALK], pdfs: ['satRW', 'satRWKey'], ai: KEY_UPLOAD,
    note: 'Walkthrough: real SAT Reading and Writing questions from an uploaded PDF.',
  },
  {
    title: 'SAT Practice Test 5 · Math Module 1, questions 1–10',
    sections: ['SAT Math'], types: [MODE_WALK], pdfs: ['satTest', 'satTestKey'], ai: 'Use only questions 1–10 of Math Module 1. ' + SAT_TEST_KEY,
    note: 'Walkthrough of part of a full practice test: the whole PDF was uploaded, with instructions to use Math Module 1, questions 1–10.',
  },
  {
    title: 'SAT Practice Test 5 · Reading and Writing Module 1, questions 1–10',
    sections: ['SAT Reading and Writing'], types: [MODE_WALK], pdfs: ['satTest', 'satTestKey'], ai: 'Use only questions 1–10 of Reading and Writing Module 1. ' + SAT_TEST_KEY,
    note: 'Walkthrough of part of a full practice test: Reading and Writing Module 1, questions 1–10.',
  },
  {
    title: 'ACT Practice Test 2 · English, Passage I',
    sections: ['ACT English'], types: [MODE_WALK], pdfs: ['actTest'], ai: 'Use only Passage I of the English test and its questions. ' + ACT_TEST_KEY,
    note: 'Walkthrough of an ACT English passage: the underlined parts are shown in the passage next to each question.',
  },
  {
    title: 'ACT Practice Test 2 · Math, questions 1–10',
    sections: ['ACT Math'], types: [MODE_WALK], pdfs: ['actTest'], ai: 'Use only questions 1–10 of the Mathematics test. ' + ACT_TEST_KEY,
    note: 'Walkthrough of the first 10 ACT Math questions from a full practice test.',
  },
  {
    title: 'ACT Practice Test 2 · Reading, Passage I',
    sections: ['ACT Reading'], types: [MODE_WALK], pdfs: ['actTest'], ai: 'Use only Passage I of the Reading test and its questions. ' + ACT_TEST_KEY,
    note: 'Walkthrough of an ACT Reading passage and its questions.',
  },
  {
    title: 'ACT Practice Test 2 · Science, Passage I',
    sections: ['ACT Science'], types: [MODE_WALK], pdfs: ['actTest'], ai: 'Use only Passage I of the Science test and its questions. ' + ACT_TEST_KEY,
    note: 'Walkthrough of an ACT Science passage: its tables and graphs are redrawn for each question.',
  },
  {
    title: 'ACT Science · new practice questions',
    sections: ['ACT Science'], types: [MODE_NEW], count: 8,
    note: 'New questions written by AI for ACT Science, from easy to hard, each answer checked by a second AI.',
  },
  {
    title: 'ACT English + ACT Math · new practice questions',
    sections: ['ACT English', 'ACT Math'], types: [MODE_NEW], count: 10,
    note: 'Two sections in one homework: 5 new ACT English questions, then 5 new ACT Math questions.',
  },
  {
    title: 'SAT Practice Test 5 · Math questions 11–15, plus 5 new on the same skills',
    sections: ['SAT Math'], types: [MODE_WALK, MODE_NEW], pdfs: ['satTest', 'satTestKey'], count: 5, ai: 'Use only questions 11–15 of Math Module 1. ' + SAT_TEST_KEY,
    note: 'Walkthrough plus practice: 5 questions from the practice test, then 5 new AI questions on the same skills.',
  },
  {
    title: 'SAT Math + Reading and Writing · question bank and new questions',
    sections: ['SAT Math', 'SAT Reading and Writing'], types: [MODE_BANK, MODE_NEW], count: 10,
    note: 'A mix of approved questions from the question bank and new AI questions, across two sections.',
  },
];

function previewSampleHomework() {
  runSampleHomework_(false);
}

function buildSampleHomework() {
  runSampleHomework_(true);
}

function runSampleHomework_(start) {
  const pdfs = {};
  const missing = [];
  Object.keys(SAMPLE_PDFS).forEach((key) => {
    const file = findDriveFile_(SAMPLE_PDFS[key]);
    if (file) pdfs[key] = file; else missing.push(SAMPLE_PDFS[key]);
  });
  const ready = SAMPLE_SET.filter((s) => (s.pdfs || []).every((key) => pdfs[key]));
  const plan = SAMPLE_SET.map((s, i) => (ready.indexOf(s) === -1 ? 'SKIP (PDF not found) ' : '') + (i + 1) + '. ' + s.title);
  Logger.log('Sample homework set:\n' + plan.join('\n') +
    (missing.length ? '\n\nNot found in your Drive: ' + missing.join(', ') : '') +
    '\n\n' + ready.length + ' sample(s) ready. Estimated AI cost: about $' + (ready.length * 0.35).toFixed(2) + '.');
  if (!start || !ready.length) return;

  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const requests = ss.getSheetByName(TAB_REQUESTS);
  if (!requests) throw new Error('There is no Requests tab yet. Run setupSatActForm first.');
  const formHeaders = requests.getRange(1, 1, 1, requests.getLastColumn()).getValues()[0].map(String).filter((h) => h && TRACKING.indexOf(h) === -1);
  const sheet = ensureSheet(ss, TAB_SAMPLES, formHeaders);
  const email = String(prop('REVIEW_EMAIL') || Session.getEffectiveUser().getEmail()).toLowerCase();

  const results = [];
  ready.forEach((s) => {
    const nv = {
      'Timestamp': [new Date().toString()],
      'Email Address': [email],
      [F.TUTOR_NAME]: [SAMPLE_TUTOR],
      [F.TUTOR_EMAIL]: [email],
      [F.STUDENT_NAME]: [SAMPLE_STUDENT],
      [F.STUDENT_EMAIL]: [email],
      [F.SECTION]: [s.sections.join(', ')],
      [F.MODE]: [s.types.join(', ')],
      [F.TOPICS]: [(s.topics || []).join(', ')],
      [F.SKILLS]: [s.skills || ''],
      [F.DIFFICULTY]: [s.difficulty || 'Mixed'],
      [F.COUNT]: [String(s.count || 10)],
      [F.DUE]: [''],
      [F.STUDENT_NOTE]: [s.note || ''],
      [F.AI_NOTES]: [s.ai || ''],
      [F.UPLOADS]: [(s.pdfs || []).map((key) => pdfs[key].getUrl()).join(', ')],
    };
    const row = sheet.getLastRow() + 1;
    writeAnswers_(sheet, row, nv);
    results.push(s.title + ': ' + startRequest(sheet, row, nv, { title: s.title, trusted: true }));
    Utilities.sleep(2000); // spaces the builds out a little
  });
  const started = results.filter((r) => /BUILDING/.test(r)).length;
  Logger.log(results.join('\n'));
  const msg = 'Started ' + started + ' of ' + ready.length + ' sample homework builds. A review email arrives for each one in about 3–10 minutes, ' +
    'and the page links appear in the Page URL column of the Samples tab.' + (started < ready.length ? '\n\nSome did not start; see the Status column on the Samples tab.' : '');
  try { SpreadsheetApp.getUi().alert(msg); } catch (e) { Logger.log(msg); }
}

// Writes the answers under the matching column headers of the row.
function writeAnswers_(sheet, row, nv) {
  const headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0].map(String);
  const values = headers.map((h) => (nv[h] && nv[h].length ? nv[h][0] : ''));
  sheet.getRange(row, 1, 1, values.length).setValues([values]);
}

function findDriveFile_(name) {
  const files = DriveApp.getFilesByName(name);
  while (files.hasNext()) {
    const file = files.next();
    if (!file.isTrashed()) return file;
  }
  return null;
}
