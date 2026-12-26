// The check of what the drawings say (scripts/guide/facts.mjs) on finished study guides, with real AI calls. Runs on GitHub
// (bench-drawings.yml), never on main.
//
//   node run.mjs <results folder>
//
// run-request.json says what to run:
//   guides      the pages, by name, as paths from this folder. They are checked in this order
//   budgetUsd   the limit for all of them together, held by the builder's own guard (openGemini in scripts/build_hub.js)
//
// Every question and answer is kept. The results are public, so the key is taken out of them.
import fs from 'node:fs';
import path from 'node:path';

const here = import.meta.dirname;
const out = path.resolve(process.argv[2]);
const { guides, budgetUsd } = JSON.parse(fs.readFileSync(process.env.RUN_REQUEST || path.join(here, 'run-request.json'), 'utf8'));
process.env.GEMINI_MOST_USD = String(budgetUsd);
const { openGemini } = (await import('../../scripts/build_hub.js')).default;
const { checkFacts } = await import('../../scripts/guide/facts.mjs');
const { lookAt } = await import('../../sat-act/lib/look.mjs');
const { request } = await import('../study-guide/packet.mjs');

const gemini = openGemini();
const noKey = (text) => text.split(gemini.apiKey).join('(key)');
const say = console.log;
let log = '';
console.log = (...words) => { log += `${words.join(' ')}\n`; say(...words); };

const results = {};
for (const [name, file] of Object.entries(guides)) {
  console.log(`--- ${name}`);
  const folder = path.join(out, name);
  fs.mkdirSync(folder, { recursive: true });
  const save = (as, text) => fs.writeFileSync(path.join(folder, as), noKey(text));
  const [html, started, asked] = [fs.readFileSync(path.resolve(here, file), 'utf8'), Date.now(), []];
  const ask = async (text, schema, most) => {
    const before = gemini.bill.costUsd;
    save(`question-${asked.length + 1}.txt`, text);
    const answer = await gemini.ask([{ role: 'user', parts: [{ text }] }], { thinkingLevel: 'MEDIUM', schema, most });
    asked.push({ costUsd: gemini.bill.costUsd - before, seconds: answer.seconds, inputTokens: answer.inputTokens, thinkTokens: answer.thinkTokens, outputAndThinkTokens: answer.outputAndThinkTokens });
    save(`answer-${asked.length}.json`, answer.text);
    return answer;
  };
  const { errors } = await lookAt(html, { pictures: false });
  const { html: after, note } = await checkFacts({ html, errors }, request.subjectInfo, ask);
  if (after !== html) save('guide.html', after);
  results[name] = { note, corrected: after !== html, seconds: Math.round((Date.now() - started) / 1000), asked };
  console.log(note);
  fs.writeFileSync(path.join(out, 'results.json'), noKey(JSON.stringify({ spentUsd: gemini.bill.costUsd, budgetUsd, guides: results }, null, 2)));
  fs.writeFileSync(path.join(out, 'log.txt'), noKey(log));
}
