// Gets a company's logo ready for its pages, whatever file the company has: any size or shape, light or dark letters,
// with or without a background. cloud/company.mjs runs this once, when a logo is added. Pages use the result:
//
//   { image, width, height, on }     the picture as text, its size on the page, and the bar it goes on:
//                                    "white", "main" (the company's main color) or a color like #1D3445
import sharp from 'sharp';
import { contrast, toHex } from './colors.mjs';

const WHITE = '#FFFFFF';
const asText = (bytes, type) => `data:image/${type};base64,${bytes.toString('base64')}`;
const bytesOf = (image) => Buffer.from(image.split(',')[1], 'base64');

// Reads a picture into rows of red, green, blue and alpha (255 is solid, 0 is see-through) and finds the logo in it.
async function open(bytes) {
  let info;
  let raw;
  try {
    info = await sharp(bytes).metadata();
    // An SVG has no fixed size, so it is drawn large enough to stay sharp.
    const options = info.format === 'svg' ? { density: Math.min(Math.max((72 * 1600) / Math.max(info.width, info.height), 1), 2400) } : {};
    raw = await sharp(bytes, options).autoOrient().resize(1600, 1600, { fit: 'inside', withoutEnlargement: true })
      .toColourspace('srgb').ensureAlpha().raw({ depth: 'uchar' }).toBuffer({ resolveWithObject: true });
    if (raw.info.channels !== 4) throw new Error('not a color picture');
  } catch {
    throw new Error('That isn’t a picture this can use. It has to be a PNG, JPG, WebP or SVG.');
  }
  const { data, info: { width, height } } = raw;
  const distance = (i, color) => Math.max(Math.abs(data[i] - color[0]), Math.abs(data[i + 1] - color[1]), Math.abs(data[i + 2] - color[2]));
  const near = (i, color) => distance(i, color) <= 24; // a JPG's flat colors are never quite flat

  // Does it have a background of its own? Then its edge is solid and all one color.
  const edge = [];
  for (let x = 0; x < width; x++) edge.push(x * 4, ((height - 1) * width + x) * 4);
  for (let y = 0; y < height; y++) edge.push(y * width * 4, (y * width + width - 1) * 4);
  const solid = edge.filter((i) => data[i + 3] > 250);
  let box = null;
  if (solid.length > edge.length * 0.95) {
    const middle = [0, 1, 2].map((c) => solid.map((i) => data[i + c]).sort((a, b) => a - b)[solid.length >> 1]);
    if (solid.filter((i) => near(i, middle)).length > solid.length * 0.9) box = middle;
  }
  const part = (x, y) => { const i = (y * width + x) * 4; return box ? !near(i, box) : data[i + 3] > 24; };

  // The logo without the empty space around it
  let [left, top, right, bottom] = [width, height, -1, -1];
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (!part(x, y)) continue;
      left = Math.min(left, x); right = Math.max(right, x); top = Math.min(top, y); bottom = y;
    }
  }
  if (right < 0) throw new Error('That picture is empty: it has only one color, or none.');
  const area = { left, top, width: right - left + 1, height: bottom - top + 1 };
  // A background of its own becomes see-through and the bar gets its color, so no edge shows between the two.
  if (box) for (let i = 0; i < data.length; i += 4) data[i + 3] = Math.min(255, Math.max(0, (distance(i, box) - 10) * 8.5));
  return { info, data, size: { width, height }, box: box && toHex(box), seeThrough: solid.length <= edge.length * 0.95, area, part, cut: (what) => sharp(data, { raw: { width, height, channels: 4 } }).extract(what) };
}

// The colors in a picture, or only those along its outline. The outline is where a logo meets the background, so it
// decides if the logo can be seen there: white letters inside a blue circle are fine on white, next to it they aren't.
function colorsIn({ data, size: { width, height } }, outlineOnly) {
  const solid = (x, y) => x >= 0 && y >= 0 && x < width && y < height && data[(y * width + x) * 4 + 3] >= 128;
  const colors = [];
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const inside = solid(x - 1, y) && solid(x + 1, y) && solid(x, y - 1) && solid(x, y + 1);
      if (solid(x, y) && !(outlineOnly && inside)) colors.push(toHex([...data.subarray((y * width + x) * 4, (y * width + x) * 4 + 3)]));
    }
  }
  return colors;
}

// How well those colors show on a background: 0 is invisible, 1 is clear. "hidden" is the part that can't be seen.
function showsOn(background, colors) {
  const contrasts = colors.map((color) => contrast(color, background));
  return {
    clear: contrasts.reduce((sum, c) => sum + Math.min(1, (c - 1) / 3.5), 0) / colors.length,
    hidden: contrasts.filter((c) => c < 1.25).length / colors.length,
  };
}

// White, as on Next Level's pages, unless the logo shows better on the company's main color.
function backgroundFor(picture, main) {
  if (picture.box) return { on: contrast(picture.box, WHITE) < 1.1 ? 'white' : picture.box };
  if (!picture.seeThrough) return { on: 'white' }; // a photo
  const colors = colorsIn(picture, true);
  const white = showsOn(WHITE, colors);
  const dark = showsOn(main, colors);
  const useMain = (white.clear < 0.35 || white.hidden > 0.1) && dark.clear > white.clear;
  return { on: useMain ? 'main' : 'white', hidden: (useMain ? dark : white).hidden };
}

// A wide logo gets a little less height than a square one, so they look about equally big.
function sizeOnPage({ width, height }) {
  const shape = width / height;
  const wide = Math.min(shape * Math.min(54, 54 / shape ** 0.2), 260);
  return { width: Math.round(wide), height: Math.round(wide / shape) };
}

// note() tells the person at the keyboard what was found.
export async function prepareLogo(bytes, main, note) {
  const picture = await open(bytes);
  const { area, box, info } = picture;
  const { on, hidden } = backgroundFor(picture, main);
  const size = sizeOnPage(area);
  // Three times its size on the page, so it stays sharp on phones
  const small = picture.cut(area).resize({ width: size.width * 3, withoutEnlargement: true });
  let file = await small.clone().png({ palette: true, quality: 100, effort: 10 }).toBuffer();
  let type = 'png';
  if (file.length > 60 * 1024) [file, type] = [await small.clone().webp({ quality: 90, effort: 6 }).toBuffer(), 'webp'];

  const why = { white: 'It goes on a white bar.', main: 'Its letters are light, so it goes on a bar in the main color.' }[on] || `It has its own background, so the bar gets the same color (${on}).`;
  note(`Got it. ${why}`);
  if (hidden > 0.1) note('Part of it is hard to see there. Look at the sample page, and ask the company for another version if needed.');
  if (info.format !== 'svg' && area.width < size.width * 1.5 && area.height < size.height * 1.5) note(`It is small (${area.width} x ${area.height}), so it can look blurry. Use a bigger one if they have it.`);
  if (info.format === 'svg' && /<text/i.test(bytes)) note('This SVG has typed text in it, which can come out in another font. If the letters look different on the sample page, use a PNG.');
  return { image: asText(file, type), ...size, on };
}

const ICON = 192;
const icon = async (symbol, background, inside) => {
  const picture = await symbol.resize(inside, inside, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } }).png().toBuffer();
  const tile = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${ICON}" height="${ICON}"><rect width="${ICON}" height="${ICON}" rx="42" fill="${background}"/></svg>`);
  return asText(await sharp(tile).composite([{ input: picture }]).png({ palette: true, quality: 100, effort: 10 }).toBuffer(), 'png');
};

// A square icon the company gave
export async function prepareIcon(bytes, main) {
  const picture = await open(bytes);
  const { on } = backgroundFor(picture, main);
  if (on === 'main') return icon(picture.cut(picture.area), main, 150);
  const all = { left: 0, top: 0, ...picture.size };
  return asText(await picture.cut(all).resize(ICON, ICON, { fit: 'contain', background: picture.box || { r: 0, g: 0, b: 0, alpha: 0 } }).png({ palette: true, quality: 100, effort: 10 }).toBuffer(), 'png');
}

// The symbol in a logo: a square-ish part before the name or above it, or all of it if the logo is square-ish itself.
function symbolIn({ area, part }) {
  const squarish = (w, h) => w / h > 0.6 && w / h < 1.6;
  const whole = squarish(area.width, area.height) ? area : null;
  // The rows or columns from the start of the logo to its first clear gap
  const first = (length, across, isPart) => {
    const empty = Array.from({ length }, (_, i) => !Array.from({ length: across }, (_, j) => j).some((j) => isPart(i, j)));
    const gap = Math.max(3, Math.min(length, across) * 0.04);
    let run = 0;
    for (let i = 0; i < length; i++) {
      run = empty[i] ? run + 1 : 0;
      if (run >= gap) return i - run + 1;
    }
    return length;
  };
  const at = (x, y) => part(area.left + x, area.top + y);
  const width = first(area.width, area.height, at);
  if (width < area.width && squarish(width, area.height)) return { ...area, width };
  const height = first(area.height, area.width, (y, x) => at(x, y));
  if (height < area.height * 0.35 || height === area.height) return whole;
  let [left, right] = [area.width, 0];
  for (let y = 0; y < height; y++) for (let x = 0; x < area.width; x++) if (at(x, y)) { left = Math.min(left, x); right = Math.max(right, x); }
  return squarish(right - left + 1, height) ? { left: area.left + left, top: area.top, width: right - left + 1, height } : whole;
}

// An icon made from the logo's symbol, or '' if it has none.
export async function iconFrom(logo, main) {
  const picture = await open(bytesOf(logo.image));
  const symbol = symbolIn(picture);
  if (!symbol) return '';
  // On the same color as the logo, unless the symbol disappears there without its name next to it
  const { data, info } = await picture.cut(symbol).toBuffer({ resolveWithObject: true });
  const colors = colorsIn({ data, size: info });
  const background = [{ white: WHITE, main }[logo.on] || logo.on, WHITE, main].find((color) => showsOn(color, colors).hidden < 0.5);
  return icon(picture.cut(symbol), background || main, 146);
}
