// Turns the HTML pages into PNGs (200 dpi) and notes where each graph's axes are on the page.
//   python3 pages.py out && node shoot.mjs out
import fs from 'node:fs';
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const dir = process.argv[2];
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 816, height: 1056 }, deviceScaleFactor: 1700 / 816 });
const where = {};
for (const file of fs.readdirSync(dir).filter((f) => f.endsWith('.html'))) {
  await page.goto(`file://${fs.realpathSync(`${dir}/${file}`)}`);
  if (await page.evaluate(() => document.documentElement.scrollHeight) > 1056) throw new Error(`${file} is longer than a page`);
  Object.assign(where, await page.evaluate(() => Object.fromEntries([...document.querySelectorAll('[data-figure]')].map((el) => {
    const frame = el.querySelector('svg > rect[fill="none"]').getBoundingClientRect(); // the box around the plot
    return [el.dataset.figure, [frame.left, frame.top, frame.right, frame.bottom].map((v) => +v.toFixed(1))];
  }))));
  await page.screenshot({ path: `${dir}/${file.replace('.html', '.png')}` });
}
fs.writeFileSync(`${dir}/frames.json`, JSON.stringify(where));
console.log(where);
await browser.close();
