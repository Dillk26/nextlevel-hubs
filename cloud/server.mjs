#!/usr/bin/env node
// The builder's front door (a Cloud Run service). It does three things:
//
//   POST /repos/<owner>/<repo>/dispatches   starts a build. It takes the same request, key header and answer as the
//                                           GitHub call the Google scripts make today. The key says which company
//                                           it is for.
//   GET  /settings                          tells a company's script its name, colors and approver. Needs its key too.
//   GET  /<company>/hw/<slug>/              shows a finished page from the private bucket: SAT/ACT homework,
//   GET  /<company>/drafts/<slug>/          a study guide
//   GET  /<company>/subjects/<slug>/        or a subject tutoring page.
import http from 'node:http';
import crypto from 'node:crypto';
import zlib from 'node:zlib';
import { google, readObject, writeObject, deleteObject } from './google.mjs';
import { companyByKey, limitReached, pagesThisMonth, usageFolder } from './companies.mjs';
import { LANES, SLUG } from './lanes.mjs';

const { PROJECT, REGION, JOB, PORT = 8080 } = process.env;
const FOLDERS = new Set([...LANES.values()].map((lane) => lane.folder));
const MAX_REQUEST = 1024 * 1024;

const senderOf = (req) => companyByKey(String(req.headers.authorization || '').replace(/^Bearer\s+/i, ''));
const WRONG_KEY = 'Wrong or missing builder key (BUILDER_KEY in the script settings).';

async function readBody(req) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > MAX_REQUEST) throw new Error('The request is too large.');
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString('utf8');
}

function sendJson(res, status, body) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(typeof body === 'string' ? { message: body } : body));
}

async function showSettings(req, res) {
  const company = await senderOf(req);
  if (!company) return sendJson(res, 401, WRONG_KEY);
  const { logo, icon, ...brand } = company.brand || {}; // the script keeps a copy, and images are too big for that
  return sendJson(res, 200, {
    brand: company.brand && brand,
    approver: company.approver,
    pages: { used: await pagesThisMonth(company), limit: company.pagesPerMonth },
  });
}

async function startBuild(req, res) {
  const company = await senderOf(req);
  if (!company) return sendJson(res, 401, WRONG_KEY);
  let body;
  try {
    body = JSON.parse(await readBody(req)) || {};
  } catch (err) {
    return sendJson(res, 400, `Unreadable request: ${err.message}`);
  }
  const payload = body.client_payload || {};
  const job = payload.job || payload;
  const lane = LANES.get(body.event_type);
  if (!lane) return sendJson(res, 422, `Unknown request type "${body.event_type}".`);
  if (!SLUG.test(String(job.slug || ''))) return sendJson(res, 422, 'The request has no usable page name (slug).');

  const id = `${new Date().toISOString().replace(/\D/g, '').slice(0, 14)}-${crypto.randomBytes(4).toString('hex')}`;
  const usage = lane.free ? null : `${usageFolder(company)}${id}.json`;
  try {
    if (usage) {
      // Counted before it's checked, so requests that arrive together can't slip past the limit.
      await writeObject(usage, `${JSON.stringify({ company: company.id, type: body.event_type })}\n`, 'application/json');
      if (company.pagesPerMonth !== null && await pagesThisMonth(company) > company.pagesPerMonth) {
        await deleteObject(usage);
        return sendJson(res, 429, limitReached(company));
      }
    }
    // The request holds a student's first name and private codes, so it waits in the private bucket. The job only gets its id.
    await writeObject(`jobs/${id}.json`, JSON.stringify({ event_type: body.event_type, company: company.id, usage, job }), 'application/json');
    // Tried once only: a second try after an unclear answer could start, and charge for, the same build twice.
    const run = await google(`https://run.googleapis.com/v2/projects/${PROJECT}/locations/${REGION}/jobs/${JOB}:run`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ overrides: { containerOverrides: [{ env: [{ name: 'BUILD_ID', value: id }] }] } }),
    }, 1);
    if (!run.ok) throw new Error(`Google Cloud did not start the build: HTTP ${run.status} ${(await run.text()).slice(0, 300)}`);
  } catch (err) {
    if (usage) await deleteObject(usage).catch(() => {}); // no page, so it doesn't count
    throw err;
  }
  console.log(`started build ${id} (${company.id}, ${body.event_type})`);
  return res.writeHead(204).end();
}

function sendPage(req, res, status, html, cache) {
  const zip = /\bgzip\b/.test(req.headers['accept-encoding'] || '');
  const body = zip ? zlib.gzipSync(html) : Buffer.from(html);
  res.writeHead(status, {
    'Content-Type': 'text/html; charset=utf-8',
    'Content-Length': body.length,
    'Cache-Control': cache,
    'X-Robots-Tag': 'noindex, nofollow',
    Vary: 'Accept-Encoding',
    ...(zip ? { 'Content-Encoding': 'gzip' } : {}),
  });
  res.end(req.method === 'HEAD' ? undefined : body);
}

const plainPage = (title, text) => `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${title}</title></head><body style="font-family:system-ui,sans-serif;max-width:32rem;margin:20vh auto;padding:0 1.5rem;line-height:1.5"><h1 style="font-size:1.4rem">${title}</h1><p>${text}</p></body></html>`;
const NOT_FOUND = plainPage('This page isn’t here', 'Check that you opened the full link from your email. If it still doesn’t open, ask your tutor to send it again.');
const UNAVAILABLE = plainPage('This page can’t be loaded right now', 'Please try again in a minute.');
const RUNNING = plainPage('Study hub builder', 'The builder is running.');

async function showPage(req, res, pathname) {
  if (pathname === '/') return sendPage(req, res, 200, RUNNING, 'no-store');
  const [, company, folder, slug] = pathname.match(/^\/([a-z0-9-]+)\/([a-z]+)\/([^/]+)(?:\/(?:index\.html)?)?$/) || [];
  const page = FOLDERS.has(folder) && SLUG.test(slug) ? await readObject(`companies/${company}/${folder}/${slug}/index.html`) : null;
  // The address works with or without its last slash. No redirect, so it can't loop behind another site's rewrite.
  if (!page) return sendPage(req, res, 404, NOT_FOUND, 'no-store');
  return sendPage(req, res, 200, page, 'public, max-age=60, s-maxage=300');
}

const server = http.createServer(async (req, res) => {
  const pathname = req.url.split('?')[0];
  const visitor = (req.method === 'GET' || req.method === 'HEAD') && pathname !== '/settings';
  try {
    if (visitor) await showPage(req, res, pathname);
    else if (req.method === 'GET') await showSettings(req, res);
    else if (req.method === 'POST' && /^\/repos\/[^/]+\/[^/]+\/dispatches$/.test(pathname)) await startBuild(req, res);
    else sendJson(res, 405, 'Not supported.');
  } catch (err) {
    console.error(`${req.method} failed: ${err.message}`);
    if (res.headersSent) res.end();
    else if (visitor) sendPage(req, res, 503, UNAVAILABLE, 'no-store'); // visitors never see the technical reason
    else sendJson(res, 502, err.message); // the script emails it to you
  }
});
server.listen(PORT, () => console.log(`front door listening on ${PORT}`));
process.once('SIGTERM', () => server.close(() => process.exit(0)));
