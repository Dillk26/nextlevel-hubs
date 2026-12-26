// Study guides by Gemini. It writes the whole page itself, unlike Claude (guide.mjs). scripts/build_hub.js uses this.
import { applyEdits, bullets, fill, read, readEdits, styleExamples } from './ask.mjs';
import { aboutCompany } from './content.mjs';
import { canLook, lookAt } from '../../sat-act/lib/look.mjs';

const forGemini = ({ type, text, source }) => (type === 'text' ? { text } : { inline_data: { mime_type: source.media_type, data: source.data } });

// What Gemini gets: the style examples, the tutor's files, and the instructions in gemini.md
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

// The gray example in an answer box ("e.g. 4.50 L") was the right answer once, in all four problems of an exam.
export const hideExamples = (html) => html.replace(/(\bplaceholder["']?\s*[:=]\s*)(["'`])([^"'`\\\n$]+)\2/gi, (all, before, quote, gray) =>
  (/\be\.? ?g\b|\bex(ample)?\b|\bsuch as\b|^\W*\d/i.test(gray) ? `${before}${quote}Your answer${quote}` : all));

// Our own script that checks the answers (answers.js) goes in before the page's first script, if the page uses it.
export const withHub = (html) => (/\bhub\.(prepare|check)\b/.test(html) ? html.replace(/<script\b/i, (tag) => `<script>\n${read('answers.js')}</script>\n${tag}`) : html);

// Opens the page in a browser, goes to every screen on a laptop and a phone, and presses the buttons. If something
// doesn't work, Gemini gets the page and the list, once. Its correction is only used if more works than before.
export async function tryOut(written, ask) {
  const html = withHub(hideExamples(written));
  if (!canLook) return html;
  try {
    const { screens, errors, faults } = await lookAt(html, { pictures: false });
    console.log(`  -> Tried ${screens.length} screens in a browser: ${errors.length} things don't work${errors.length ? `:\n${bullets(errors)}` : ''}`);
    if (!errors.length) return html;
    const { text } = await ask(`This study app is one HTML file. A program opened it in a browser and pressed its buttons. This doesn't work:\n\n${bullets(errors)}\n\n` +
      `${faults.length ? `It also measured this. Correct it too, where that's simple:\n\n${bullets(faults)}\n\n` : ''}` +
      `List what to change so that everything works. "find" is copied exactly from the file and long enough to be in it only once; "replace" goes in its place. Change nothing else.\n\nTHE FILE:\n${html}`);
    const { edited, made } = applyEdits(html, readEdits(text));
    const after = made ? await lookAt(edited, { pictures: false }) : { errors, screens };
    const better = after.errors.length < errors.length && after.screens.length >= screens.length;
    console.log(`  -> After ${made} changes: ${after.errors.length} things don't work${better ? '' : '. That is no better, so the page stays as it was'}`);
    return better ? edited : html;
  } catch (err) {
    console.log(`  -> Trying the page didn't work (${err.message}). It stays as it was`);
    return html;
  }
}
