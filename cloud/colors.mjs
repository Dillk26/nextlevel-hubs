// Small color sums for cloud/company.mjs and cloud/logo.mjs. Colors are written like #1D3445.
const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
export const toHex = (values) => `#${values.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')}`.toUpperCase();
export const mix = (hex, other, part) => toHex(rgb(hex).map((v, i) => v + (rgb(other)[i] - v) * part));
export const brightness = (hex) => rgb(hex).map((v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4)).reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0);

// 1 means the same, 21 is black on white. 4.5 or more is easy to read, the usual minimum for small text.
export function contrast(a, b) {
  const [light, dark] = [brightness(a), brightness(b)].sort((x, y) => y - x);
  return (light + 0.05) / (dark + 0.05);
}

// The color itself if it stands out enough from the background, or else the first lighter shade that does.
export function shadeThatShows(hex, background, needed) {
  let shade = hex;
  for (let part = 0.1; contrast(shade, background) < needed; part += 0.1) shade = mix(hex, '#FFFFFF', part);
  return shade;
}
