// What makes Claude's study guides look good: the design instructions (brief.md), pictures of pages with the right style
// (examples/), and a look at the finished page (look.md). scripts/build_hub.js uses this for study guides only.
import fs from 'node:fs';
import { callClaude } from '../../sat-act/lib/models.mjs';
import { canLook, lookAt } from '../../sat-act/lib/look.mjs';

const read = (name) => fs.readFileSync(new URL(name, import.meta.url));
const fill = (name, values) => read(name).toString('utf8').replace(/\{\{(\w+)\}\}/g, (_, key) => values[key]).trim();
const text = (words) => ({ type: 'text', text: words });
const picture = (jpeg) => ({ type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: jpeg.toString('base64') } });

const MOST_EDITS = 40000; // tokens, so that looking at a page costs $1.50 at most
const EDITS = {
  type: 'object',
  properties: { edits: { type: 'array', items: { type: 'object', properties: { find: { type: 'string' }, through: { type: 'string' }, replace: { type: 'string' } }, required: ['find', 'through', 'replace'], additionalProperties: false } } },
  required: ['edits'],
  additionalProperties: false,
};

// Screens of study hubs that Gemini made. The student in them is called Sam now.
export const styleExamples = () => JSON.parse(read('examples/examples.json')).flatMap(({ file, shows }, i) => [text(`Style example ${i + 1}: ${shows}`), picture(read(`examples/${file}`))]);

// company: { name, site, colors, logo } from companyLook() in build_hub.js
export function brief({ studentName, subjectInfo, features, extraNotes, company: { name, site, colors, logo } }) {
  const company = logo
    ? 'A bar with the company\'s logo is added above your page automatically, so don\'t draw a logo and don\'t repeat the company\'s name at the top. The bar scrolls away with the page. A sticky header below it is fine, but no position: fixed header, and no fixed height or overflow: hidden on html or body.'
    : `Put a small badge "${name.toUpperCase()}" in the header, in the company's colors (${colors}). Only the badge has these colors. The rest of the page has its own.`;
  return fill('brief.md', {
    student: studentName,
    subject: subjectInfo,
    features,
    notes: extraNotes ? `\n## Notes from the tutor\n\n${extraNotes}\n` : '',
    company: `${company} The last line of the page is "Built by ${name} • ${site}".`,
  });
}

/**
 * Claude can't see a page while it writes one. So a browser opens the finished page, and Claude gets pictures of its
 * screens and a list of what the browser found wrong. It answers with edits. They are kept if the page still works at
 * least as well as before. If something is still broken then, Claude gets that list once more, without pictures.
 *
 * correct(html) makes sure the page's code can run and returns { html, costUsd }.
 */
export async function polish(html, { studentName, subjectInfo, model, effort, correct }) {
  const total = { html, inputTokens: 0, outputAndThinkTokens: 0, costUsd: 0 };
  if (!canLook) {
    console.log("  -> There is no browser here, so Claude can't look at the page");
    return total;
  }
  const say = ({ screens, errors, faults }) => `${screens.length} screens, ${errors.length} things don't work, ${faults.length} don't look right`;
  try {
    let seen = await lookAt(html);
    console.log(`  -> Opened the page: ${say(seen)}`);
    for (let round = 1; round === 1 || (round === 2 && seen.errors.length); round++) {
      const list = (things) => things.map((thing) => `- ${thing}`).join('\n');
      const file = text(`Your file:\n\n${total.html}`);
      const content = round === 2
        ? [file, text(`This page still has mistakes. Our browser found:\n\n${list(seen.errors)}\n\nAnswer with the edits that correct them. "find" is copied exactly from the file and is in it only once, "replace" goes in its place, "through" stays empty.`)]
        : [
          ...styleExamples(),
          file,
          ...seen.pictures.flatMap(({ title, jpeg }) => [text(title), picture(jpeg)]),
          text(fill('look.md', {
            student: studentName,
            subject: subjectInfo,
            found: [
              seen.errors.length ? `Our browser found this. It has to be corrected:\n\n${list(seen.errors)}` : 'Our browser pressed the buttons and found no mistakes in the code.',
              seen.faults.length ? `It also measured this. A program can be wrong about such things, so look at the picture first:\n\n${list(seen.faults)}` : '',
            ].filter(Boolean).join('\n\n'),
          })),
        ];
      const res = await callClaude({ model, effort, messages: [{ role: 'user', content }], schema: EDITS, maxTokens: MOST_EDITS });
      total.inputTokens += res.inputTokens;
      total.outputAndThinkTokens += res.outputTokens;
      total.costUsd += res.costUsd;

      const { edited, made, missed } = applyEdits(total.html, ['end_turn', 'max_tokens'].includes(res.stop) ? readEdits(res.text) : []);
      console.log(`  -> Claude looked at it (${res.stop}, ${Math.round(res.seconds)}s, $${res.costUsd.toFixed(2)}) and changed ${made} places${missed ? `; ${missed} more weren't found in the file` : ''}`);
      if (!made) break;
      const next = await correct(edited);
      total.costUsd += next.costUsd;
      const after = await lookAt(next.html, { pictures: false });
      console.log(`  -> Opened it again: ${say(after)}`);
      if (after.errors.length > seen.errors.length || after.screens.length < seen.screens.length) {
        console.log('  -> That is worse than before, so the changes are not used');
        break;
      }
      total.html = next.html;
      seen = after;
    }
  } catch (err) {
    total.costUsd += err.costUsd || 0;
    console.log(`  -> Looking at the page didn't work (${err.message}). It stays as it was`);
  }
  return total;
}

// All edits, or the complete ones if the answer was cut off.
export function readEdits(json) {
  for (let end = json.length; end > 0; end = json.lastIndexOf('}', end - 1)) {
    try {
      return JSON.parse(end === json.length ? json : `${json.slice(0, end + 1)}]}`).edits;
    } catch { /* go back to the end of the edit before */ }
  }
  return [];
}

export function applyEdits(html, edits) {
  let [edited, made] = [html, 0];
  for (const { find, through, replace } of edits) {
    const start = find ? edited.indexOf(find) : -1;
    if (start === -1 || edited.indexOf(find, start + 1) !== -1) continue;
    let end = start + find.length;
    if (through) {
      const last = edited.indexOf(through, end);
      if (last === -1) continue;
      end = last + through.length;
    }
    edited = edited.slice(0, start) + replace + edited.slice(end);
    made++;
  }
  return { edited, made, missed: edits.length - made };
}
