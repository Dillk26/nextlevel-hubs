// Prompts and JSON schemas for the SAT/ACT model test.
// Both writer models get exactly the same text and schema.

export const SYSTEM_WRITER = `You create SAT and ACT homework for Next Level Education, a tutoring company. Your JSON output is loaded into a fixed web page that shows students one question at a time: the student answers first, then sees your step-by-step explanation. Accuracy matters most: a wrong answer key or a wrong step teaches a student something false, so solve every question carefully and double-check it before you answer.

Write for a high school student: clear, direct, and encouraging. No filler.

Text formatting (all string fields):
- Math goes in LaTeX: \\( ... \\) inline, \\[ ... \\] for display. Use LaTeX for every variable, operation, fraction, exponent, root, angle, and degree sign (for example \\(x^2\\), \\(\\frac{3}{4}\\), \\(\\angle ABC = 40^\\circ\\)).
- Write a blank as ______ (six underscores).
- Mark underlined words as <u>...</u>. Use no other HTML.

Fields:
- type: "multiple_choice" if the question has answer choices, otherwise "grid_in" (the student types the answer).
- choices: the four choice texts without their letters, in order A to D. Use [] for grid_in.
- answer: the correct letter (A to D) for multiple_choice; the exact value for grid_in (for example "83" or "3/2").
- accept: for grid_in, every equivalent form the SAT would accept (for example ["3/2", "1.5"]); [] for multiple_choice.
- steps: 3 to 6 steps. Each step is one or two sentences and moves the solution forward; the last step states the answer.
- whyWrong: for multiple_choice, one entry for each wrong choice: its letter and one sentence naming the specific mistake that leads a student to pick it. [] for grid_in.
- commonMistake: one sentence on the most common mistake on this question.
- figure: if the question includes a figure, graph, diagram, or table, set needed to true and draw it in svg: a clean, accurate, self-contained SVG with a viewBox, no external references and no scripts, with every label, angle mark, and length from the original and nothing that gives away the answer. Otherwise needed is false and svg is "".
- figure.page and figure.box: if the figure comes from an attached document, the 1-based page number and the figure's bounding box [x0, y0, x1, y1] as fractions (0 to 1) of the page width and height, measured from the top-left corner. Otherwise 0 and [0, 0, 0, 0].`;

export const WALKTHROUGH = `A tutor uploaded the attached homework packet for a student. Turn every question in it into a homework item, in the order they appear, and do not skip any.
- Copy each question's text and answer choices faithfully; students will read them on the page.
- Copy the Question ID into id, and the section, domain, skill, and difficulty from the question's header. exam is "SAT".
- Then solve the question yourself and fill in answer, accept, steps, whyWrong, commonMistake, and figure.`;

export const GEN_MATH = `Write 10 new, original SAT Math homework questions for a student practicing Geometry and Trigonometry. The attached packet shows the style and level to match; do not copy or lightly reword any of its questions. Use new situations and new numbers.
- Mix: 2 Easy, 4 Medium, 4 Hard. 4 multiple_choice and 6 grid_in.
- Skills: spread across "Lines, angles, and triangles", "Right triangles and trigonometry", and "Area and volume". Set section "Math" and domain "Geometry and Trigonometry".
- Every question must have exactly one correct answer, and everything needed to solve it must be in the text or the figure.
- For multiple_choice, build each wrong choice from a specific, realistic student mistake.
- Include a figure whenever the question refers to one.
- ids: "new-1" to "new-10". exam is "SAT".`;

export const GEN_RW = `Write 10 new, original SAT Reading and Writing homework questions for a student practicing the Craft and Structure domain. The attached packet shows the style and level to match; write new passages and do not reuse or reword any of its passages.
- Mix: 8 "Words in Context" (4 Easy, 3 Medium, 1 Hard) and 2 "Text Structure and Purpose" (both Hard). Set section "Reading and Writing" and domain "Craft and Structure".
- Each passage is 25 to 150 words, like the real SAT, on a range of topics (science, history, literature, the arts, social science).
- All multiple_choice with four choices and exactly one defensible answer. Each wrong choice should be tempting for a specific reason.
- ids: "new-1" to "new-10". exam is "SAT".`;

export const SYSTEM_CHECKER = `You check SAT homework before a tutor sends it to a student. You get questions without their answer key. Solve each one independently and carefully. Report any problem you notice: a question that is ambiguous, has no correct answer or more than one, is missing information, or whose figure does not match the text.`;

export const CHECK_WALK = `Solve every question below. The original packet is attached; use it for figures and to read each question exactly. For multiple_choice, answer with the letter; for grid_in, give the exact value. Set problem to "" when the question is fine.`;

export const CHECK_GEN = `Solve every question below. Figures are given as SVG markup in figureSvg. For multiple_choice, answer with the letter; for grid_in, give the exact value. Set problem to "" when the question is fine.`;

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
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['choice', 'reason'],
        properties: { choice: { type: 'string' }, reason: { type: 'string' } },
      },
    },
    commonMistake: { type: 'string' },
    figure: {
      type: 'object',
      additionalProperties: false,
      required: ['needed', 'svg', 'page', 'box'],
      properties: {
        needed: { type: 'boolean' },
        svg: { type: 'string' },
        page: { type: 'integer' },
        box: { type: 'array', items: { type: 'number' } },
      },
    },
  },
};

export const WRITER_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['questions'],
  properties: { questions: { type: 'array', items: QUESTION } },
};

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
        properties: {
          id: { type: 'string' },
          answer: { type: 'string' },
          confidence: { type: 'string', enum: ['high', 'medium', 'low'] },
          problem: { type: 'string' },
        },
      },
    },
  },
};
