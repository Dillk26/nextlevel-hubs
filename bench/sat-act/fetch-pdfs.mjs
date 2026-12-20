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
          // pdftocairo writes each font and picture once; splitting and re-joining pages can copy the
          // whole document's resources into every page (14 pages came out at 24.7 MB that way).
          const [first, last] = packet.pages;
          const full = `${dest}.full.pdf`;
          fs.writeFileSync(full, buf);
          execFileSync('pdftocairo', ['-pdf', '-f', String(first), '-l', String(last), full, dest]);
          fs.rmSync(full, { force: true });
          const pages = /Pages:\s+(\d+)/.exec(execFileSync('pdfinfo', [dest], { encoding: 'utf8' }));
          if (!pages || Number(pages[1]) !== last - first + 1) throw new Error(`expected ${last - first + 1} pages, got ${pages ? pages[1] : 'none'}`);
          const size = fs.statSync(dest).size;
          if (size > 8 * 1024 * 1024) throw new Error(`pages ${first}-${last} came out at ${(size / 1048576).toFixed(1)} MB, too large to send`);
          console.log(`${key}: saved pages ${first}-${last} (${(size / 1024).toFixed(0)} KB, from a ${(buf.length / 1024).toFixed(0)} KB file) (${packet.label})`);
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
