// Downloads the test packets (student copies only) from Google Drive.
// The files must be shared as "Anyone with the link" (Viewer).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const config = JSON.parse(fs.readFileSync(path.join(here, 'config.json'), 'utf8'));

for (const [key, packet] of Object.entries(config.packets)) {
  const urls = [
    `https://drive.usercontent.google.com/download?id=${packet.driveId}&export=download&confirm=t`,
    `https://drive.google.com/uc?export=download&id=${packet.driveId}`,
  ];
  let saved = false;
  for (const url of urls) {
    try {
      const res = await fetch(url, { redirect: 'follow' });
      const buf = Buffer.from(await res.arrayBuffer());
      if (res.ok && buf.subarray(0, 5).toString('latin1') === '%PDF-') {
        const dest = path.join(here, packet.file);
        fs.mkdirSync(path.dirname(dest), { recursive: true });
        fs.writeFileSync(dest, buf);
        console.log(`${key}: saved ${(buf.length / 1024).toFixed(0)} KB (${packet.label})`);
        saved = true;
        break;
      }
    } catch (err) {
      console.log(`${key}: ${url.split('?')[0]} failed (${err.message})`);
    }
  }
  if (!saved) {
    console.error(`::error::Could not download the ${key} PDF from Google Drive. In Drive, set its General access to "Anyone with the link" (Viewer), then start the test again.`);
    process.exit(1);
  }
}
