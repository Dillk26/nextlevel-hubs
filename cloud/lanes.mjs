// The requests the builder accepts, the program that builds each one, and the folder its pages go in.
// The first two names are the ones the Google scripts already send. The third is the study guide script when its form is
// the subject tutoring one. The last is cloud/company.mjs asking for a sample page, which uses no AI and doesn't count
// as one of the company's pages.
//
// ai picks who writes a form's pages, whatever the request says. guide: true gives Gemini the instructions for study
// guides (scripts/guide/gemini.md) instead of the short ones. The SAT/ACT builder has its own AI settings.
export const LANES = new Map([
  ['build-sat-act-hw', { folder: 'hw', program: 'sat-act/worker.mjs' }],
  ['build-study-hub', { folder: 'drafts', program: 'scripts/build_hub.js', ai: { provider: 'gemini', guide: true } }],
  ['build-subject-hub', { folder: 'subjects', program: 'scripts/build_hub.js', ai: { provider: 'gemini' } }],
  ['sample', { folder: 'hw', program: 'cloud/sample.mjs', free: true }],
]);

// A page's address ending: lowercase letters, numbers and dashes (the same rule the SAT/ACT builder has).
export const SLUG = /^[a-z0-9-]{3,60}$/;
