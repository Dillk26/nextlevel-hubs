// The requests the builder accepts, the program that builds each one, and the folder its pages go in.
// The first two names are the ones the Google scripts already send. The last is cloud/company.mjs asking for a sample
// page, which uses no AI and doesn't count as one of the company's pages.
export const LANES = new Map([
  ['build-sat-act-hw', { folder: 'hw', program: 'sat-act/worker.mjs' }],
  ['build-study-hub', { folder: 'drafts', program: 'scripts/build_hub.js' }],
  ['sample', { folder: 'hw', program: 'cloud/sample.mjs', free: true }],
]);

// A page's address ending: lowercase letters, numbers and dashes (the same rule the SAT/ACT builder has).
export const SLUG = /^[a-z0-9-]{3,60}$/;
