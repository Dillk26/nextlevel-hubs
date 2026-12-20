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

export const SYSTEM_CHECKER = `You check SAT and ACT homework before a tutor sends it to a student. You get questions without their answer key. Solve each one independently and carefully. Report any problem you notice: a question that is ambiguous, has no correct answer or more than one, is missing information, or whose figure does not match the text.`;

export const CHECK_WALK = `Solve every question below. The original packet is attached; use it for figures and to read each question exactly. For multiple_choice, answer with the letter of the choice by position: A for the first choice, B for the second, C for the third, D for the fourth (on the ACT, F to J count as A to D); for grid_in, give the exact value. Set problem to "" when the question is fine.`;

export const CHECK_GEN = `Solve every question below. Figures are given as SVG markup in figureSvg. For multiple_choice, answer with the letter of the choice by position: A for the first choice, B for the second, C for the third, D for the fourth (on the ACT, F to J count as A to D); for grid_in, give the exact value. Set problem to "" when the question is fine.`;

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

// ---------- sample sets for the showcase page (no packet attached) ----------
export const SHOW_SAT_MATH = `Write 8 new, original Digital SAT Math practice questions that together show the range of the test, from easy to hard. Write them in exactly this order, one per slot:
1. Algebra · "Linear equations in one variable" · Easy · multiple_choice
2. Algebra · "Systems of two linear equations in two variables" · Medium · grid_in
3. Advanced Math · "Equivalent expressions" · Medium · multiple_choice
4. Advanced Math · "Nonlinear functions" · Hard · grid_in
5. Problem-Solving and Data Analysis · "Percentages" · Easy · multiple_choice
6. Problem-Solving and Data Analysis · "Two-variable data: Models and scatterplots" · Hard · multiple_choice, with the scatterplot drawn as the figure
7. Geometry and Trigonometry · "Right triangles and trigonometry" · Medium · multiple_choice, with a figure
8. Geometry and Trigonometry · "Circles" · Hard · grid_in
Rules:
- Set domain and skill to the names above, section "Math", exam "SAT", and ids "sm-1" to "sm-8".
- Match the real Digital SAT in style, wording, and difficulty. Hard means most strong students find it challenging, not that it needs a long computation.
- Every question must have exactly one correct answer, and everything needed to solve it must be in the text or the figure. Double-check every answer.
- For multiple_choice, build each wrong choice from a specific, realistic student mistake.
- Every figure must match its text exactly: labels, values, and plotted points.`;

export const SHOW_SAT_RW = `Write 8 new, original Digital SAT Reading and Writing practice questions that together show the range of the test, from easy to hard. Write them in exactly this order, one per slot:
1. Information and Ideas · "Central Ideas and Details" · Easy
2. Information and Ideas · "Command of Evidence" · Hard: the text makes a claim about a small data table, drawn as the figure, and the question asks which choice uses data from the table to complete or support the claim
3. Craft and Structure · "Words in Context" · Medium
4. Craft and Structure · "Cross-Text Connections" · Hard: two short texts labeled Text 1 and Text 2, 40 to 90 words each
5. Expression of Ideas · "Transitions" · Easy
6. Expression of Ideas · "Rhetorical Synthesis" · Medium: a student's notes as bullet points (one per line, each starting with "• ") and a question asking which choice most effectively uses the notes to accomplish a stated goal
7. Standard English Conventions · "Boundaries" · Medium
8. Standard English Conventions · "Form, Structure, and Sense" · Hard
Rules:
- All multiple_choice with four choices and exactly one defensible answer. Each wrong choice should be tempting for a specific reason.
- Passages are 25 to 150 words, like the real SAT, on varied topics (science, history, literature, the arts, social science). Put a blank line between the passage and the question.
- Set domain and skill to the names above, section "Reading and Writing", exam "SAT", and ids "srw-1" to "srw-8".`;

export const SHOW_ACT = `Write 6 new, original ACT practice questions that show the range of the test, from easy to hard. Write them in exactly this order, one per slot:
1. English · "Conventions of Standard English" · Easy: a sentence from a short passage with the tested portion underlined (<u>...</u>); choice A is "NO CHANGE"
2. English · "Production of Writing" · Medium: a 3 to 5 sentence passage and a question about adding, deleting, or placing a sentence
3. Math · "Algebra" · Medium
4. Math · "Geometry" · Hard, with a figure
5. Science · "Interpretation of Data" · Medium: describe a short experiment and show its results as a data table or graph in the figure
6. Science · "Scientific Investigation" · Hard: describe an experiment's design and ask about its method, its controls, or what a change would show
Rules:
- All multiple_choice with four choices, exactly one correct answer, and wrong choices built from realistic mistakes.
- Match the real ACT in style and wording. Set exam "ACT", section to "English", "Math", or "Science", domain to the section name, skill to the names above, and ids "act-1" to "act-6".
- Every figure must match its text exactly.`;

// ---------- ACT Science (run 5) ----------
// Official questions: the Science section of ACT Practice Test 2 (pages 36-49 only; the answer key is never sent).
// Passage II (questions 6-11) is left out: ACT marks those questions "Not Scored" (field test).
const WALK_SCIENCE = (passages) => `A tutor uploaded the Science section of an official ACT practice test for a student. Turn every question that belongs to ${passages} into a homework item, in the order they appear, and do not skip any. Leave out the questions for every other passage.
- Copy each question's text and answer choices faithfully. Each item must stand on its own: start the question text with the parts of the passage it needs (the setup, and the study, experiment, or student explanation it asks about), and draw any table or graph it relies on as the figure, with the same labels, units, and values.
- id: the question number as printed (for example "14"). exam "ACT", section "Science", domain: the ACT Science reporting category that fits best ("Interpretation of Data", "Scientific Investigation", or "Evaluation of Models, Inferences, and Experimental Results"), skill: a few words on what the question asks, difficulty: your estimate.
- ACT answer choices are lettered A to D or F to J. Give answer as the letter of the choice by position: A for the first choice, B for the second, C for the third, D for the fourth (so F = A, G = B, H = C, J = D). Use the same position letters in whyWrong.
- Then solve the question yourself and fill in answer, accept, steps, whyWrong, commonMistake, and figure.`;
export const WALK_SCIENCE_A = WALK_SCIENCE('Passage I and Passage III');
export const WALK_SCIENCE_B = WALK_SCIENCE('Passage IV and Passage V');
export const WALK_SCIENCE_C = WALK_SCIENCE('Passage VI and Passage VII');

export const SHOW_ACT_SCIENCE = `Write 6 new, original ACT Science practice questions that show the range of the Science test, from easy to hard. Each question comes with its own short passage, like a one-question version of an ACT Science passage. Write them in exactly this order, one per slot:
1. Interpretation of Data · "Reading a data table" · Easy: a short experiment summary and a data table, drawn as the figure; the question asks for a value or a trend read from the table
2. Interpretation of Data · "Interpolating from a graph" · Medium: a line graph of results, drawn as the figure; the question asks for a value between or just beyond the plotted points
3. Scientific Investigation · "Experimental design" · Medium: a research summary of one experiment; the question asks which variable was held constant, which was changed on purpose, or why a step was included
4. Scientific Investigation · "Comparing experiments" · Hard: two related experiments with their results in a table or graph, drawn as the figure; the question asks what a new trial would show or which change would test a stated hypothesis
5. Evaluation of Models, Inferences, and Experimental Results · "Conflicting viewpoints" · Medium: two students (Student 1 and Student 2) explain the same observation differently; the question asks which new finding would support one of them
6. Evaluation of Models, Inferences, and Experimental Results · "Do the results support a hypothesis?" · Hard: results in a table or graph, drawn as the figure, and four choices in the form "Yes, because ...", "Yes, because ...", "No, because ...", "No, because ..."
Rules:
- All multiple_choice with four choices, exactly one correct answer, and wrong choices built from realistic mistakes. Write the choices in order and give answer as the letter by position (A to D).
- Write every passage, table, and data set yourself, on varied topics (biology, chemistry, physics, earth and space science). Passages are 80 to 200 words. Every number the question needs must be in the passage or the figure, and the figure must match the passage exactly: labels, units, and values.
- Match the real ACT Science test in style and wording. Set exam "ACT", section "Science", domain and skill to the names above, and ids "sci-1" to "sci-6".`;
