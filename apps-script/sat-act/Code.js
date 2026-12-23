/**
 * ============================================================================
 * NEXT LEVEL SAT/ACT HOMEWORK (Lane 2) — Google Apps Script
 * Separate from the v1.0 study hub and the v1.2 tester: use a NEW Google Sheet.
 *
 * What it does
 *   1. Tutor submits the form -> this script sends the request to GitHub Actions (about 3 seconds).
 *      Test Section and Homework Type are checkboxes, so one request can mix sections and types.
 *   2. GitHub: Gemini writes the questions, Claude Haiku checks every answer, the page is published.
 *   3. GitHub reports back -> you get a review email with the cost and any answers the checker disputes.
 *   4. You click Approve & Send -> the student gets the link, with the tutor CC'd.
 *   5. The student submits -> results go to the Submissions tab and are emailed to the tutor and student.
 *   6. Approved new questions are saved in the Question Bank tab for reuse at no AI cost.
 *
 * SETUP (once)
 *   1. Create a new Google Sheet, e.g. "Next Level SAT/ACT Homework".
 *   2. Extensions > Apps Script > paste this file into Code.gs > Save.
 *   3. Project Settings > Script Properties > add:
 *        GITHUB_TOKEN  : GitHub token with Contents read/write on the repo (same kind as the tester uses)
 *        GITHUB_OWNER  : dillk26
 *        GITHUB_REPO   : nextlevel-hubs
 *        REVIEW_EMAIL  : the email that gets the review email for each homework
 *        SITE_BASE     : (optional) e.g. https://hubs.nextleveleducate.com
 *   4. Run setupSatActForm once (approve the permissions). The Execution log prints the form links.
 *      Open the form's edit link and add a "File upload" question titled: Homework pages (photos or PDF)
 *      (A form made before multi-select: change "Test Section" and "Homework Type" to Checkboxes.)
 *   5. Deploy > New deployment > Web app: Execute as Me, Who has access Anyone. Copy the /exec URL
 *      into Script Properties as WEB_APP_URL. After later code edits: Deploy > Manage deployments >
 *      Edit > New version (keeps the same URL).
 *   6. Add tutors' emails to the "Approved Tutors" tab (only they can start builds).
 *   7. Run checkSetup to confirm everything is in place.
 *
 * WITH THE BUILDER IN cloud/ (test version; works for any company)
 *   In step 3, add only these; the builder knows the company's name, colors and who approves pages:
 *        BUILDER_URL   : the builder address
 *        BUILDER_KEY   : the company's builder key
 *        WEB_APP_URL   : from step 5
 *   Without BUILDER_URL, everything works as described above. To go back to GitHub, delete BUILDER_URL.
 * ============================================================================
 */

const DISPATCH_EVENT = 'build-sat-act-hw';

const F = {
  TUTOR_NAME: 'Tutor Name',
  TUTOR_EMAIL: 'Tutor Email',
  STUDENT_NAME: 'Student First Name',
  STUDENT_EMAIL: 'Student Email',
  SECTION: 'Test Section',
  MODE: 'Homework Type',
  TOPICS: 'Topics',
  SKILLS: 'Specific Skills (Optional)',
  DIFFICULTY: 'Difficulty',
  COUNT: 'Number of Questions',
  DUE: 'Due (Optional)',
  STUDENT_NOTE: 'Note to the Student (Optional)',
  AI_NOTES: 'Instructions for the AI (Optional)',
  UPLOADS: 'Homework pages (photos or PDF)',
};

const MODE_WALK = 'Walk through uploaded homework (photos or PDF)';
const MODE_NEW = 'New practice questions written by AI';
const MODE_BANK = 'Questions from the question bank';
// Form label -> the builder's name for that homework type, in the order the page shows them.
const MODES = [[MODE_WALK, 'walkthrough'], [MODE_BANK, 'bank'], [MODE_NEW, 'generate']];
const MODE_NAMES = { walkthrough: 'walkthrough', bank: 'bank questions', generate: 'new questions' };

const SECTIONS = {
  'SAT Math': ['Algebra', 'Advanced Math', 'Problem-Solving and Data Analysis', 'Geometry and Trigonometry'],
  'SAT Reading and Writing': ['Information and Ideas', 'Craft and Structure', 'Expression of Ideas', 'Standard English Conventions'],
  'ACT English': ['Production of Writing', 'Knowledge of Language', 'Conventions of Standard English'],
  'ACT Math': ['Number and Quantity', 'Algebra', 'Functions', 'Geometry', 'Statistics and Probability', 'Integrating Essential Skills', 'Modeling'],
  'ACT Reading': ['Key Ideas and Details', 'Craft and Structure', 'Integration of Knowledge and Ideas'],
  'ACT Science': ['Interpretation of Data', 'Scientific Investigation', 'Evaluation of Models, Inferences, and Experimental Results'],
};
const TOPIC_SEP = ' – ';

const TAB_REQUESTS = 'Requests';
const TAB_SUBMISSIONS = 'Submissions';
const TAB_BANK = 'Question Bank';
const TAB_TUTORS = 'Approved Tutors';
const TAB_SAMPLES = 'Samples'; // filled by Samples.gs (optional), never by the form

const TRACKING = ['Status', 'Assignment ID', 'Mode', 'Page URL', 'Model', 'Cost ($)', 'Build Time (s)', 'Questions', 'Checker', 'Sent To', 'Last Score', 'Last Submitted', 'Page Slug', 'Approval Token', 'Submit Token', 'Source File IDs'];
const SUBMISSION_HEADERS = ['Submitted', 'Assignment ID', 'Student', 'Tutor', 'Section', 'Score', 'Percent', 'Answered', 'Time (min)', 'Missed', 'Guessed', 'Confused', 'Student Note', 'Attempt', 'Page URL', 'Details (JSON)'];
const BANK_HEADERS = ['Question ID', 'Status', 'Exam', 'Section', 'Domain', 'Skill', 'Difficulty', 'Type', 'Question Preview', 'Answer', 'Source Assignment', 'Writer Model', 'Checker Agreed', 'Created', 'Times Used', 'Question JSON'];

/* =============================== COMPANY =============================== */

const NEXT_LEVEL = {
  name: 'Next Level Education',
  shortName: 'Next Level',
  tagline: 'Personalized tutoring',
  website: 'https://nextleveleducate.com',
  colors: { primary: '#1D3445', secondary: '#43596B', accent: '#C5B391', accentSoft: '#F5F1E8', accentOnPrimary: '#C5B391' },
};

function builderUrl() {
  return prop('BUILDER_URL').replace(/\/+$/, '');
}

// Gets the company's settings from the builder and keeps a copy here, so emails don't have to wait for the builder.
// This runs with every request, so a changed setting shows up by itself.
function loadCompany() {
  const res = UrlFetchApp.fetch(builderUrl() + '/settings', { method: 'get', headers: { Authorization: 'Bearer ' + prop('BUILDER_KEY') }, muteHttpExceptions: true });
  if (res.getResponseCode() !== 200) throw new Error(builderAnswer(res));
  PropertiesService.getScriptProperties().setProperty('COMPANY', res.getContentText());
  companyCopy = JSON.parse(res.getContentText());
  return companyCopy;
}

let companyCopy = null; // read once per run
function companySettings() {
  if (companyCopy) return companyCopy;
  if (!prop('BUILDER_URL')) companyCopy = {};
  else if (prop('COMPANY')) companyCopy = JSON.parse(prop('COMPANY'));
  else loadCompany(); // if this fails, no email goes out, which is better than one with another company's name
  return companyCopy;
}

// The company's name, website and colors. Next Level's are built in here, as in the builder.
function company() {
  return companySettings().brand || NEXT_LEVEL;
}

// The person who approves pages.
function reviewer() {
  return companySettings().approver || prop('REVIEW_EMAIL');
}

// What a page costs in AI is between you and the builder, so a client company's emails leave it out. It is in the Sheet.
function showsCost() {
  return !companySettings().brand;
}

function builderAnswer(res) {
  try { return JSON.parse(res.getContentText()).message; } catch (err) { return 'HTTP ' + res.getResponseCode() + ': ' + res.getContentText().slice(0, 300); }
}

const BRAND = {
  get navy() { return company().colors.primary; },
  get slate() { return company().colors.secondary; },
  get cream() { return company().colors.accent; },
  get creamSoft() { return company().colors.accentSoft; },
  get creamOnNavy() { return company().colors.accentOnPrimary; },
  green: '#0F7A52',
  red: '#B4382A',
};

/* =============================== MENU & SETUP =============================== */

function onOpen() {
  SpreadsheetApp.getUi()
    .createMenu('SAT/ACT Homework')
    .addItem('Set up form and tabs', 'setupSatActForm')
    .addItem('Check setup', 'checkSetup')
    .addToUi();
}

function setupSatActForm() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  if (prop('BUILDER_URL')) loadCompany();
  const form = FormApp.create(company().shortName + ' SAT/ACT Homework');
  form.setDescription('For ' + company().shortName + ' tutors: request an interactive SAT/ACT homework page for a student. ' +
    'You will get a review email before anything is sent to the student.');
  form.setCollectEmail(true);

  form.addTextItem().setTitle(F.TUTOR_NAME).setRequired(true);
  form.addTextItem().setTitle(F.TUTOR_EMAIL).setRequired(true)
    .setValidation(FormApp.createTextValidation().requireTextIsEmail().build());
  form.addTextItem().setTitle(F.STUDENT_NAME).setRequired(true);
  form.addTextItem().setTitle(F.STUDENT_EMAIL).setRequired(true)
    .setHelpText('The homework link is emailed here. A parent\'s email works too.')
    .setValidation(FormApp.createTextValidation().requireTextIsEmail().build());
  form.addCheckboxItem().setTitle(F.SECTION).setChoiceValues(Object.keys(SECTIONS)).setRequired(true)
    .setHelpText('Pick one or more. With several, the new and bank questions are split evenly between them.');
  form.addCheckboxItem().setTitle(F.MODE).setChoiceValues([MODE_WALK, MODE_NEW, MODE_BANK]).setRequired(true)
    .setHelpText('Pick one or more. A walkthrough comes first, then the practice questions. With both new and bank questions, about half come from the bank.');
  form.addCheckboxItem().setTitle(F.TOPICS).setChoiceValues(topicChoices())
    .setHelpText('For new or bank questions. Pick topics from the sections above, or leave a section\'s topics blank to cover all of it (or, with a walkthrough, the skills on the uploaded pages).');
  form.addParagraphTextItem().setTitle(F.SKILLS).setHelpText('For example: circles, systems of equations, comma splices.');
  form.addMultipleChoiceItem().setTitle(F.DIFFICULTY).setChoiceValues(['Mixed', 'Easy', 'Medium', 'Hard']).setRequired(true);
  form.addListItem().setTitle(F.COUNT).setChoiceValues(['5', '10', '15', '20']).setRequired(true)
    .setHelpText('How many new and bank questions in total. A walkthrough always includes every question on the uploaded pages, on top of this.');
  form.addTextItem().setTitle(F.DUE).setHelpText('Shown to the student, e.g. "Before Thursday\'s session".');
  form.addParagraphTextItem().setTitle(F.STUDENT_NOTE).setHelpText('Shown at the top of the homework page.');
  form.addParagraphTextItem().setTitle(F.AI_NOTES).setHelpText('For example: "Focus on word problems" or "Only questions 1-12 on the first page".');

  form.setDestination(FormApp.DestinationType.SPREADSHEET, ss.getId());
  SpreadsheetApp.flush();
  ss.getSheets().forEach((sh) => {
    const url = sh.getFormUrl && sh.getFormUrl();
    if (url && url.indexOf(form.getId()) !== -1 && !ss.getSheetByName(TAB_REQUESTS)) sh.setName(TAB_REQUESTS);
  });
  ensureTabs();

  ScriptApp.getProjectTriggers().forEach((t) => { if (t.getHandlerFunction() === 'onFormSubmit') ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('onFormSubmit').forSpreadsheet(ss).onFormSubmit().create();

  Logger.log('FORM EDIT LINK (add the File upload question here, titled "' + F.UPLOADS + '"): ' + form.getEditUrl());
  Logger.log('FORM LINK FOR TUTORS: ' + form.getPublishedUrl());
}

function topicChoices() {
  const out = [];
  Object.keys(SECTIONS).forEach((section) => SECTIONS[section].forEach((domain) => out.push(section + TOPIC_SEP + domain)));
  return out;
}

function ensureTabs() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  ensureSheet(ss, TAB_SUBMISSIONS, SUBMISSION_HEADERS);
  ensureSheet(ss, TAB_BANK, BANK_HEADERS);
  const tutors = ensureSheet(ss, TAB_TUTORS, ['Tutor Email (only these can start builds)']);
  const review = (reviewer() || Session.getActiveUser().getEmail() || '').toLowerCase();
  // Several approvers are one text with commas between them, but the tab needs one address per row.
  if (tutors.getLastRow() < 2) review.split(',').map((email) => email.trim()).filter(Boolean).forEach((email) => tutors.appendRow([email]));
}

function checkSetup() {
  const problems = [];
  const needed = prop('BUILDER_URL') ? ['BUILDER_KEY', 'WEB_APP_URL'] : ['GITHUB_TOKEN', 'GITHUB_OWNER', 'GITHUB_REPO', 'WEB_APP_URL', 'REVIEW_EMAIL'];
  needed.forEach((k) => { if (!prop(k)) problems.push('Missing Script Property ' + k); });
  let about = '';
  if (prop('BUILDER_URL') && prop('BUILDER_KEY')) {
    try {
      const pages = loadCompany().pages;
      about = '\n\nCompany: ' + company().name + '\nPages are approved by: ' + reviewer() + '\nPages this month: ' + pages.used + (pages.limit === null ? ' (no limit)' : ' of ' + pages.limit);
    } catch (err) {
      problems.push('The builder can\'t be used: ' + err.message);
    }
  }
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  [TAB_REQUESTS, TAB_SUBMISSIONS, TAB_BANK, TAB_TUTORS].forEach((t) => { if (!ss.getSheetByName(t)) problems.push('Missing tab "' + t + '" (run setupSatActForm)'); });
  if (!ScriptApp.getProjectTriggers().some((t) => t.getHandlerFunction() === 'onFormSubmit')) problems.push('No form-submit trigger (run setupSatActForm)');
  if (!getApprovedTutors().length) problems.push('The Approved Tutors tab is empty, so any form submitter can start a build');
  const msg = (problems.length ? 'Setup needs attention:\n- ' + problems.join('\n- ') : 'Setup looks complete. Emails left today: ' + MailApp.getRemainingDailyQuota()) + about;
  Logger.log(msg);
  try { SpreadsheetApp.getUi().alert(msg); } catch (e) { /* run from the editor */ }
}

/* =============================== FORM SUBMIT =============================== */

function onFormSubmit(e) {
  startRequest(e.range.getSheet(), e.range.getRow(), e.namedValues || {}, {});
}

// Starts one homework build from a row of answers (a form response, or a sample from Samples.gs).
//   opts.title: page title instead of the one made from the answers
//   opts.trusted: skip the Approved Tutors check (only for requests the owner starts from the editor)
function startRequest(sheet, row, nv, opts) {
  opts = opts || {};
  const val = (title) => getFirstVal(nv, [title]);
  const cols = ensureColumns(sheet, TRACKING);
  const set = (name, value) => sheet.getRange(row, cols[name]).setValue(value);
  const stop = (status) => { set('Status', status); return status; };
  const builder = builderUrl();
  if (builder) {
    try { loadCompany(); } catch (err) { /* the request below fails for the same reason and reports it */ }
  }

  const tutorName = capitalize(val(F.TUTOR_NAME)) || 'Tutor';
  const tutorEmail = val(F.TUTOR_EMAIL).toLowerCase();
  const studentName = capitalize(val(F.STUDENT_NAME)) || 'Student';
  const submitter = (val('Email Address') || '').toLowerCase();
  // Both are checkbox questions: one or more answers each.
  const sectionNames = pickedFrom((nv[F.SECTION] || []).join(', '), Object.keys(SECTIONS));
  const modes = pickedFrom((nv[F.MODE] || []).join(', '), MODES.map((m) => m[0])).map((label) => MODES.filter((m) => m[0] === label)[0][1]);

  const approved = getApprovedTutors();
  const who = submitter || tutorEmail;
  if (!opts.trusted && approved.length && approved.indexOf(who) === -1) {
    notifyReviewer('[SAT/ACT] Request from an unapproved email (' + who + ')',
      'A homework request for ' + studentName + ' was not started because ' + who + ' is not on the Approved Tutors tab. Add them there and resubmit if this is a tutor.');
    return stop('NOT STARTED: ' + who + ' is not on the Approved Tutors tab');
  }
  if (!sectionNames.length) return stop('NOT STARTED: no test section picked (' + val(F.SECTION) + ')');
  if (!modes.length) return stop('NOT STARTED: no homework type picked (' + val(F.MODE) + ')');

  const joinedTopics = (nv[F.TOPICS] || []).join(', ');
  const sections = sectionNames.map((name) => ({ name: name, domains: SECTIONS[name].filter((d) => joinedTopics.indexOf(name + TOPIC_SEP + d) !== -1) }));
  const fileIds = [];
  extractDriveFileUrls(nv).forEach((u) => { const id = extractDriveFileId(u); if (id && fileIds.indexOf(id) === -1) fileIds.push(id); });
  if (modes.indexOf('walkthrough') !== -1 && !fileIds.length) {
    notifyReviewer('[SAT/ACT] Walkthrough request without uploads (' + studentName + ')', 'The request for ' + studentName + ' asked for a walkthrough but had no uploaded pages.');
    return stop('NOT STARTED: a walkthrough needs uploaded homework pages');
  }

  const assignmentId = 'hw_' + randomId(12);
  const slug = slugify(studentName) + '-' + randomId(7);
  const approvalToken = Utilities.getUuid();
  const submitToken = Utilities.getUuid();
  const walk = modes.indexOf('walkthrough') !== -1;
  const typeLabel = walk ? (modes.length > 1 ? 'Walkthrough + practice' : 'Homework walkthrough') : 'Practice set';
  const title = opts.title || (sectionNames.join(' + ') + ' · ' + typeLabel + (sections.length === 1 && sections[0].domains.length ? ' · ' + sections[0].domains.join(', ') : ''));

  set('Assignment ID', assignmentId);
  set('Mode', modes.map((m) => MODE_NAMES[m]).join(' + '));
  set('Page Slug', slug);
  set('Approval Token', approvalToken);
  set('Submit Token', submitToken);
  set('Source File IDs', fileIds.join(','));
  set('Model', modes.length === 1 && modes[0] === 'bank' ? 'question bank' : 'queued');
  set('Status', 'QUEUED');
  SpreadsheetApp.flush();

  const job = {
    sheetName: sheet.getName(),
    row: row,
    token: approvalToken,
    webAppUrl: prop('WEB_APP_URL'),
    assignmentId: assignmentId,
    slug: slug,
    submitToken: submitToken,
    modes: modes,
    sections: sections,
    skills: val(F.SKILLS),
    difficulty: val(F.DIFFICULTY) || 'Mixed',
    count: Number(val(F.COUNT) || 10),
    studentFirstName: studentName,
    tutorFirstName: tutorName.split(/\s+/)[0],
    title: title,
    studentNote: val(F.STUDENT_NOTE),
    aiNotes: val(F.AI_NOTES),
    dueDate: val(F.DUE),
    fileIds: fileIds,
    siteBase: prop('SITE_BASE'),
  };

  try {
    const key = prop(builder ? 'BUILDER_KEY' : 'GITHUB_TOKEN');
    if (!job.webAppUrl || !key) throw new Error('Missing WEB_APP_URL or ' + (builder ? 'BUILDER_KEY' : 'GITHUB_TOKEN') + ' in Script Properties.');
    const owner = prop('GITHUB_OWNER') || 'dillk26';
    const repo = prop('GITHUB_REPO') || 'nextlevel-hubs';
    const res = UrlFetchApp.fetch((builder || 'https://api.github.com') + '/repos/' + owner + '/' + repo + '/dispatches', {
      method: 'post',
      contentType: 'application/json',
      headers: { Authorization: 'Bearer ' + key, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' },
      // GitHub allows at most 10 top-level keys in client_payload, so everything goes inside "job".
      payload: JSON.stringify({ event_type: DISPATCH_EVENT, client_payload: { job: job } }),
      muteHttpExceptions: true,
    });
    const code = res.getResponseCode();
    if (code !== 204 && code !== 200) throw new Error(builder ? builderAnswer(res) : 'GitHub dispatch HTTP ' + code + ': ' + res.getContentText().slice(0, 300));
    return stop(builder ? 'BUILDING...' : 'BUILDING ON GITHUB...');
  } catch (err) {
    notifyReviewer('[SAT/ACT] Could not start the build for ' + studentName, builder ? err.message : err.stack || err.message);
    return stop((builder ? 'NOT STARTED: ' : 'DISPATCH ERROR: ') + err.message);
  }
}

/* =============================== WEB APP: GET =============================== */

function doGet(e) {
  const p = (e && e.parameter) || {};
  if (p.action === 'getFile') return handleGetFile(p);
  if (p.action === 'getBank') return handleGetBank(p);
  return approvalCard(p);
}

// GitHub fetches each uploaded Drive file with the row's private token.
function handleGetFile(p) {
  try {
    const ctx = rowContext(p.sheet, p.row, p.token);
    const allowed = String(ctx.data['Source File IDs'] || '').split(',').map((s) => s.trim());
    if (allowed.indexOf(p.fileId) === -1) return jsonOut({ ok: false, error: 'File not part of this request' });
    const file = DriveApp.getFileById(p.fileId);
    const blob = file.getBlob();
    return jsonOut({ ok: true, name: file.getName(), mimeType: blob.getContentType(), base64: Utilities.base64Encode(blob.getBytes()) });
  } catch (err) {
    return jsonOut({ ok: false, error: err.message });
  }
}

// GitHub asks for approved bank questions for one section of the request (no AI used).
//   section: one of the request's sections; count: how many (never more than the request's number);
//   domains: optional "|"-separated topics (the builder sends the walkthrough's topics when none were picked).
// An empty list is not an error: the builder fills the gap with new questions or reports it.
function handleGetBank(p) {
  try {
    const ctx = rowContext(p.sheet, p.row, p.token);
    const requested = pickedFrom(ctx.data[F.SECTION], Object.keys(SECTIONS));
    const sectionName = p.section ? String(p.section) : requested[0];
    if (!sectionName || requested.indexOf(sectionName) === -1) return jsonOut({ ok: false, error: 'Section not part of this request' });
    const asked = String(p.domains || '').split('|').map((s) => s.trim()).filter((d) => SECTIONS[sectionName].indexOf(d) !== -1);
    const domains = asked.length ? asked : SECTIONS[sectionName].filter((d) => String(ctx.data[F.TOPICS] || '').indexOf(sectionName + TOPIC_SEP + d) !== -1);
    const difficulty = ctx.data[F.DIFFICULTY] || 'Mixed';
    const limit = Math.max(1, Math.min(30, Number(ctx.data[F.COUNT] || 10)));
    const count = Math.max(1, Math.min(limit, Number(p.count || limit)));
    const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(TAB_BANK);
    if (!sheet || sheet.getLastRow() < 2) return jsonOut({ ok: true, questions: [], note: 'The question bank is empty' });
    const values = sheet.getRange(1, 1, sheet.getLastRow(), sheet.getLastColumn()).getValues();
    const h = headerIndex(values[0]);
    const exam = sectionName.split(' ')[0];
    const section = sectionName.slice(exam.length + 1);
    const pool = [];
    for (let r = 1; r < values.length; r++) {
      const v = values[r];
      if (String(v[h['Status']]).toLowerCase() !== 'approved') continue;
      if (v[h['Exam']] !== exam || v[h['Section']] !== section) continue;
      if (domains.length && domains.indexOf(v[h['Domain']]) === -1) continue;
      if (difficulty !== 'Mixed' && v[h['Difficulty']] !== difficulty) continue;
      pool.push({ r: r + 1, used: Number(v[h['Times Used']] || 0), json: v[h['Question JSON']] });
    }
    if (!pool.length) return jsonOut({ ok: true, questions: [], note: 'No approved bank questions match ' + sectionName + (domains.length ? ' (' + domains.join(', ') + ')' : '') + ', ' + difficulty });
    pool.sort((a, b) => a.used - b.used || Math.random() - 0.5);
    const picked = pool.slice(0, count);
    picked.forEach((q) => sheet.getRange(q.r, h['Times Used'] + 1).setValue(q.used + 1));
    return jsonOut({ ok: true, questions: picked.map((q) => JSON.parse(q.json)) });
  } catch (err) {
    return jsonOut({ ok: false, error: err.message });
  }
}

/* =============================== WEB APP: POST =============================== */

function doPost(e) {
  let body;
  try { body = JSON.parse((e && e.postData && e.postData.contents) || '{}'); } catch (err) { return jsonOut({ ok: false, error: 'Invalid JSON' }); }
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    if (body.action === 'submitHomework') return jsonOut(handleSubmission(body));
    if (body.action === 'buildResult') return jsonOut(handleBuildResult(body));
    return jsonOut({ ok: false, error: 'Unknown action' });
  } catch (err) {
    return jsonOut({ ok: false, error: err.message });
  } finally {
    lock.releaseLock();
  }
}

function handleBuildResult(body) {
  const ctx = rowContext(body.sheetName, body.row, body.token);
  const cols = ensureColumns(ctx.sheet, TRACKING);
  const set = (name, value) => ctx.sheet.getRange(ctx.row, cols[name]).setValue(value);
  const d = ctx.data;
  const student = capitalize(d[F.STUDENT_NAME]) || 'Student';

  if (!body.ok) {
    set('Status', 'ERROR: ' + String(body.error || 'unknown').slice(0, 150));
    notifyReviewer('[SAT/ACT] Build failed for ' + student, 'The homework for ' + student + ' (' + (d[F.SECTION] || '') + ') could not be built:\n\n' + (body.error || 'unknown error'));
    return { ok: true, recorded: 'error' };
  }

  const checker = body.checker || {};
  const flags = checker.flags || [];
  const missing = body.missing || [];
  const status = missing.length ? 'NEEDS REVIEW: missing questions' : flags.length ? 'READY: check flagged answers' : 'READY FOR REVIEW';
  set('Status', status);
  set('Page URL', body.liveUrl || '');
  set('Model', body.modelUsed || '');
  set('Cost ($)', Number(body.costUsd || 0).toFixed(2));
  set('Build Time (s)', Number(body.durationSec || 0));
  set('Questions', Number(body.questionCount || 0));
  set('Checker', checker.ran ? checker.agree + '/' + checker.total + ' agree' + (flags.length ? ' (' + flags.length + ' flagged)' : '') : 'not run: ' + (checker.reason || ''));

  if (Array.isArray(body.bankQuestions) && body.bankQuestions.length) addToBank(body.bankQuestions, d['Assignment ID'], flags, !!checker.ran);

  const approveUrl = prop('WEB_APP_URL') + '?sheet=' + encodeURIComponent(ctx.sheet.getName()) + '&row=' + ctx.row + '&token=' + encodeURIComponent(body.token);
  sendReviewEmail({ d: d, body: body, flags: flags, missing: missing, approveUrl: approveUrl, status: status });
  return { ok: true, recorded: 'ready' };
}

function handleSubmission(body) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let req = null;
  let found = 0;
  [ss.getSheetByName(TAB_REQUESTS) || ss.getSheets()[0], ss.getSheetByName(TAB_SAMPLES)].some((sh) => {
    const r = sh ? findRowBy(sh, 'Assignment ID', String(body.assignmentId || '')) : 0;
    if (r) { req = sh; found = r; }
    return !!r;
  });
  if (!found) return { ok: false, error: 'Unknown assignment' };
  const d = getRowObject(req, found);
  if (!body.token || d['Submit Token'] !== body.token) return { ok: false, error: 'Invalid submission token' };

  const subs = ensureSheet(ss, TAB_SUBMISSIONS, SUBMISSION_HEADERS);
  const earlier = subs.getLastRow() > 1 ? subs.getRange(2, 2, subs.getLastRow() - 1, 1).getValues().filter((r) => r[0] === body.assignmentId).length : 0;
  if (earlier >= 20) return { ok: false, error: 'Too many submissions for this homework' };

  const items = (body.questions || body.items || []).map((q, i) => ({
    n: q.n || q.number || i + 1,
    skill: q.skill || '',
    difficulty: q.difficulty || '',
    response: q.response !== undefined ? q.response : (q.studentAnswer || ''),
    correctAnswer: q.correctAnswer || '',
    correct: q.correct,
    timeSec: Number(q.timeSec || 0),
    guessed: !!q.guessed,
    confused: !!(q.confused || q.flagged),
    retried: !!q.retried,
  }));
  const total = Number((body.score && body.score.total) || body.total || items.length);
  const correct = Number((body.score && body.score.correct) !== undefined ? body.score.correct : (typeof body.score === 'number' ? body.score : items.filter((q) => q.correct === true).length));
  const answered = Number((body.score && body.score.answered) || items.filter((q) => q.response !== '').length);
  const pct = total ? Math.round((100 * correct) / total) : 0;
  const minutes = Math.round(Number(body.totalTimeSec || body.timeSpentSec || 0) / 6) / 10;
  const list = (pred) => items.filter(pred).map((q) => 'Q' + q.n).join(', ');
  const note = String(body.studentNote || '').slice(0, 2000);
  const details = JSON.stringify(body);

  subs.appendRow([new Date(), body.assignmentId, d[F.STUDENT_NAME], d[F.TUTOR_NAME], d[F.SECTION], correct + '/' + total, pct + '%', answered + '/' + total, minutes,
    list((q) => q.correct === false), list((q) => q.guessed), list((q) => q.confused), note, Number(body.attempt || 1), d['Page URL'], details.length > 45000 ? details.slice(0, 45000) : details]);

  const cols = ensureColumns(req, TRACKING);
  req.getRange(found, cols['Last Score']).setValue(correct + '/' + total + ' (' + pct + '%)');
  req.getRange(found, cols['Last Submitted']).setValue(new Date());

  sendResultsEmail({ d: d, items: items, correct: correct, total: total, answered: answered, pct: pct, minutes: minutes, note: note, attempt: Number(body.attempt || 1) });
  return { ok: true };
}

/* =============================== APPROVE & SEND =============================== */

function approvalCard(p) {
  let ctx;
  try { ctx = rowContext(p.sheet, p.row, p.token); } catch (err) { return HtmlService.createHtmlOutput('<h3>This approval link is not valid.</h3>'); }
  const d = ctx.data;
  const student = capitalize(d[F.STUDENT_NAME]) || 'Student';
  const html = '<!DOCTYPE html><html><head><meta name="viewport" content="width=device-width, initial-scale=1"><style>' +
    'body{font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;background:' + BRAND.navy + ';margin:0;padding:20px;color:#14212C}' +
    '.card{max-width:520px;margin:20px auto;background:#fff;border-radius:16px;overflow:hidden;box-shadow:0 20px 50px rgba(0,0,0,.3)}' +
    '.bar{background:' + BRAND.navy + ';border-bottom:3px solid ' + BRAND.cream + ';color:#fff;padding:16px 22px;font-weight:800;letter-spacing:.06em;font-size:12px;text-transform:uppercase}' +
    '.body{padding:22px}h2{margin:0 0 4px;font-size:20px}.sub{color:#566574;font-size:14px;margin-bottom:12px}' +
    '.pill{display:inline-block;padding:4px 10px;border-radius:999px;background:#EEF1F4;color:' + BRAND.slate + ';font-size:12px;font-weight:700;margin:0 6px 6px 0}' +
    'label{display:block;font-size:12px;font-weight:700;text-transform:uppercase;color:#566574;margin:14px 0 6px}' +
    'input,textarea{width:100%;box-sizing:border-box;padding:10px 12px;border:1px solid #CDD5DE;border-radius:8px;font:inherit;font-size:14px}' +
    '.btn{width:100%;margin-top:18px;padding:13px;border:0;border-radius:10px;background:' + BRAND.green + ';color:#fff;font-size:15px;font-weight:700;cursor:pointer}.btn:disabled{background:#9AA5B1}' +
    'a{color:' + BRAND.slate + ';font-weight:700}#msg{margin-top:12px;font-weight:600}</style></head><body><div class="card">' +
    '<div class="bar">' + escapeHtml(company().shortName) + ' SAT/ACT Homework · Approve &amp; Send</div><div class="body">' +
    '<h2>' + escapeHtml(student) + '</h2><div class="sub">' + escapeHtml(d[F.SECTION] || '') + ' · ' + escapeHtml(d['Mode'] || '') + '</div>' +
    '<span class="pill">' + escapeHtml(d['Status'] || '') + '</span><span class="pill">' + escapeHtml(String(d['Questions'] || '')) + ' questions</span><span class="pill">Checker: ' + escapeHtml(d['Checker'] || '') + '</span>' +
    '<p><a href="' + escapeHtml(d['Page URL'] || '#') + '" target="_blank">Open the homework page ↗</a></p>' +
    '<label for="to">Send to (student)</label><input id="to" value="' + escapeHtml(d[F.STUDENT_EMAIL] || '') + '">' +
    '<label for="cc">CC (tutor)</label><input id="cc" value="' + escapeHtml(d[F.TUTOR_EMAIL] || '') + '">' +
    '<label for="note">Personal note (optional)</label><textarea id="note" rows="3"></textarea>' +
    '<button id="go" class="btn" onclick="go()">Approve &amp; send homework</button><div id="msg"></div></div></div>' +
    '<script>function go(){var b=document.getElementById("go"),m=document.getElementById("msg");var to=document.getElementById("to").value.trim();if(!to){m.style.color="#B4382A";m.textContent="Enter the student\\u2019s email.";return;}' +
    'b.disabled=true;b.textContent="Sending...";google.script.run.withSuccessHandler(function(r){b.textContent="Sent \\u2713";m.style.color="' + BRAND.green + '";m.textContent=r;})' +
    '.withFailureHandler(function(e){b.disabled=false;b.textContent="Approve & send homework";m.style.color="#B4382A";m.textContent="Error: "+e.message;})' +
    '.approveAndSend(' + JSON.stringify(ctx.sheet.getName()) + ',' + ctx.row + ',' + JSON.stringify(p.token) + ',to,document.getElementById("cc").value.trim(),document.getElementById("note").value.trim());}</script></body></html>';
  return HtmlService.createHtmlOutput(html).setTitle('Approve & Send — ' + student);
}

function approveAndSend(sheetName, row, token, to, cc, note) {
  const ctx = rowContext(sheetName, row, token);
  const d = ctx.data;
  if (!d['Page URL']) throw new Error('This homework has no page yet.');
  const student = capitalize(d[F.STUDENT_NAME]) || 'Student';
  const tutor = capitalize(d[F.TUTOR_NAME]) || 'your tutor';
  const intro = note
    ? escapeHtml(note)
    : 'Here is your new ' + escapeHtml(d[F.SECTION] || 'SAT/ACT') + ' homework from ' + escapeHtml(tutor) + '. Answer each question first, then check it to see the step-by-step explanation. When you finish, press <b>Review &amp; Submit</b> so ' + escapeHtml(tutor.split(/\s+/)[0]) + ' can see how it went.';
  const htmlBody = emailShell(company().name, student + '\u2019s ' + (d[F.SECTION] || 'SAT/ACT') + ' homework',
    '<p style="margin:0 0 16px 0;font-size:15px;line-height:1.6;color:#334155;">' + intro + '</p>' +
    (d[F.DUE] ? '<p style="margin:0 0 16px 0;font-size:14px;color:#334155;"><b>Due:</b> ' + escapeHtml(d[F.DUE]) + '</p>' : '') +
    emailButton(d['Page URL'], 'Open my homework →', BRAND.navy) +
    '<p style="margin:16px 0 0 0;font-size:12px;color:#64748b;word-break:break-all;">Direct link: <a href="' + d['Page URL'] + '" style="color:' + BRAND.slate + ';">' + d['Page URL'] + '</a></p>');
  MailApp.sendEmail({ to: to, cc: cc || '', subject: student + '\u2019s ' + (d[F.SECTION] || 'SAT/ACT') + ' homework from ' + tutor, htmlBody: htmlBody, name: company().name });

  const cols = ensureColumns(ctx.sheet, TRACKING);
  ctx.sheet.getRange(ctx.row, cols['Status']).setValue('SENT TO STUDENT');
  ctx.sheet.getRange(ctx.row, cols['Sent To']).setValue(to + (cc ? ' (cc ' + cc + ')' : ''));
  const approved = approveBankQuestions(d['Assignment ID']);
  return 'Sent to ' + to + (cc ? ' with ' + cc + ' copied' : '') + '.' + (approved ? ' ' + approved + ' new question(s) added to the bank.' : '');
}

/* =============================== QUESTION BANK =============================== */

// checked: whether the answer checker ran. Unchecked or disputed questions are never auto-approved.
function addToBank(questions, assignmentId, flags, checked) {
  const sheet = ensureSheet(SpreadsheetApp.getActiveSpreadsheet(), TAB_BANK, BANK_HEADERS);
  const flagged = {};
  (flags || []).forEach((f) => { flagged[String(f.id)] = true; });
  const rows = questions.map((q) => {
    const json = JSON.stringify(q);
    return ['qb_' + randomId(10), 'pending', q.exam || '', q.section || '', q.domain || '', q.skill || '', q.difficulty || '', q.type || '',
      String(q.stem || '').replace(/\\\(|\\\)|\\\[|\\\]/g, '').slice(0, 180), String(q.answer || ''), assignmentId, q.model || '',
      !checked ? 'unchecked' : flagged[String(q.id)] ? 'no' : 'yes', new Date(), 0, json.length > 49000 ? json.slice(0, 49000) : json];
  });
  if (rows.length) sheet.getRange(sheet.getLastRow() + 1, 1, rows.length, rows[0].length).setValues(rows);
}

// Questions become reusable once their homework is approved; ones the checker disputed stay for manual review.
function approveBankQuestions(assignmentId) {
  const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(TAB_BANK);
  if (!sheet || sheet.getLastRow() < 2) return 0;
  const values = sheet.getRange(1, 1, sheet.getLastRow(), sheet.getLastColumn()).getValues();
  const h = headerIndex(values[0]);
  let n = 0;
  for (let r = 1; r < values.length; r++) {
    if (values[r][h['Source Assignment']] === assignmentId && values[r][h['Status']] === 'pending' && values[r][h['Checker Agreed']] === 'yes') {
      sheet.getRange(r + 1, h['Status'] + 1).setValue('approved');
      n++;
    }
  }
  return n;
}

/* =============================== EMAILS =============================== */

function sendReviewEmail(x) {
  const d = x.d;
  const b = x.body;
  const student = capitalize(d[F.STUDENT_NAME]) || 'Student';
  const flagRows = x.flags.map((f) => '<tr><td style="padding:6px 8px;border-top:1px solid #e2e8f0;">Q' + f.n + '</td><td style="padding:6px 8px;border-top:1px solid #e2e8f0;">' + escapeHtml(f.writerAnswer) + '</td><td style="padding:6px 8px;border-top:1px solid #e2e8f0;">' + escapeHtml(f.checkerAnswer) + '</td><td style="padding:6px 8px;border-top:1px solid #e2e8f0;">' + escapeHtml(f.problem || '') + '</td></tr>').join('');
  const checkerBlock = !b.checker || !b.checker.ran
    ? '<p style="margin:0 0 12px 0;font-size:13px;color:#8F5A06;"><b>Answer check not run:</b> ' + escapeHtml((b.checker && b.checker.reason) || '') + '</p>'
    : x.flags.length
      ? '<p style="margin:0 0 6px 0;font-size:13px;color:' + BRAND.red + ';"><b>Check these before sending:</b> the checker disagreed or noted a problem on ' + x.flags.length + ' question(s).</p>' +
        '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="font-size:12px;border:1px solid #e2e8f0;border-radius:8px;margin-bottom:14px;"><tr style="background:#f8fafc;"><td style="padding:6px 8px;"><b>#</b></td><td style="padding:6px 8px;"><b>Key</b></td><td style="padding:6px 8px;"><b>Checker</b></td><td style="padding:6px 8px;"><b>Note</b></td></tr>' + flagRows + '</table>'
      : '<p style="margin:0 0 12px 0;font-size:13px;color:' + BRAND.green + ';"><b>Answer check:</b> the checker agreed with all ' + b.checker.total + ' answers.</p>';
  const checkerNote = b.checker && b.checker.note ? '<p style="margin:0 0 12px 0;font-size:12px;color:#64748b;">' + escapeHtml(b.checker.note) + '</p>' : '';
  const missingBlock = x.missing.length ? '<p style="margin:0 0 12px 0;font-size:13px;color:' + BRAND.red + ';"><b>Missing:</b> ' + escapeHtml(x.missing.join(', ')) + ' did not make it onto the page.</p>' : '';
  const stats = '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;margin-bottom:16px;font-size:13px;"><tr>' +
    statCell('Questions', String(b.questionCount || 0)) + (showsCost() ? statCell('Cost', '$' + Number(b.costUsd || 0).toFixed(2)) : '') + statCell('Build time', Number(b.durationSec || 0) + 's') + '</tr></table>';
  const htmlBody = emailShell('SAT/ACT Homework · ' + x.status, student + ' — ' + (d[F.SECTION] || ''),
    '<p style="margin:0 0 14px 0;font-size:14px;color:#475569;">Requested by <b>' + escapeHtml(capitalize(d[F.TUTOR_NAME])) + '</b> · ' + escapeHtml(d['Mode'] || '') + ' · ' + escapeHtml(b.modelUsed || '') + '</p>' +
    stats + missingBlock + checkerBlock + checkerNote +
    '<table role="presentation" cellpadding="0" cellspacing="0"><tr><td>' + emailButton(b.liveUrl, 'Preview homework →', BRAND.navy) + '</td><td style="padding-left:10px;">' + emailButton(x.approveUrl, 'Approve & Send', BRAND.green) + '</td></tr></table>' +
    (showsCost() ? '<p style="margin:14px 0 0 0;font-size:12px;color:#64748b;">' + (prop('BUILDER_URL') ? '' : 'The page goes live about a minute after this email. ') + 'Emails left today: ' + MailApp.getRemainingDailyQuota() + '</p>' : ''));
  MailApp.sendEmail({ to: reviewer() || Session.getEffectiveUser().getEmail(), subject: '[SAT/ACT Review] ' + student + ' — ' + (d[F.SECTION] || '') + (showsCost() ? ' ($' + Number(b.costUsd || 0).toFixed(2) + ')' : ''), htmlBody: htmlBody, name: company().shortName + ' Homework Bot' });
}

function sendResultsEmail(x) {
  const d = x.d;
  const student = capitalize(d[F.STUDENT_NAME]) || 'Student';
  const rows = x.items.map((q) => {
    const result = q.correct === true ? '<span style="color:' + BRAND.green + ';font-weight:700;">✓</span>' : q.correct === false ? '<span style="color:' + BRAND.red + ';font-weight:700;">✗</span>' : '<span style="color:#94a3b8;">—</span>';
    const flags = [q.guessed ? 'guessed' : '', q.confused ? 'confused' : '', q.retried ? 'retried' : ''].filter(Boolean).join(', ');
    const answer = q.correct === false ? escapeHtml(String(q.response || '—')) + ' → <b>' + escapeHtml(String(q.correctAnswer)) + '</b>' : escapeHtml(String(q.response || '—'));
    return '<tr><td style="padding:6px 8px;border-top:1px solid #e2e8f0;">' + q.n + '</td><td style="padding:6px 8px;border-top:1px solid #e2e8f0;">' + escapeHtml(q.skill) + '<br><span style="color:#94a3b8;font-size:11px;">' + escapeHtml(q.difficulty) + '</span></td><td style="padding:6px 8px;border-top:1px solid #e2e8f0;text-align:center;">' + result + '</td><td style="padding:6px 8px;border-top:1px solid #e2e8f0;">' + answer + '</td><td style="padding:6px 8px;border-top:1px solid #e2e8f0;white-space:nowrap;">' + Math.round(q.timeSec / 6) / 10 + ' min</td><td style="padding:6px 8px;border-top:1px solid #e2e8f0;color:#8F5A06;">' + escapeHtml(flags) + '</td></tr>';
  }).join('');
  const missed = x.items.filter((q) => q.correct === false).map((q) => 'Q' + q.n + ' (' + q.skill + ')');
  const unsure = x.items.filter((q) => q.guessed || q.confused).map((q) => 'Q' + q.n);
  const htmlBody = emailShell(company().name + ' · Homework results', student + ' scored ' + x.correct + '/' + x.total + ' (' + x.pct + '%)',
    '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;margin-bottom:16px;font-size:13px;"><tr>' +
    statCell('Score', x.correct + '/' + x.total) + statCell('Answered', x.answered + '/' + x.total) + statCell('Time', x.minutes + ' min') + '</tr></table>' +
    (missed.length ? '<p style="margin:0 0 8px 0;font-size:14px;color:#334155;"><b>Go over:</b> ' + escapeHtml(missed.join(', ')) + '</p>' : '<p style="margin:0 0 8px 0;font-size:14px;color:' + BRAND.green + ';"><b>Every answered question was correct.</b></p>') +
    (unsure.length ? '<p style="margin:0 0 8px 0;font-size:14px;color:#8F5A06;"><b>Flagged by ' + escapeHtml(student) + ' (guessed or confused):</b> ' + escapeHtml(unsure.join(', ')) + '</p>' : '') +
    (x.note ? '<p style="margin:0 0 14px 0;padding:10px 12px;background:' + BRAND.creamSoft + ';border-left:3px solid ' + BRAND.cream + ';font-size:13px;color:#334155;"><b>Note from ' + escapeHtml(student) + ':</b> ' + escapeHtml(x.note) + '</p>' : '') +
    '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="font-size:12px;border:1px solid #e2e8f0;border-radius:8px;margin:8px 0 14px 0;"><tr style="background:#f8fafc;"><td style="padding:6px 8px;"><b>#</b></td><td style="padding:6px 8px;"><b>Skill</b></td><td style="padding:6px 8px;"><b>Result</b></td><td style="padding:6px 8px;"><b>Answer</b></td><td style="padding:6px 8px;"><b>Time</b></td><td style="padding:6px 8px;"><b>Flags</b></td></tr>' + rows + '</table>' +
    emailButton(d['Page URL'], 'Open the homework →', BRAND.navy) +
    (x.attempt > 1 ? '<p style="margin:12px 0 0 0;font-size:12px;color:#64748b;">This was attempt ' + x.attempt + '.</p>' : ''));
  const to = d[F.TUTOR_EMAIL] || reviewer();
  MailApp.sendEmail({ to: to, cc: d[F.STUDENT_EMAIL] || '', subject: student + '\u2019s ' + (d[F.SECTION] || 'SAT/ACT') + ' homework: ' + x.correct + '/' + x.total, htmlBody: htmlBody, name: company().name });
}

function emailShell(kicker, title, inner) {
  return '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color:#f1f5f9;padding:24px 12px;font-family:-apple-system,BlinkMacSystemFont,\'Segoe UI\',Roboto,Helvetica,Arial,sans-serif;"><tr><td align="center">' +
    '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background-color:#ffffff;border:1px solid #e2e8f0;border-radius:12px;overflow:hidden;">' +
    '<tr><td style="background-color:' + BRAND.navy + ';padding:20px 26px;border-bottom:3px solid ' + BRAND.cream + ';">' +
    '<div style="font-size:11px;font-weight:700;letter-spacing:1.2px;text-transform:uppercase;color:' + BRAND.creamOnNavy + ';margin:0 0 6px 0;">' + escapeHtml(kicker) + '</div>' +
    '<div style="font-size:20px;font-weight:700;color:#ffffff;line-height:1.3;">' + escapeHtml(title) + '</div></td></tr>' +
    '<tr><td style="padding:24px 26px;color:#334155;font-size:14px;line-height:1.5;">' + inner + '</td></tr>' +
    '<tr><td style="background-color:#f8fafc;padding:14px 26px;border-top:1px solid #e2e8f0;font-size:12px;color:#64748b;"><b style="color:' + BRAND.navy + ';">' + escapeHtml(company().name) + '</b>' + (company().tagline ? ' · ' + escapeHtml(company().tagline) : '') + ' · <a href="' + escapeHtml(company().website) + '" style="color:' + BRAND.slate + ';text-decoration:none;">' + escapeHtml(company().website.replace(/^https?:\/\//, '')) + '</a></td></tr>' +
    '</table></td></tr></table>';
}

function emailButton(href, label, color) {
  return '<table role="presentation" cellpadding="0" cellspacing="0"><tr><td style="background-color:' + color + ';border-radius:8px;"><a href="' + escapeHtml(href || '#') + '" style="display:inline-block;padding:12px 18px;color:#ffffff;text-decoration:none;font-weight:700;font-size:14px;">' + escapeHtml(label) + '</a></td></tr></table>';
}

function statCell(label, value) {
  return '<td style="padding:10px 12px;border-right:1px solid #e2e8f0;"><div style="font-size:11px;text-transform:uppercase;color:#64748b;font-weight:700;">' + escapeHtml(label) + '</div><div style="font-size:17px;font-weight:800;color:' + BRAND.navy + ';margin-top:2px;">' + escapeHtml(value) + '</div></td>';
}

// Problems go to the person who approves pages. With the builder they also go to this script's owner, who can fix them.
function notifyReviewer(subject, text) {
  let approver = '';
  try { approver = reviewer(); } catch (err) { /* the builder can't be reached, so this only goes to the owner */ }
  const owner = prop('BUILDER_URL') ? Session.getEffectiveUser().getEmail() : '';
  const to = [approver, owner].filter((email, i, all) => email && all.indexOf(email) === i).join(',');
  if (to) MailApp.sendEmail(to, subject, text);
}

/* =============================== HELPERS =============================== */

function prop(key) {
  return (PropertiesService.getScriptProperties().getProperty(key) || '').trim();
}

// Loads one request row and checks its private token.
function rowContext(sheetName, row, token) {
  const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(String(sheetName || ''));
  const r = Number(row || 0);
  if (!sheet || r < 2) throw new Error('Request not found');
  const data = getRowObject(sheet, r);
  if (!token || data['Approval Token'] !== token) throw new Error('Unauthorized');
  return { sheet: sheet, row: r, data: data };
}

function getApprovedTutors() {
  const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(TAB_TUTORS);
  if (!sheet || sheet.getLastRow() < 2) return [];
  return sheet.getRange(2, 1, sheet.getLastRow() - 1, 1).getValues().map((r) => String(r[0]).trim().toLowerCase()).filter(Boolean);
}

function ensureSheet(ss, name, headers) {
  let sheet = ss.getSheetByName(name);
  if (!sheet) {
    sheet = ss.insertSheet(name);
    sheet.getRange(1, 1, 1, headers.length).setValues([headers]).setFontWeight('bold');
    sheet.setFrozenRows(1);
  }
  return sheet;
}

function ensureColumns(sheet, names) {
  const lastCol = Math.max(sheet.getLastColumn(), 1);
  const headers = sheet.getRange(1, 1, 1, lastCol).getValues()[0].map(String);
  const out = {};
  let next = lastCol + (headers.join('') ? 1 : 0);
  names.forEach((name) => {
    let idx = headers.indexOf(name);
    if (idx === -1) {
      sheet.getRange(1, next).setValue(name).setFontWeight('bold');
      headers[next - 1] = name;
      idx = next - 1;
      next++;
    }
    out[name] = idx + 1;
  });
  return out;
}

function headerIndex(row) {
  const h = {};
  row.forEach((name, i) => { h[String(name).trim()] = i; });
  return h;
}

function getRowObject(sheet, row) {
  const lastCol = Math.max(sheet.getLastColumn(), 1);
  const headers = sheet.getRange(1, 1, 1, lastCol).getValues()[0];
  const values = sheet.getRange(row, 1, 1, lastCol).getValues()[0];
  const out = {};
  headers.forEach((hdr, i) => {
    const key = String(hdr || '').trim();
    if (key) out[key] = values[i] instanceof Date ? values[i].toISOString() : String(values[i] === null || values[i] === undefined ? '' : values[i]).trim();
  });
  return out;
}

function findRowBy(sheet, header, value) {
  if (!value || sheet.getLastRow() < 2) return 0;
  const h = headerIndex(sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0]);
  if (h[header] === undefined) return 0;
  const col = sheet.getRange(2, h[header] + 1, sheet.getLastRow() - 1, 1).getValues();
  for (let i = 0; i < col.length; i++) if (String(col[i][0]) === value) return i + 2;
  return 0;
}

// The choices, in their own order, that appear in a checkbox answer such as "SAT Math, ACT Science".
// No choice is part of another, so a plain text search is safe.
function pickedFrom(text, choices) {
  const s = String(text || '');
  return choices.filter((c) => s.indexOf(c) !== -1);
}

function getFirstVal(named, keys) {
  for (let i = 0; i < keys.length; i++) if (named[keys[i]] && named[keys[i]][0]) return String(named[keys[i]][0]).trim();
  return '';
}

function extractDriveFileUrls(named) {
  const urls = [];
  Object.keys(named).forEach((key) => {
    const val = (named[key] || []).join(', ');
    if (val.indexOf('drive.google.com') !== -1) val.split(',').forEach((part) => { if (part.indexOf('drive.google.com') !== -1) urls.push(part.trim()); });
  });
  return urls;
}

function extractDriveFileId(url) {
  const m = String(url).match(/[-\w]{25,}/);
  return m ? m[0] : null;
}

function randomId(n) {
  return Utilities.getUuid().replace(/-/g, '').slice(0, n).toLowerCase();
}

// "dillon" -> "Dillon"; the rest is left as typed (so "McKenzie" stays "McKenzie").
function capitalize(s) {
  const t = String(s || '').trim();
  return t ? t.charAt(0).toUpperCase() + t.slice(1) : '';
}

function slugify(name) {
  const s = String(name || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z]+/g, '').slice(0, 20);
  return s || 'student';
}

function escapeHtml(str) {
  return String(str === null || str === undefined ? '' : str).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

function jsonOut(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
