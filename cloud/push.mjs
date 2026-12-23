#!/usr/bin/env node
// Sends the packed builder to Google's image storage from the shell itself. cloud/setup.sh uses it when Docker can't:
// in some Cloud Shell sessions Google's storage refuses Docker's connection, while the shell's own works.
//   node cloud/push.mjs <folder with the unpacked "docker save"> <image>
// It takes the same steps as Docker and skips what is already there, so it can be run again.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const [folder, image] = process.argv.slice(2);
const [, host, name, tag] = image.match(/^([^/]+)\/(.+):([^:/]+)$/);
const bytes = ({ digest }) => fs.readFileSync(path.join(folder, 'blobs', digest.replace(':', '/')));

let access = `Basic ${btoa(`oauth2accesstoken:${execFileSync('gcloud', ['auth', 'print-access-token'], { encoding: 'utf8' }).trim()}`)}`;
async function call(method, url, type, body) {
  const to = new URL(url, `https://${host}/v2/${name}/`);
  const headers = { ...(to.host === host && { Authorization: access }), ...(type && { 'Content-Type': type }) };
  const res = await fetch(to, { method, headers, body, redirect: 'manual' });
  if (res.status >= 400 && !(method === 'HEAD' && res.status === 404)) throw new Error(`${method} ${url}: code ${res.status}, ${(await res.text()).slice(0, 300)}`);
  return res;
}
access = `Bearer ${(await (await call('GET', `/v2/token?service=${host}&scope=repository:${name}:pull,push`)).json()).token}`;

// Docker may wrap the image in a list, next to a note on how it was built. Cloud Run needs only the image.
let entry = JSON.parse(fs.readFileSync(path.join(folder, 'index.json'), 'utf8')).manifests[0];
let manifest = JSON.parse(bytes(entry));
if (manifest.manifests) {
  entry = manifest.manifests.find((m) => m.platform.architecture === 'amd64');
  manifest = JSON.parse(bytes(entry));
}
for (const part of [...manifest.layers, manifest.config]) {
  if ((await call('HEAD', `blobs/${part.digest}`)).status !== 404) continue;
  const upload = new URL((await call('POST', 'blobs/uploads/')).headers.get('location'), `https://${host}`);
  upload.searchParams.set('digest', part.digest);
  await call('PUT', upload, 'application/octet-stream', bytes(part));
}
await call('PUT', `manifests/${tag}`, entry.mediaType, bytes(entry));
console.log(image);
