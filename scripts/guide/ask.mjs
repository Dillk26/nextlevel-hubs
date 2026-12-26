// Claude, for the steps of a study guide: the instructions in this folder, and one assistant for all steps, which keeps
// the bill.
import fs from 'node:fs';
import { callClaude } from '../../sat-act/lib/models.mjs';

export const read = (name) => fs.readFileSync(new URL(name, import.meta.url));
export const text = (words) => ({ type: 'text', text: words });
export const picture = (jpeg) => ({ type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: jpeg.toString('base64') } });
export const bullets = (things) => things.map((thing) => `- ${thing}`).join('\n');

// One of the .md files, with its {{gaps}} filled in
export const fill = (name, values) => read(name).toString('utf8').replace(/\{\{(\w+)\}\}/g, (_, key) => {
  if (values[key] === undefined) throw new Error(`${name} needs "${key}"`);
  return values[key];
}).trim();

// Screens of study hubs that Gemini made. The student in them is called Sam now.
export const styleExamples = () => JSON.parse(read('examples/examples.json')).flatMap(({ file, shows }, i) => [text(`Style example ${i + 1}: ${shows}`), picture(read(`examples/${file}`))]);

// What a browser found when it opened the page, and its pictures
export const whatItFound = (errors, faults) => [
  errors.length ? `Our browser found this. It has to be corrected:\n\n${bullets(errors)}` : 'Our browser tried everything and found no mistakes in the code.',
  faults.length ? `It also measured this. A program can be wrong about such things, so look at the picture first:\n\n${bullets(faults)}` : '',
].filter(Boolean).join('\n\n');
export const gallery = (pictures) => pictures.flatMap(({ title, jpeg }) => [text(title), picture(jpeg)]);

// Waits for all of them, also if one fails: what the others made is kept for the next try.
export async function finished(promises) {
  const results = await Promise.allSettled(promises);
  const failed = results.find(({ status }) => status === 'rejected');
  if (failed) throw failed.reason;
  return results.map(({ value }) => value);
}

const GO_ON = 'Your answer was cut off. Go on with the exact next character after its end. Repeat nothing, and write nothing before it.';
const MOST_EDITS = 40000; // tokens
const MOST_USD = 15; // for one guide. After that nothing new is started. A big one costs about half of it
const WAITS = (process.env.CLAUDE_WAITS || '30,60,120,240').split(',').map(Number); // seconds, while Claude is too busy
const EDITS = {
  type: 'object',
  properties: { edits: { type: 'array', items: { type: 'object', properties: { find: { type: 'string' }, through: { type: 'string' }, replace: { type: 'string' } }, required: ['find', 'through', 'replace'], additionalProperties: false } } },
  required: ['edits'],
  additionalProperties: false,
};

// An answer came, but there is nothing in it. Asking again would only cost more.
const useless = (message) => Object.assign(new Error(message), { useless: true });

export function assistant({ model, effort }) {
  const bill = { modelUsed: `${model} (${effort})`, inputTokens: 0, outputAndThinkTokens: 0, costUsd: 0 };

  // Waits while Claude is too busy, which costs nothing. An answer that got lost on the way may be charged, so Claude is
  // asked only once more after that.
  async function call(who, request) {
    if (bill.costUsd >= MOST_USD) throw new Error(`This study guide has cost $${bill.costUsd.toFixed(2)} so far, so nothing more was asked of Claude.`);
    let [res, lost, waited] = [null, 0, 0];
    while (!res) {
      try {
        res = await callClaude({ model, effort, ...request });
      } catch (err) {
        if (err.lost) {
          if (lost++) throw new Error(`Claude didn't answer, twice (${err.message}).`);
          console.log(`  -> ${who}: Claude didn't answer (${err.message}); asking once more`);
        } else if (err.status === 429 || err.status >= 500) {
          if (waited === WAITS.length) throw new Error(`Claude is too busy right now (HTTP ${err.status}). Send the form again later.`);
          console.log(`  -> ${who}: Claude is too busy (HTTP ${err.status}); asking again in ${WAITS[waited]}s`);
          await new Promise((r) => { setTimeout(r, WAITS[waited++] * 1000); });
        } else throw err;
      }
    }
    bill.modelUsed = `${res.model} (${effort})`;
    bill.inputTokens += res.inputTokens;
    bill.outputAndThinkTokens += res.outputTokens;
    bill.costUsd += res.costUsd;
    console.log(`  -> ${who}: ${res.text.length} characters (${res.stop}), ${res.thinkingTokens} of ${res.outputTokens} tokens were thinking, ${Math.round(res.seconds)}s, $${res.costUsd.toFixed(2)}`);
    if (res.stop === 'refusal') throw useless("Claude's safety filter stopped this page. Check the notes and the uploaded files, then send the form again.");
    return res;
  }

  // The text of the answer. If it's too long for one answer, it goes on in up to `more` others. Claude's earlier answer
  // goes back exactly as it came: Claude refuses a conversation that was changed.
  async function write(who, content, maxTokens, more = 0) {
    const messages = [{ role: 'user', content }];
    for (let all = '', part = 0; ; part++) {
      const res = await call(who, { messages, maxTokens });
      if (!res.text) throw useless(`Claude thought about this page but didn't write it (${res.stop}). Send the form again, or ask for less in one page.`);
      all += res.text;
      if (res.stop !== 'max_tokens' || part === more) return all;
      messages.push({ role: 'assistant', content: res.assistantContent }, { role: 'user', content: GO_ON });
    }
  }

  // Changes a file: Claude lists what to replace, which costs far less than writing it again.
  async function edit(who, content, file) {
    const res = await call(who, { messages: [{ role: 'user', content }], schema: EDITS, maxTokens: MOST_EDITS });
    const { edited, made, missed } = applyEdits(file, ['end_turn', 'max_tokens'].includes(res.stop) ? readEdits(res.text) : []);
    console.log(`  -> ${who}: ${made} places changed${missed ? `; ${missed} more weren't found` : ''}`);
    return edited;
  }

  return { bill, write, edit };
}

// A list from an answer in JSON: all of it, or what is complete if the answer was cut off. Nothing if there is no such list.
export function readList(json, name) {
  for (let end = json.length; end > 0; end = json.lastIndexOf('}', end - 1)) {
    try {
      const list = JSON.parse(end === json.length ? json : `${json.slice(0, end + 1)}]}`)[name];
      return Array.isArray(list) ? list : undefined;
    } catch { /* go back to the end of the entry before */ }
  }
  return undefined;
}
export const readEdits = (json) => readList(json, 'edits') || [];

export function applyEdits(file, edits) {
  let [edited, made] = [file, 0];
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
