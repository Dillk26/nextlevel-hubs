// SAT and ACT sections, domains and skills used to steer question writing and to tag the question bank.
// SAT names follow the College Board's question bank; ACT names are at the reporting-category level.
export const SECTIONS = {
  'SAT Math': {
    exam: 'SAT',
    section: 'Math',
    gridIn: true,
    domains: {
      Algebra: ['Linear equations in one variable', 'Linear functions', 'Linear equations in two variables', 'Systems of two linear equations in two variables', 'Linear inequalities in one or two variables'],
      'Advanced Math': ['Nonlinear functions', 'Nonlinear equations in one variable and systems of equations in two variables', 'Equivalent expressions'],
      'Problem-Solving and Data Analysis': ['Ratios, rates, proportional relationships, and units', 'Percentages', 'One-variable data: Distributions and measures of center and spread', 'Two-variable data: Models and scatterplots', 'Probability and conditional probability', 'Inference from sample statistics and margin of error', 'Evaluating statistical claims: Observational studies and experiments'],
      'Geometry and Trigonometry': ['Area and volume', 'Lines, angles, and triangles', 'Right triangles and trigonometry', 'Circles'],
    },
  },
  'SAT Reading and Writing': {
    exam: 'SAT',
    section: 'Reading and Writing',
    domains: {
      'Information and Ideas': ['Central Ideas and Details', 'Command of Evidence', 'Inferences'],
      'Craft and Structure': ['Words in Context', 'Text Structure and Purpose', 'Cross-Text Connections'],
      'Expression of Ideas': ['Rhetorical Synthesis', 'Transitions'],
      'Standard English Conventions': ['Boundaries', 'Form, Structure, and Sense'],
    },
  },
  'ACT English': {
    exam: 'ACT',
    section: 'English',
    domains: {
      'Production of Writing': ['Topic development', 'Organization, unity, and cohesion'],
      'Knowledge of Language': ['Word choice and concision', 'Style and tone'],
      'Conventions of Standard English': ['Sentence structure and formation', 'Punctuation', 'Usage'],
    },
  },
  'ACT Math': {
    exam: 'ACT',
    section: 'Math',
    domains: {
      'Number and Quantity': [],
      Algebra: [],
      Functions: [],
      Geometry: [],
      'Statistics and Probability': [],
      'Integrating Essential Skills': [],
      Modeling: [],
    },
  },
  'ACT Reading': {
    exam: 'ACT',
    section: 'Reading',
    domains: { 'Key Ideas and Details': [], 'Craft and Structure': [], 'Integration of Knowledge and Ideas': [] },
  },
  'ACT Science': {
    exam: 'ACT',
    section: 'Science',
    domains: { 'Interpretation of Data': [], 'Scientific Investigation': [], 'Evaluation of Models, Inferences, and Experimental Results': [] },
  },
};

export function sectionInfo(name) {
  return SECTIONS[name] || Object.values(SECTIONS).find((s) => `${s.exam} ${s.section}` === name) || null;
}

// "Mixed" spreads questions over easy, medium and hard; a single level keeps them all there.
export function difficultyPlan(level, count) {
  const n = Math.max(1, Math.min(30, Number(count) || 10));
  if (/easy/i.test(level)) return { Easy: n };
  if (/medium/i.test(level)) return { Medium: n };
  if (/hard/i.test(level)) return { Hard: n };
  const easy = Math.round(n * 0.3);
  const hard = Math.round(n * 0.3);
  return { Easy: easy, Medium: n - easy - hard, Hard: hard };
}
