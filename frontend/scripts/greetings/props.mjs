// Packs the small ray-traced props for the all-day effects:  node scripts/greetings/props.mjs <folder with *.png>
// Strips of lamps also get their glow: what is bright in them, spread out and made warm.
import { mkdir, readdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const from = process.argv[2];
const out = path.join(path.dirname(fileURLToPath(import.meta.url)), '../../src/features/greetings/day/props');
await mkdir(out, { recursive: true });
let total = 0;
for (const f of (await readdir(from)).filter((n) => n.endsWith('.png'))) {
  const name = f.slice(0, -4);
  const strip = /^(garland|festoon|snowbank)/.test(name); // three pixels to one on the page is plenty
  total += (await sharp(path.join(from, f)).resize(strip ? { width: 768 } : {}).webp({ quality: 86, alphaQuality: 90, effort: 6 }).toFile(path.join(out, `${name}.webp`))).size;
  if (!name.endsWith('-a')) continue;
  const { data, info } = await sharp(path.join(from, f)).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const { width: w, height: h } = info;
  const wide = Buffer.alloc(w * 3 * h); // three tiles, so the glow runs over the joins
  for (let y = 0; y < h; y++) for (let x = 0; x < w * 3; x++) {
    const i = (y * w + (x % w)) * 4;
    wide[y * w * 3 + x] = data[i] > 236 && data[i + 1] > 205 && data[i + 3] > 200 ? 255 : 0;
  }
  const raw = { raw: { width: w * 3, height: h, channels: 1 } };
  const near = await sharp(wide, raw).blur(7).toColourspace('b-w').raw().toBuffer();
  const far = await sharp(wide, raw).blur(22).toColourspace('b-w').raw().toBuffer();
  const glow = Buffer.alloc(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = (y * w + x) * 4;
    const j = y * w * 3 + x + w;
    glow.set([255, 168, 64, Math.min(255, near[j] * 0.75 + far[j] * 3.2)], i);
  }
  total += (await sharp(glow, { raw: { width: w, height: h, channels: 4 } }).resize({ width: w >> 1 }).webp({ quality: 70, alphaQuality: 80, effort: 6 }).toFile(path.join(out, `${name.slice(0, -2)}-glow.webp`))).size;
}
console.log(`${Math.round(total / 1024)} KB`);
