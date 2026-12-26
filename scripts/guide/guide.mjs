// Makes a study guide with Claude. A 20-page packet is far too much for one answer, so it's made in steps:
//
//   1. the plan        reads the uploads: the theme, the lessons, every question and every word (plan.md)
//   2. all at once     the screens: the design, the way through the app, the games (screens.md)
//                      new questions for the practice and the exam (practice.md)
//                      the drawings, by several artists who share the work (drawings.md)
//   3. a second look   nobody can see what they draw while they write it. So a browser shows each artist their drawings
//                      (look-drawings.md), and then the designer the finished app (look.md). They improve what they see.
//
// What every page needs is ready-made: page.js shows and checks the questions, runs the drawings and keeps the progress.
// examples/ has pictures of pages with the right style. scripts/build_hub.js uses this for study guides only.
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { claudeFileBlock } from '../../sat-act/lib/uploads.mjs';
import { canLook, lookAt } from '../../sat-act/lib/look.mjs';
import { assistant, fill, finished, gallery, read, styleExamples, text, whatItFound } from './ask.mjs';
import { aboutCompany, contentOf, drawingsOf, drawingsOfNew, lessonsOf, moreContent, outlineOf, placesOf } from './content.mjs';
import { drawAll } from './drawings.mjs';
import { findFonts, readPlan, readPractice, readablePage, usable } from './plan.mjs';

const MOST = { plan: 128000, practice: 64000, screens: 64000 }; // tokens in one answer, thinking included
const SCREENS_SHOWN = 14;

// extractPage(text) finds the page in an answer, correct(html) makes sure that its code can run. Both are in build_hub.js.
export async function makeGuide({ files, studentName, subjectInfo, features, extraNotes, company, model, effort, extractPage, correct }) {
  const uploads = files.flatMap((file) => {
    const block = claudeFileBlock(file);
    if (!block) throw new Error(`Claude can't read "${file.name}". Save it as a PDF or a JPG photo, then send the form again.`);
    return [text(`File ${file.n}: ${file.name}`), block];
  });
  const claude = assistant({ model, effort });
  const kept = keeper([model, effort, studentName, subjectInfo, features, extraNotes, company.name, ...files.map((file) => file.buffer)]);
  const corrected = (html) => correct(html).then((page) => { claude.bill.costUsd += page.costUsd; return page.html; }, (err) => { claude.bill.costUsd += err.costUsd || 0; throw err; });
  const about = { student: studentName, subject: subjectInfo, features, notes: extraNotes ? `\nThe tutor's notes: ${extraNotes}\n` : '' };

  try {
    const plan = readPlan(await kept('the plan', async () => usable('the plan', await claude.write('the plan', [...styleExamples(), ...uploads, text(fill('plan.md', about))], MOST.plan, 1), readPlan, claude))).data;
    const fonts = await findFonts(plan.fonts);
    const content = contentOf(plan, studentName);
    console.log(`  -> "${plan.name}": ${content.units.length} units, ${content.stops.length} stops, ${content.questions.length} questions, ${content.words.length} words, ${fonts.names}`);
    Object.assign(about, { name: plan.name, theme: plan.theme, style: plan.style });

    const page = (html, drawings) => putTogether(html, { content, fonts, drawings, ...readablePage(plan) });
    const guide = { claude, kept, correct: corrected, about, places: placesOf(plan, content), page: (drawings) => page('<!DOCTYPE html><html><head></head><body><script>hub.start(() => {})</script></body></html>', drawings) };
    const units = plan.units.length;

    const screens = kept('the screens', async () => {
      const tools = fill('screen-tools.md', { ...about, guide: outlineOf(content) });
      const answer = await claude.write('the screens', [...styleExamples(), text(fill('screens.md', { ...about, company: aboutCompany(company), tools }))], MOST.screens, 1);
      return corrected(extractPage(answer));
    });
    const newQuestions = async () => {
      const reader = (json) => readPractice(json, units);
      const task = fill('practice.md', { ...about, plan: lessonsOf(plan), perUnit: Math.max(4, Math.min(12, Math.round(40 / units))), sorts: Math.max(2, Math.min(5, units)) });
      const more = reader(await kept('the new questions', async () => usable('the new questions', await claude.write('the new questions', [text(task)], MOST.practice, 1), reader, claude))).data;
      Object.assign(content, moreContent(more));
      return drawAll(drawingsOfNew(more), 'drawings for the new questions', guide);
    };
    const [html, ...drawings] = await finished([screens, drawAll(drawingsOf(plan), 'drawings', guide), newQuestions()]);
    const finishedPage = await lookAgain(html, (it) => page(it, drawings.join('\n')), { claude, kept, about, corrected });
    kept.done();
    return { html: finishedPage, ...claude.bill };
  } catch (err) {
    console.log(`  -> $${claude.bill.costUsd.toFixed(2)} spent before it stopped`);
    if (kept.any) err.message += ' What was finished by then is kept for a few days: if you send the same form with the same files again, it goes on from there.';
    throw err;
  }
}

// The designer looks at the finished app and improves the screens. That's kept if the app still works at least as well as
// before. If something still doesn't work then, one more try without pictures.
async function lookAgain(first, page, { claude, kept, about, corrected }) {
  if (!canLook) {
    console.log("  -> There is no browser here, so Claude can't look at the page");
    return page(first);
  }
  const say = ({ screens, errors, faults }) => `${screens.length} screens, ${errors.length} things don't work, ${faults.length} may not look right`;
  let html = first;
  try {
    let seen = await lookAt(page(html), { most: SCREENS_SHOWN });
    console.log(`  -> Opened the page: ${say(seen)}`);
    for (let round = 1; round === 1 || (round === 2 && seen.errors.length); round++) {
      const step = `the screens, ${round === 1 ? 'second look' : 'last corrections'}`;
      const file = text(`Your file:\n\n${html}`);
      const better = await kept(step, async () => corrected(await claude.edit(step, round === 1
        ? [...styleExamples(), file, ...gallery(seen.pictures), text(fill('look.md', { ...about, found: whatItFound(seen.errors, seen.faults) }))]
        : [file, text(`${whatItFound(seen.errors, [])}\n\nAnswer with the edits that do it. "find" is copied exactly from the file and is in it only once, "replace" goes in its place, "through" stays empty.`)], html)));
      if (better === html) continue;
      const after = await lookAt(page(better), { pictures: false, most: SCREENS_SHOWN });
      console.log(`  -> Opened it again: ${say(after)}`);
      if (after.errors.length > seen.errors.length || after.screens.length < seen.screens.length) {
        console.log('  -> That is worse than before, so the changes are not used');
        break;
      }
      [html, seen] = [better, after];
    }
  } catch (err) {
    console.log(`  -> Looking at the page didn't work (${err.message}). It stays as it was`);
  }
  return page(html);
}

// Every finished step is kept in KEEP_DIR until the guide is done. If a build stops halfway and the same form is sent again,
// it goes on from there. "Same" means the same request, the same files, and the same version of this program.
function keeper(request) {
  if (!process.env.KEEP_DIR) return Object.assign((step, run) => run(), { done() {} });
  const own = fs.readdirSync(import.meta.dirname, { withFileTypes: true }).filter((entry) => entry.isFile()).map(({ name }) => name).sort();
  const hash = createHash('sha256');
  for (const part of [...request, ...own.map(read)]) hash.update(part ?? '').update('\0');
  const dir = path.join(process.env.KEEP_DIR, hash.digest('hex').slice(0, 20));
  const kept = async (step, run) => {
    const file = path.join(dir, `${step.replace(/[^a-z0-9]+/gi, '-')}.txt`);
    if (fs.existsSync(file)) console.log(`  -> ${step}: already there from the last try`);
    else {
      const answer = await run();
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(file, answer);
    }
    kept.any = true;
    return fs.readFileSync(file, 'utf8');
  };
  kept.done = () => fs.rmSync(dir, { recursive: true, force: true });
  return kept;
}

// The finished file. What the page needs goes right after <head>, before anything Claude wrote.
export function putTogether(html, { content, fonts, drawings, ink, page }) {
  const head = `<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
${fonts.link}
<style>:root { --text: ${fonts.text}; --display: ${fonts.display}; --ink: ${ink}; --page: ${page}; }
${read('page.css')}</style>
<script>const GUIDE = ${JSON.stringify(content).replace(/</g, '\\u003c')};
${read('page.js')}</script>
<script>${drawings}</script>
`;
  if (/<head\b[^>]*>/i.test(html)) return html.replace(/<head\b[^>]*>/i, (tag) => tag + head);
  return html.replace(/^\s*(?:<!doctype[^>]*>)?\s*(?:<html\b[^>]*>)?/i, (start) => `${start}<head>${head}</head>`);
}
