#!/usr/bin/env node
// The companies on the TEST builder. Run it in Google Cloud Shell after cloud/setup.sh; the steps are in cloud/README.md.
//
//   node cloud/company.mjs                               lists them, with this month's pages and AI cost
//   node cloud/company.mjs bright-path                   adds Bright Path or changes its settings, and shows its key
//   node cloud/company.mjs bright-path --new-key         gives it a new key and switches the old one off
//   node cloud/company.mjs bright-path --address <url>   opens its pages at that address (cloud/deploy-site.sh runs this);
//                                                        "none" goes back to the builder's own address
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import readline from 'node:readline';
import { execFileSync } from 'node:child_process';

const [id, option, value] = process.argv.slice(2);
const REGION = 'us-central1'; // these names come from cloud/setup.sh
const FRONT = 'study-hub-front';
const JOB = 'study-hub-build';

function stop(message) {
  console.error(`\n${message}`);
  process.exit(1);
}
process.on('uncaughtException', (err) => stop(`${(err.stderr || err.stack).trim()}\n\nThat didn't work. Run the same line again. If it keeps happening, send the lines above to Claude.`));
const wait = (seconds) => new Promise((done) => setTimeout(done, seconds * 1000));

// ---------------------------------------------------------------- Google Cloud

const gcloud = (args, input) => execFileSync('gcloud', args, { input, encoding: 'utf8', stdio: 'pipe', maxBuffer: 1e8 }).trim();

// The same, but '' when the thing it asks for doesn't exist. Any other problem still stops the program.
function find(...args) {
  try {
    return gcloud(args);
  } catch (err) {
    if (/not found|NOT_FOUND|matched no objects|cannot find/i.test(err.stderr)) return '';
    throw err;
  }
}

const project = gcloud(['config', 'get-value', 'project']).replace('(unset)', '');
if (!project) stop('No project is selected. Pick yours at the top of the Google Cloud page, open Cloud Shell from there, and run this again.');
const bucket = `gs://${project}-study-hubs`;
const read = (name) => find('storage', 'cat', `${bucket}/${name}`);
const save = (name, text) => gcloud(['storage', 'cp', '-', `${bucket}/${name}`], text);
const builder = find('run', 'services', 'describe', FRONT, '--region', REGION, '--format', 'value(status.url)');
if (!builder) stop('Run cloud/setup.sh first.');

// ---------------------------------------------------------------- the list

const nameOf = (settings) => settings.brand?.name || 'Next Level Education';
const linkOf = (settings) => settings.address || `${builder}/${settings.id}`;

if (!id) {
  const rows = (text) => text.split('\n').filter(Boolean).map((line) => JSON.parse(line));
  const pages = rows(read(`companies/*/usage/${new Date().toISOString().slice(0, 7)}/*.json`));
  const table = [['COMPANY', 'NAME', 'PAGES THIS MONTH', 'THEIR AI COST', 'PAGES OPEN AT']];
  for (const settings of rows(read('companies/*/settings.json'))) {
    const mine = pages.filter((page) => page.company === settings.id);
    table.push([
      settings.id,
      nameOf(settings),
      `${mine.length} ${settings.pagesPerMonth === null ? '(no limit)' : `of ${settings.pagesPerMonth}`}`,
      `$${mine.reduce((sum, page) => sum + (page.costUsd || 0), 0).toFixed(2)}`,
      linkOf(settings),
    ]);
  }
  for (const row of table) console.log(row.map((cell, i) => cell.padEnd(Math.max(...table.map((other) => other[i].length)))).join('   ').trimEnd());
  process.exit();
}
if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(id) || id.length > 30) stop('Give the company a short name of lowercase letters, numbers and dashes, such as bright-path.');

const old = JSON.parse(read(`companies/${id}/settings.json`) || 'null');
if (option && !old) stop(`There is no company "${id}" yet. Add it first: node cloud/company.mjs ${id}`);

// ---------------------------------------------------------------- the answers, tidied up or refused

const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const mix = (hex, other, part) => `#${rgb(hex).map((v, i) => Math.round(v + (rgb(other)[i] - v) * part).toString(16).padStart(2, '0')).join('')}`.toUpperCase();
const brightness = (hex) => rgb(hex).map((v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4)).reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0);
// 4.5 or more is easy to read, the usual minimum for small text.
const contrast = (a, b) => (Math.max(brightness(a), brightness(b)) + 0.05) / (Math.min(brightness(a), brightness(b)) + 0.05);
// The color itself if it stands out enough from the background, or else the first lighter shade that does.
function shadeThatShows(hex, background, needed) {
  let shade = hex;
  for (let part = 0.1; contrast(shade, background) < needed; part += 0.1) shade = mix(hex, '#FFFFFF', part);
  return shade;
}

const words = (answer) => answer.replace(/\s+/g, ' ');
function color(answer) {
  const hex = answer.replace('#', '').toUpperCase();
  if (!/^([0-9A-F]{3}|[0-9A-F]{6})$/.test(hex)) throw new Error('Write the color like #1D3445.');
  return `#${hex.length === 3 ? [...hex].map((c) => c + c).join('') : hex}`;
}
function darkColor(answer) {
  const hex = color(answer);
  if (contrast(hex, '#FFFFFF') < 4.5) throw new Error(`${hex} is too light: this color is used for text on white and behind white text. Pick a darker one.`);
  return hex;
}
const colorOn = (background) => (answer) => {
  const hex = color(answer);
  if (contrast(hex, background) < 3) throw new Error(`${hex} is hard to see on the main color. Pick a lighter one.`);
  return hex;
};
function webAddress(answer) {
  try {
    const url = new URL(/^https?:/i.test(answer) ? answer : `https://${answer}`);
    if (url.hostname.includes('.')) return (url.origin + url.pathname).replace(/\/+$/, '');
  } catch { /* not an address */ }
  throw new Error('Write the address like https://theirsite.com.');
}
function emails(answer) {
  const list = answer.split(',').map((email) => email.trim());
  if (!list.every((email) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))) throw new Error('Write one email address, or several with commas between them.');
  return list.join(', ');
}
function number(answer) {
  if (!/^\d+$/.test(answer)) throw new Error('Write a whole number, such as 100.');
  return answer;
}
async function image(answer) {
  const TYPES = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', svg: 'image/svg+xml' };
  let type;
  let bytes;
  if (/^https?:/i.test(answer)) {
    const res = await fetch(answer).catch(() => null);
    if (!res?.ok) throw new Error('That link didn’t open. Try another one, or upload the file to Cloud Shell and type its name.');
    type = res.headers.get('content-type')?.split(';')[0];
    bytes = Buffer.from(await res.arrayBuffer());
  } else {
    const file = path.resolve(os.homedir(), answer.replace(/^~\//, ''));
    if (!fs.existsSync(file)) throw new Error(`There is no file ${file}. Upload it with the ⋮ button at the top right of Cloud Shell.`);
    type = TYPES[path.extname(file).slice(1).toLowerCase()];
    bytes = fs.readFileSync(file);
  }
  if (!Object.values(TYPES).includes(type)) throw new Error('That isn’t a picture this can use. It has to be a PNG, JPG, WebP or SVG.');
  // It becomes part of every page, so a big one would make every page slow to open.
  if (bytes.length > 300 * 1024) throw new Error(`That picture is ${Math.ceil(bytes.length / 1024)} KB. Use one under 300 KB; 600 pixels wide is plenty.`);
  return `data:${type};base64,${bytes.toString('base64')}`;
}

const typed = readline.createInterface({ input: process.stdin })[Symbol.asyncIterator]();
// Asks until the answer is usable. Enter keeps the current value; a dash clears one that may stay empty.
async function ask(question, current, tidy, optional = false) {
  while (true) {
    process.stdout.write(`${question}${current ? ` [${current.startsWith('data:') ? 'saved' : current}]` : optional ? ' (optional)' : ''}: `);
    const { value: line, done } = await typed.next();
    if (done) stop('Stopped. Nothing was changed.');
    const answer = line.trim();
    if (!answer && (current || optional)) return current || '';
    if (answer === '-' && optional) return '';
    try {
      if (!answer) throw new Error('This one is needed.');
      return await tidy(answer);
    } catch (err) {
      console.log(`  ${err.message}`);
    }
  }
}

// ---------------------------------------------------------------- the settings, the key and the sample page

async function askSettings() {
  const settings = { id, address: old?.address || '' };
  console.log(`\n${old ? 'Changing' : 'Adding'} "${id}". Press Enter to keep a value in [brackets], or type - to clear an optional one.`);
  if (id === 'next-level') {
    console.log('Next Level’s name, logo and colors are built in, exactly as on the live site.\n');
  } else {
    console.log();
    const was = old?.brand || { colors: {} };
    const brand = settings.brand = {};
    brand.name = await ask('Company name', was.name, words);
    brand.shortName = await ask('Short name, for titles like "Sam’s ___ Study Hub"', was.shortName || brand.name, words);
    brand.tagline = await ask('A few words for the bottom of emails, like "Personalized tutoring"', was.tagline, words, true);
    brand.website = await ask('Website', was.website, webAddress);
    const primary = await ask('Main color, like #1D3445', was.colors.primary, darkColor);
    const secondary = await ask('Second color', was.colors.secondary || primary, darkColor);
    const accent = await ask('Accent color, for thin lines and highlights', shadeThatShows(was.colors.accent || secondary, primary, 3), colorOn(primary));
    // The small titles in emails are the accent color on the main color, so they have to be readable.
    brand.colors = { primary, secondary, accent, accentSoft: mix(accent, '#FFFFFF', 0.82), accentOnPrimary: shadeThatShows(accent, primary, 4.5) };
    console.log('For the two pictures, paste a link (on their website, right-click the logo and copy the image address) or type the name of a file you uploaded to Cloud Shell.');
    brand.logoOnLight = await ask('Wide logo for the top of homework pages, on white', was.logoOnLight, image, true);
    brand.icon = await ask('Square icon', was.icon, image, true);
  }
  settings.approver = await ask('Email that approves pages', old?.approver, emails);
  const limit = await ask('Page limit per month, or 0 to switch new pages off', String(old?.pagesPerMonth ?? ''), number, true);
  settings.pagesPerMonth = limit === '' ? null : Number(limit);
  return settings;
}

// The key is kept in Secret Manager so it can be shown again. The builder only gets its fingerprint.
function companyKey(replace) {
  const secret = `study-hub-key-${id}`;
  const file = (key) => `keys/${crypto.createHash('sha256').update(key).digest('hex')}`;
  let key = find('secrets', 'versions', 'access', 'latest', '--secret', secret);
  if (!key || replace) {
    if (key) find('storage', 'rm', `${bucket}/${file(key)}`);
    key = crypto.randomBytes(24).toString('hex');
    if (!find('secrets', 'describe', secret)) gcloud(['secrets', 'create', secret, '--replication-policy', 'automatic']);
    gcloud(['secrets', 'versions', 'add', secret, '--data-file=-'], key);
  }
  save(file(key), id);
  return key;
}

const pageAt = async (url) => {
  const res = await fetch(url).catch(() => null);
  return res?.ok ? res.text() : '';
};

// Asks the builder for a sample page and waits for it: proof that the key, the settings and the builder work.
async function makeSample(key) {
  const mark = crypto.randomInt(1e9);
  const request = { event_type: 'sample', client_payload: { job: { slug: 'sample', number: mark } } };
  console.log('\nMaking a sample page. It uses no AI, so it’s free. This can take a few minutes...');
  // On a new setup, permissions usually take 2 minutes to reach all of Google Cloud and can take 7 or more.
  let answer = '';
  for (const end = Date.now() + 10 * 60000; ; await wait(process.env.SETTLE_WAIT ?? 10)) {
    const res = await fetch(`${builder}/repos/sample/sample/dispatches`, { method: 'POST', headers: { Authorization: `Bearer ${key}` }, body: JSON.stringify(request) }).catch(() => null);
    if (res?.status === 204) break;
    if (!answer) console.log('  Waiting for Google Cloud to catch up...');
    answer = res ? `code ${res.status}, ${(await res.text()).slice(0, 300)}` : 'no answer';
    if (Date.now() > end) stop(`The builder didn't take the request: ${answer}`);
  }
  const start = Date.now();
  while (!(await pageAt(`${builder}/${id}/hw/sample/`)).includes(`"sample-${mark}"`)) {
    if (Date.now() - start > 8 * 60000) {
      const log = find('logging', 'read', `resource.labels.job_name="${JOB}" OR resource.labels.service_name="${FRONT}"`, '--freshness', '15m', '--limit', '20', '--format', 'value(textPayload)');
      stop(`The sample page didn’t appear. ${log ? `Send these lines to Claude, newest first:\n\n${log}` : 'The builder hasn’t logged anything yet, so wait a few minutes and run this again.'}`);
    }
    await wait(2);
  }
  console.log(`It was ready ${Math.round((Date.now() - start) / 1000)} seconds after the request.`);
}

if (option === '--address') {
  let address = '';
  try {
    if (value !== 'none') address = webAddress(value || '');
  } catch (err) {
    stop(err.message);
  }
  // Emails would link to pages that don't open if the address weren't connected, so try it first.
  const sample = `/hw/sample/?${Date.now()}`;
  const shown = await pageAt(`${builder}/${id}${sample}`);
  if (address && (!shown || await pageAt(address + sample) !== shown)) stop(`${address} doesn't show ${nameOf(old)}'s pages. Make sure it is the site's production address, without a login page, and try again.`);
  save(`companies/${id}/settings.json`, `${JSON.stringify({ ...old, address })}\n`);
  console.log(`\nDone. New pages for ${nameOf(old)} now open at ${linkOf({ id, address })}`);
} else {
  const settings = option === '--new-key' ? old : await askSettings();
  save(`companies/${id}/settings.json`, `${JSON.stringify(settings)}\n`);
  const key = companyKey(option === '--new-key');
  await makeSample(key);
  console.log(`
${nameOf(settings)} is ready.

  Sample page       ${builder}/${id}/hw/sample/
  Builder address   ${builder}
  Builder key       ${key}

The company's scripts need the address and the key (step 2 in cloud/README.md). Keep the key private.
To see this again or change something: node cloud/company.mjs ${id}`);
}
process.exit(); // stops waiting for more typing
