// Turns the ray tracer's raw light into the pictures the app loads.
//   node scripts/greetings/plates.mjs <folder with *.raw> [name …]
// Each group of lamps becomes one WebP in a log scale (up to 16 times white), so
// bright lamps still glow when the app adds them up. The reader is photo/shaders.ts, light().
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

// `behind`: farther than this (a share of nearness) it is all blur, and the median of its neighbours takes the speckle out.
const SHOTS = {
  'christmas-wide': { w: 2048, h: 1200, groups: 3, far: 220, focus: 73 },
  'christmas-tall': { w: 1000, h: 1960, groups: 3, far: 220, focus: 85 },
  'new-year-wide': { w: 2048, h: 1200, groups: 4, far: 2400, focus: 632 },
  'new-year-tall': { w: 1000, h: 1960, groups: 4, far: 2400, focus: 654 },
  'birthday-wide': { w: 2048, h: 1200, groups: 3, far: 260, focus: 79.5, behind: 0.62 },
  'birthday-tall': { w: 1000, h: 1960, groups: 3, far: 260, focus: 89.5, behind: 0.3 },
};
const from = process.argv[2];
const only = process.argv.slice(3);
const out = path.join(path.dirname(fileURLToPath(import.meta.url)), '../../src/features/greetings/photo/plates');
await mkdir(out, { recursive: true });
const list = path.join(out, 'plates.json');
const meta = JSON.parse(await readFile(list, 'utf8').catch(() => '{}'));
const have = new Set(await readdir(from));
const log = (x) => Math.log2(1 + 16 * Math.min(16, Math.max(0, x))) / 8.005625;

/** Lone pixels far brighter than all their neighbours are chance, not light. */
function calm(v, w, h) {
  const o = Float32Array.from(v);
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
    const i = (y * w + x) * 3;
    const l = v[i] + v[i + 1] + v[i + 2];
    let top = 0;
    let second = 0;
    for (const d of [-w - 1, -w, -w + 1, -1, 1, w - 1, w, w + 1]) {
      const j = i + d * 3;
      const k = v[j] + v[j + 1] + v[j + 2];
      if (k > top) { second = top; top = k; } else if (k > second) second = k;
    }
    if (l > second * 1.6 + 0.02) { const k = (second * 1.15 + 0.004) / l; o[i] *= k; o[i + 1] *= k; o[i + 2] *= k; }
  }
  return o;
}

/** The nearest thing within `r` pixels, at half the size. (sharp's own dilate() eats thin bright things instead.) */
function spread(d, w, h, r) {
  const hw = w >> 1;
  const hh = h >> 1;
  const half = Buffer.alloc(hw * hh);
  for (let y = 0; y < hh; y++) for (let x = 0; x < hw; x++) { const i = y * 2 * w + x * 2; half[y * hw + x] = Math.max(d[i], d[i + 1], d[i + w], d[i + w + 1]); }
  const pass = (v, step, at, n) => { const o = Buffer.alloc(v.length); for (let i = 0; i < v.length; i++) { const k = at(i); let m = 0; for (let j = -r; j <= r; j++) if (k + j >= 0 && k + j < n) m = Math.max(m, v[i + j * step]); o[i] = m; } return o; };
  return { data: pass(pass(half, 1, (i) => i % hw, hw), hw, (i) => (i / hw) | 0, hh), raw: { width: hw, height: hh, channels: 1 } };
}

for (const [name, s] of Object.entries(SHOTS)) {
  if (!have.has(`${name}.raw`) || (only.length && !only.includes(name))) continue;
  const { w, h } = s;
  const buf = await readFile(path.join(from, `${name}.raw`));
  const px = new Float32Array(buf.buffer, buf.byteOffset, w * h * 20);
  const sizes = [];
  const put = async (img, file, o) => {
    const small = img.clone().resize({ width: Math.round(w / 2.2), kernel: 'lanczos3' });
    for (const [pic, end] of [[img, ''], [small, '-s']]) sizes.push((await pic.webp(o).toFile(path.join(out, `${name}-${file}${end}.webp`))).size);
  };
  let near = 0;
  for (let i = 0; i < w * h; i++) near = Math.max(near, px[i * 20 + 17]);
  const share = (inv) => (inv - 1 / s.far) / (near - 1 / s.far);
  const cut = Buffer.alloc(w * h);
  const depth = Buffer.alloc(w * h);
  for (let i = 0; i < w * h; i++) {
    cut[i] = Math.round(Math.min(1, px[i * 20 + 16]) * 255);
    depth[i] = Math.round(Math.min(1, Math.max(0, share(px[i * 20 + 17]))) * 255);
  }
  const still = async (v, channels) => {
    if (!s.behind) return v;
    const m = await sharp(v, { raw: { width: w, height: h, channels } }).median(9).toColourspace(channels === 1 ? 'b-w' : 'srgb').raw().toBuffer();
    for (let i = 0; i < w * h; i++) {
      const k = Math.min(1, Math.max(0, (s.behind + 0.06 - depth[i] / 255) / 0.06));
      for (let c = 0; c < channels; c++) v[i * channels + c] += (m[i * channels + c] - v[i * channels + c]) * k;
    }
    return v;
  };
  for (let g = 0; g < s.groups; g++) {
    let v = new Float32Array(w * h * 3);
    for (let i = 0; i < w * h; i++) for (let c = 0; c < 3; c++) v[i * 3 + c] = px[i * 20 + g * 4 + c];
    v = calm(calm(v, w, h), w, h);
    const b = Buffer.alloc(w * h * 3);
    for (let i = 0; i < v.length; i++) b[i] = Math.round(log(v[i]) * 255);
    await put(sharp(await still(b, 3), { raw: { width: w, height: h, channels: 3 } }), 'abcd'[g], { quality: 90, smartSubsample: true, effort: 6 });
  }
  const gray = { raw: { width: w, height: h, channels: 1 } };
  await put(sharp(await still(cut, 1), gray), 'cut', { quality: 74, effort: 6 });
  // Spread a little past each edge and softened: things slide over each other without tearing.
  const wide = spread(depth, w, h, 4);
  sizes.push((await sharp(wide.data, { raw: wide.raw }).blur(2.2).toColourspace('b-w').webp({ quality: 88, effort: 6 }).toFile(path.join(out, `${name}-depth.webp`))).size);
  const wicks = have.has(`${name}.wicks.json`) ? JSON.parse(await readFile(path.join(from, `${name}.wicks.json`), 'utf8')) : undefined;
  meta[name] = { w, h, focus: +share(1 / s.focus).toFixed(4), ...(wicks && { wicks: wicks.map(([x, y, cm, z]) => [x, y, cm, +share(1 / z).toFixed(3)]) }) };
  console.log(name, sizes.map((x) => `${Math.round(x / 1024)}K`).join(' '), `= ${Math.round(sizes.reduce((a, b) => a + b, 0) / 1024)}K`, `focus ${meta[name].focus}`);
}
await writeFile(list, `${JSON.stringify(meta, null, 1).replace(/\n\s+(?=[-\d\]])/g, ' ')}\n`);
