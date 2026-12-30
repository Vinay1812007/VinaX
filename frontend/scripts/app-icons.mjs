/**
 * Draws every app icon from one place: the VinaX logo with the year under it.
 *
 *   node scripts/app-icons.mjs            the logo with the YEAR below
 *   node scripts/app-icons.mjs --no-year  the logo alone, for when the year is over
 *
 * Three drawings, because one does not fit every shape:
 *   square  rounded squares and full squares (iPhone, browser, share card)
 *   circle  round masks (Android launchers, maskable web icon): smaller, and the
 *           year bends more, so nothing touches the edge of the circle
 *   small   under 48px the year cannot be read, so the logo stands alone
 * icon.svg holds square and small, and picks by the size it is shown at.
 * After a change, raise ?v= on the icon links (they are cached for 30 days).
 * Needs `sharp` (not a dependency: the icons are drawn by hand, never in CI).
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath, URL } from 'node:url';

const ROOT = fileURLToPath(new URL('../', import.meta.url));
const YEAR = '2027';
const withYear = !process.argv.includes('--no-year');

const INK = '#130e16';
const AMBER = '#ffa42e';
const BOLT = ['#ff6384', '#ffc066'];
const DIGIT_COLOURS = ['#ffc066', '#ffa42e', '#ff8259', '#ff6384'];

/** Curved digits, drawn as strokes in a 30 x 42 cell, so no font is needed. */
const DIGITS = {
  0: 'M15 1C24 1 28 10 28 21S24 41 15 41 2 32 2 21 6 1 15 1Z',
  2: 'M3 12A12 12 0 0 1 27 12C27 25 3 27 3 40C11 34 19 44 28 38',
  7: 'M0 3C9 6 19 1 29 2C19 14 12 27 9 41',
};

/** The logo: the same shape since 14.0.1. Its ink spans x 22-104, y 18-110. */
const logo = (id, mono) => `<defs><linearGradient id="${id}" x1="98" y1="26" x2="64" y2="102" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="${mono ?? BOLT[0]}"/><stop offset="1" stop-color="${mono ?? BOLT[1]}"/></linearGradient></defs>`
  + `<path d="M30 26 64 102" fill="none" stroke="${mono ?? AMBER}" stroke-width="16" stroke-linecap="round"/>`
  + `<path d="M98 26 78 52 90 70 64 102" fill="none" stroke="url(#${id})" stroke-width="12" stroke-linecap="round" stroke-linejoin="round"/>`;

/** The year on a smile: each digit turns around a point high above the icon. */
const year = ({ pivot, step, size, middle, weight }) => [...YEAR].map((d, i) => {
  const turn = -(i - (YEAR.length - 1) / 2) * step;
  // On the smile's right end a 7 tilts until it reads as a 1, so it stands nearly upright.
  const upright = d === '7' ? ` rotate(${(-turn * 0.8).toFixed(2)} 15 21)` : '';
  return `<g transform="rotate(${turn.toFixed(2)} 64 ${pivot}) translate(${(65 - 15 * size).toFixed(2)} ${(middle - 21 * size).toFixed(2)}) scale(${size})${upright}">`
    + `<path d="${DIGITS[d]}" fill="none" stroke="${DIGIT_COLOURS[i]}" stroke-width="${(weight / size).toFixed(2)}" stroke-linecap="round" stroke-linejoin="round"/></g>`;
}).join('');

const place = (x, y, k, inner) => `<g transform="translate(${x} ${y}) scale(${k})">${inner}</g>`;

export const art = {
  square: (id = 'sq') => (withYear
    ? place(24, 0.5, 0.62, logo(id)) + year({ pivot: -60, step: 9.4, size: 0.66, middle: 98.5, weight: 7.5 })
    : logo(id)),
  circle: (id = 'ci') => (withYear
    ? place(28, 3.6, 0.57, logo(id)) + year({ pivot: -8, step: 13, size: 0.56, middle: 92.5, weight: 6.3 })
    : place(12.8, 12.8, 0.8, logo(id))),
  small: (id = 'sm', mono) => logo(id, mono),
};

const svg = (inner, box = '0 0 128 128') => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${box}">${inner}</svg>`;
const plate = (rx = 0) => `<rect width="128" height="128" rx="${rx}" fill="${INK}"/>`;
const disc = `<circle cx="64" cy="64" r="64" fill="${INK}"/>`;
const save = (path, data) => writeFileSync(`${ROOT}${path}`, data);

/** An .ico that holds one PNG, as every browser since IE11 reads. */
const ico = (image, size) => {
  const head = Buffer.alloc(22);
  head.writeUInt16LE(1, 2);
  head.writeUInt16LE(1, 4);
  head.writeUInt8(size, 6);
  head.writeUInt8(size, 7);
  head.writeUInt16LE(1, 10);
  head.writeUInt16LE(32, 12);
  head.writeUInt32LE(image.length, 14);
  head.writeUInt32LE(22, 18);
  return Buffer.concat([head, image]);
};

async function main() {
  const { default: sharp } = await import('sharp');
  // Drawn four times larger, then scaled down, for clean edges at every size.
  const png = (source, size) => sharp(Buffer.from(source.replace('<svg ', `<svg width="${size * 4}" height="${size * 4}" `)))
    .resize(size, size).png({ compressionLevel: 9 }).toBuffer();

  const web = 'public/icons/';
  const rounded = svg(plate(28) + art.square());
  const small = svg(plate(28) + art.small());
  // Where the media rule is not read, the full icon shows.
  save(`${web}icon.svg`, `${withYear
    ? svg(`<style>.s{display:none}@media (max-width:47.9px){.f{display:none}.s{display:inline}}</style>${plate(28)}<g class="f">${art.square()}</g><g class="s">${art.small()}</g>`)
    : rounded}\n`);
  save(`${web}icon-48.png`, await png(small, 48));
  save('public/favicon.ico', ico(await png(small, 32), 32));
  save(`${web}icon-192.png`, await png(rounded, 192));
  save(`${web}icon-512.png`, await png(rounded, 512));
  // iPhone rounds the corners itself, and paints see-through ones black.
  save(`${web}icon-180.png`, await sharp(await png(svg(plate() + art.square()), 180)).flatten({ background: INK }).png({ compressionLevel: 9 }).toBuffer());
  for (const size of [192, 512]) save(`${web}icon-maskable-${size}.png`, await png(svg(plate() + art.circle()), size));

  // The share card keeps its words and bars; only the icon on it is redrawn.
  const cover = await sharp({ create: { width: 140, height: 140, channels: 3, background: '#090909' } }).png().toBuffer();
  save(`${web}share-card.png`, await sharp(readFileSync(`${ROOT}${web}share-card.png`)).composite([
    { input: cover, left: 80, top: 74 },
    { input: await png(rounded, 132), left: 84, top: 78 },
  ]).removeAlpha().png({ compressionLevel: 9 }).toBuffer());

  // Android: 108dp layers of which a launcher shows the middle 72dp, in its own shape.
  const layer = (inner) => svg(inner, '-32 -32 192 192');
  for (const [name, k] of [['mdpi', 1], ['hdpi', 1.5], ['xhdpi', 2], ['xxhdpi', 3], ['xxxhdpi', 4]]) {
    const dir = `android-res/mipmap-${name}/`;
    mkdirSync(`${ROOT}${dir}`, { recursive: true });
    save(`${dir}ic_launcher.png`, await png(rounded, 48 * k));
    save(`${dir}ic_launcher_round.png`, await png(svg(disc + art.circle()), 48 * k));
    save(`${dir}ic_launcher_foreground.png`, await png(layer(art.circle()), 108 * k));
    save(`${dir}ic_launcher_monochrome.png`, await png(layer(place(12.8, 12.8, 0.8, art.small('mo', '#ffffff'))), 108 * k));
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main();
