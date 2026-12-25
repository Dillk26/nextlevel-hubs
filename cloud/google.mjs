// Google Cloud access for the front door and the build job: this machine's own sign-in, and the private bucket
// that holds the companies' settings, the requests and the finished pages. Plain HTTPS calls, so there is nothing to
// install.
const TOKEN_URL = 'http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/token';
const STORAGE = 'https://storage.googleapis.com';
const BUCKET = process.env.BUCKET || '';

let token = { value: '', until: 0 };
async function accessToken() {
  if (Date.now() < token.until) return token.value;
  const res = await fetch(TOKEN_URL, { headers: { 'Metadata-Flavor': 'Google' } });
  if (!res.ok) throw new Error(`Google sign-in failed: HTTP ${res.status}`);
  const body = await res.json();
  token = { value: body.access_token, until: Date.now() + (body.expires_in - 120) * 1000 };
  return token.value;
}

// One Google call. Short-lived failures (network, 429, 5xx) are tried again, up to "tries" times.
export async function google(url, options = {}, tries = 5) {
  for (let i = 1; ; i++) {
    let res;
    let error;
    try {
      res = await fetch(url, { ...options, headers: { ...options.headers, Authorization: `Bearer ${await accessToken()}` } });
      if (res.status !== 429 && res.status < 500) return res;
    } catch (err) {
      error = err;
    }
    if (i >= tries) {
      if (res) return res;
      throw error;
    }
    await new Promise((r) => setTimeout(r, 500 * 2 ** (i - 1)));
  }
}

const objectUrl = (name) => `${STORAGE}/storage/v1/b/${BUCKET}/o/${encodeURIComponent(name)}`;

async function failure(what, name, res) {
  return new Error(`Could not ${what} ${name}: HTTP ${res.status} ${(await res.text()).slice(0, 200)}`);
}

// The file's contents, or null if there is no such file.
export async function readObject(name) {
  const res = await google(`${objectUrl(name)}?alt=media`);
  if (res.status === 404) return null;
  if (!res.ok) throw await failure('read', name, res);
  return Buffer.from(await res.arrayBuffer());
}

export async function writeObject(name, body, contentType) {
  const res = await google(`${STORAGE}/upload/storage/v1/b/${BUCKET}/o?uploadType=media&name=${encodeURIComponent(name)}`, { method: 'POST', headers: { 'Content-Type': contentType }, body });
  if (!res.ok) throw await failure('save', name, res);
}

export async function deleteObject(name) {
  const res = await google(objectUrl(name), { method: 'DELETE' });
  if (!res.ok && res.status !== 404) throw await failure('delete', name, res);
}

// The names of all files that start with "prefix".
export async function listObjects(prefix) {
  const names = [];
  let pageToken = '';
  do {
    const query = new URLSearchParams({ prefix, fields: 'items(name),nextPageToken', ...(pageToken && { pageToken }) });
    const res = await google(`${STORAGE}/storage/v1/b/${BUCKET}/o?${query}`);
    if (!res.ok) throw await failure('list', prefix, res);
    const body = await res.json();
    names.push(...(body.items || []).map(({ name }) => name));
    pageToken = body.nextPageToken;
  } while (pageToken);
  return names;
}
