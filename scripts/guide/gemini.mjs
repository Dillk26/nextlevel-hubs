// What Gemini gets for a study guide: the style examples, the tutor's files, and the instructions in gemini.md. It writes
// the whole page itself, unlike Claude (guide.mjs). scripts/build_hub.js sends it.
import { fill, styleExamples } from './ask.mjs';
import { aboutCompany } from './content.mjs';

const forGemini = ({ type, text, source }) => (type === 'text' ? { text } : { inline_data: { mime_type: source.media_type, data: source.data } });

export const guideRequest = ({ uploads, studentName, subjectInfo, features, extraNotes, company }) => [
  ...styleExamples().map(forGemini),
  ...uploads.flatMap(({ name, part }, i) => [{ text: `File ${i + 1}: ${name}` }, part]),
  { text: fill('gemini.md', {
    student: studentName,
    subject: subjectInfo,
    features,
    notes: extraNotes ? `\nThe tutor's notes: ${extraNotes}\n` : '',
    company: aboutCompany(company),
  }) },
];
