// Prompts and JSON schemas for the SAT/ACT builder. The writer only produces question data;
// the page itself comes from the fixed template.
import { sectionInfo, difficultyPlan } from './taxonomy.mjs';

export const SYSTEM_WRITER = `You create SAT and ACT homework for a tutoring company. Your JSON output is loaded into a fixed web page that shows students one question at a time: the student answers first, then sees your step-by-step explanation. Accuracy matters most: a wrong answer key or a wrong step teaches a student something false, so solve every question carefully and double-check it before you answer.

Write for a high school student: clear, direct, and encouraging. No filler.

Text formatting (all string fields):
- Math goes in LaTeX: \\( ... \\) inline, \\[ ... \\] for display. Use LaTeX for every variable, operation, fraction, exponent, root, angle, and degree sign (for example \\(x^2\\), \\(\\frac{3}{4}\\), \\(\\angle ABC = 40^\\circ\\)).
- Write a blank as ______ (six underscores).
- Mark underlined words as <u>...</u>. Use no other HTML.
- Separate a passage from its question with a blank line.

Fields:
- type: "multiple_choice" if the question has answer choices, otherwise "grid_in" (the student types the answer).
- choices: the choice texts without their letters, in order. Use [] for grid_in.
- answer: for multiple_choice, the letter of the correct choice by position: A for the first choice, B for the second, and so on (ACT choices labeled F, G, H, J, K are A, B, C, D, E). For grid_in, the exact value (for example "83" or "3/2").
- accept: for grid_in, every equivalent form the SAT would accept (for example ["3/2", "1.5"]); [] for multiple_choice.
- steps: 3 to 6 steps. Each step is one or two sentences and moves the solution forward; the last step states the answer.
- whyWrong: for multiple_choice, one entry for each wrong choice: its letter (by position, as in answer) and one sentence naming the specific mistake that leads a student to pick it. [] for grid_in.
- commonMistake: one sentence on the most common mistake on this question.
- figure: if the question includes a figure, graph, diagram, or table, set needed to true and draw it in svg: a clean, accurate, self-contained SVG with a viewBox, no external references and no scripts, with every label, angle mark, value, and length from the question and nothing that gives away the answer. Otherwise needed is false and svg is "".
- figure.page and figure.box: if the figure comes from an attached page, the 1-based page or image number and the figure's bounding box [x0, y0, x1, y1] as fractions (0 to 1) of its width and height, measured from the top-left corner. Otherwise 0 and [0, 0, 0, 0].`;

const QUESTION = {
  type: 'object',
  additionalProperties: false,
  required: ['id', 'exam', 'section', 'domain', 'skill', 'difficulty', 'type', 'stem', 'choices', 'answer', 'accept', 'steps', 'whyWrong', 'commonMistake', 'figure'],
  properties: {
    id: { type: 'string' },
    exam: { type: 'string', enum: ['SAT', 'ACT'] },
    section: { type: 'string' },
    domain: { type: 'string' },
    skill: { type: 'string' },
    difficulty: { type: 'string', enum: ['Easy', 'Medium', 'Hard'] },
    type: { type: 'string', enum: ['multiple_choice', 'grid_in'] },
    stem: { type: 'string' },
    choices: { type: 'array', items: { type: 'string' } },
    answer: { type: 'string' },
    accept: { type: 'array', items: { type: 'string' } },
    steps: { type: 'array', items: { type: 'string' } },
    whyWrong: {
      type: 'array',
      items: { type: 'object', additionalProperties: false, required: ['choice', 'reason'], properties: { choice: { type: 'string' }, reason: { type: 'string' } } },
    },
    commonMistake: { type: 'string' },
    figure: {
      type: 'object',
      additionalProperties: false,
      required: ['needed', 'svg', 'page', 'box'],
      properties: { needed: { type: 'boolean' }, svg: { type: 'string' }, page: { type: 'integer' }, box: { type: 'array', items: { type: 'number' } } },
    },
  },
};

// "inventory" comes first so the model commits to the full list before writing items;
// the builder compares the two to catch skipped questions.
export const WRITER_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['inventory', 'questions'],
  properties: { inventory: { type: 'array', items: { type: 'string' } }, questions: { type: 'array', items: QUESTION } },
};

function domainList(info) {
  return Object.entries(info.domains)
    .map(([domain, skills]) => (skills.length ? `${domain} (${skills.join('; ')})` : domain))
    .join(' | ');
}

// forNew: these questions are new, so instructions about which uploaded questions to use don't apply.
function notesLine(job, forNew = false) {
  const notes = String(job.aiNotes || '').trim();
  if (!notes) return '';
  return forNew
    ? `\nTutor's instructions (follow what applies to writing new questions; ignore anything about which uploaded questions or pages to use): ${notes}`
    : `\nTutor's instructions (follow them unless they conflict with the rules above): ${notes}`;
}

// A photo taken at an angle tilts a graph's grid lines; reading straight across the picture then gives a wrong value.
// Levelling the photo first (tools/straighten.py) is what prevents that. This reminder was in every test too, but on its
// own it doesn't: bench/photos/README.md.
const ALONG_THE_GRID = 'A page may have been photographed at an angle or lie curved, so read a graph along its printed grid lines and tick marks, never straight across the picture.';

// job.sections: the request's sections ([{ name }]); the older job.sectionName still works.
export function walkthroughPrompt(job) {
  const names = Array.isArray(job.sections) && job.sections.length ? job.sections.map((s) => s.name) : [job.sectionName];
  const infos = names.map((n) => sectionInfo(n)).filter(Boolean);
  let sectionText;
  if (infos.length <= 1) {
    const info = infos[0] || { exam: job.exam || 'SAT', section: job.sectionName || '', domains: {} };
    sectionText = `- exam is "${info.exam}" and section is "${info.section}". Take domain, skill, and difficulty from a question's header if it shows them; otherwise choose the closest from: ${domainList(info) || 'the official section topics'}.`;
  } else {
    sectionText = `- The pages can include questions from any of these sections. Set each question's exam and section to the one it belongs to. Take domain, skill, and difficulty from a question's header if it shows them; otherwise choose the closest from that section's list:
${infos.map((info) => `  - exam "${info.exam}", section "${info.section}": ${domainList(info)}`).join('\n')}`;
  }
  return `A tutor uploaded the attached homework pages for a student. Turn every question on them into a homework item.
First, in "inventory", list the label of every question you can see, in order: its printed number or Question ID (for example "12" or "6d99b141"). Include every question, even one that is partly hard to read. If the tutor's instructions below say which questions to use (for example, certain pages, a section, a passage, or question numbers) or that an upload is an answer key, follow them: list and write only the questions they ask for, and use an answer key only to confirm answers. Every label must be unique: if numbers repeat (for example, two modules that both start at 1), add the section or module, like "Math 1" and "Reading 1".
Then write exactly one item in "questions" for each inventory entry, in the same order, with id set to that label.
- Copy each question's text and answer choices faithfully; the student reads them on the page.
- The student sees one item at a time, so each item must stand on its own. When questions share a passage, table, or graph, put the passage text first (for an English test, the paragraph with the underlined part; otherwise the whole passage), then a blank line, then the question. Redraw any table or graph the question needs as that item's figure. ${ALONG_THE_GRID}
${sectionText}
- Then solve each question yourself and fill in answer, accept, steps, whyWrong, commonMistake, and figure.${notesLine(job)}`;
}

export function generatePrompt(job) {
  const info = sectionInfo(job.sectionName);
  if (!info) throw new Error(`Unknown section "${job.sectionName}".`);
  const n = Math.max(1, Math.min(30, Number(job.count) || 10));
  const plan = difficultyPlan(job.difficulty, n);
  const planText = Object.entries(plan).filter(([, k]) => k > 0).map(([d, k]) => `${k} ${d}`).join(', ');
  const topics = (job.domains || []).filter((d) => info.domains[d]);
  const topicText = topics.length ? `Cover these domains, spread evenly: ${topics.join(', ')}.` : 'Cover the whole section, spread across its domains.';
  const skillsText = String(job.skills || '').trim() ? ` Focus on: ${String(job.skills).trim()}.` : '';
  const typeText = info.gridIn
    ? 'About a third should be grid_in (student types the answer); the rest multiple_choice with four choices.'
    : 'All multiple_choice with four choices.';
  return `Write ${n} new, original ${info.exam} ${info.section} practice questions for a student's homework.
${topicText}${skillsText}
Difficulty: ${planText}. Order them from easiest to hardest.
${typeText}
Use these exact domain and skill names: ${domainList(info)}.
Rules:
- Match the real ${info.exam} in style, wording, and difficulty. Hard means most strong students find it challenging, not that it needs a long computation.
- Every question must have exactly one correct answer, and everything needed to solve it must be in the text or the figure. Double-check every answer.
- For multiple_choice, build each wrong choice from a specific, realistic student mistake.
- Every figure must match its text exactly: labels, values, and plotted points.
- Use varied, realistic contexts. Write every passage, table, and data set yourself: do not quote or closely paraphrase published articles, books, or test questions.
- Set exam "${info.exam}" and section "${info.section}". In "inventory" list "q1" to "q${n}"; use those as the ids.${notesLine(job, true)}`;
}

export function missingPrompt(labels) {
  return `You listed these questions in your inventory but did not write items for them: ${labels.join(', ')}.
Write items for exactly those questions now. In "inventory" list only those labels, and use them as the ids.`;
}

export function morePrompt(count, nextIndex, existing) {
  return `Write ${count} more questions with the same requirements, using ids "q${nextIndex}" onward (list them in "inventory").
They must be different from these questions already written:
${existing.map((q) => `- ${String(q.stem).slice(0, 140)}`).join('\n')}`;
}

export function repairPrompt(problems) {
  return `Your previous answer had these problems:
${problems.map((p) => `- ${p}`).join('\n')}
Return the complete corrected JSON with every item, fixing only what is needed.`;
}

// ---------------------------------------------------------------- checker

export const SYSTEM_CHECKER = `You check SAT and ACT homework before a tutor sends it to a student. You get questions without their answer key. Solve each one independently and carefully. Report any problem you notice: a question that is ambiguous, has no correct answer or more than one, is missing information, or whose figure does not match the text.`;

// The checker isn't shown the writer's drawings here: it would take a misread value from them. CHECK_DRAWINGS compares those.
export const CHECK_WALK = `Solve every question below. The original pages are attached; read each question exactly, and every graph, table, and figure, from them. ${ALONG_THE_GRID} For multiple_choice, answer with the letter of the choice by position (A, B, C, D, or E, in the order the choices are listed below); for grid_in, give the exact value. Set problem to "" when the question is fine.`;

export const CHECK_GEN = `Solve every question below. Figures are given as SVG markup in figureSvg. For multiple_choice, answer with the letter of the choice by position (A, B, C, D, or E, in the order the choices are listed below); for grid_in, give the exact value. Set problem to "" when the question is fine.`;

export const CHECK_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['answers'],
  properties: {
    answers: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['id', 'answer', 'confidence', 'problem'],
        properties: { id: { type: 'string' }, answer: { type: 'string' }, confidence: { type: 'string', enum: ['high', 'medium', 'low'] }, problem: { type: 'string' } },
      },
    },
  },
};

export const SYSTEM_DRAWINGS = `You compare redrawn graphs, tables, and diagrams with the homework pages they were copied from, before a student uses them.`;

export const CHECK_DRAWINGS = `The attached pages are the originals. Each drawing below, as SVG markup, is a copy of a figure on them; usedBy lists the questions it belongs to. For each drawing:
1. original: find the figure on the pages and note what a student would read from it. For a graph: the axis labels and ranges, every marked point or bar, and where each line starts and ends. For a table: every cell. For a diagram: every label, length, and angle. ${ALONG_THE_GRID}
2. drawing: note the same things as the drawing shows them. Work out plotted values from the coordinates of the points and of the axis ticks.
3. problem: if a student would read a different value, label, or shape from the drawing, say so in one short sentence with both values, like "The line ends at 0.76 m, but at 0.85 m on the original page." Otherwise "". Ignore style, size, fonts, and differences smaller than a quarter of a grid step.`;

export const DRAWINGS_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['drawings'],
  properties: {
    drawings: {
      type: 'array',
      items: { type: 'object', additionalProperties: false, required: ['id', 'original', 'drawing', 'problem'], properties: { id: { type: 'string' }, original: { type: 'string' }, drawing: { type: 'string' }, problem: { type: 'string' } } },
    },
  },
};
