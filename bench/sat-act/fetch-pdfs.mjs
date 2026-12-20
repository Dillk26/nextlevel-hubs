// Downloads the test packets (student copies only) from Google Drive.
// The files must be shared as "Anyone with the link" (Viewer).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';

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
        if (packet.pages) {
          // Keep only the listed pages (for example a test's Science section without its answer key).
          const [first, last] = packet.pages;
          const full = `${dest}.full.pdf`;
          const tmp = fs.mkdtempSync(path.join(path.dirname(dest), `${key}-`));
          fs.writeFileSync(full, buf);
          execFileSync('pdfseparate', ['-f', String(first), '-l', String(last), full, path.join(tmp, 'p-%d.pdf')]);
          const parts = fs.readdirSync(tmp).sort((a, b) => parseInt(a.slice(2), 10) - parseInt(b.slice(2), 10)).map((f) => path.join(tmp, f));
          execFileSync('pdfunite', [...parts, dest]);
          fs.rmSync(tmp, { recursive: true, force: true });
          fs.rmSync(full, { force: true });
          const pages = /Pages:\s+(\d+)/.exec(execFileSync('pdfinfo', [dest], { encoding: 'utf8' }));
          if (!pages || Number(pages[1]) !== last - first + 1) throw new Error(`expected ${last - first + 1} pages, got ${pages ? pages[1] : 'none'}`);
          console.log(`${key}: saved pages ${first}-${last} of ${(buf.length / 1024).toFixed(0)} KB (${packet.label})`);
        } else {
          fs.writeFileSync(dest, buf);
          console.log(`${key}: saved ${(buf.length / 1024).toFixed(0)} KB (${packet.label})`);
        }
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
