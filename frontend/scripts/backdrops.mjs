#!/usr/bin/env node
/* global document, Image */ // used inside page.evaluate, which runs in Chromium
/**
 * Renders the two window backdrops of the look (templates/liquid.css ›
 * .vx-shell::before) into src/assets/backdrops/:
 *   - stone-dark.webp: dark crags lit softly from above, for the night;
 *   - spheres-light.webp: soft white spheres on near-white, for the day
 *     (the dot grid over it is CSS, so it stays crisp at any density).
 * Each is drawn as SVG in headless Chromium, then tone-capped so text over
 * the glass keeps AA wherever it sits. Text never sits on the stone as it
 * is drawn: the panels frost it (backdrop blur 24px), a phone softens and
 * dims it (blur 6px, brightness 0.55), and only the window bar's strip at
 * the top shows it sharp. So the stone is scaled until each of those views
 * is under its limit (STONE_LIMITS), and its crags may be brighter than
 * that where nothing reads over them. The spheres never get darker than
 * SPHERES_MIN. What ships is measured again after compression and written
 * to backdrops.json, which __tests__/glass.test.ts checks against the inks.
 *
 *   node scripts/backdrops.mjs
 */
import { writeFileSync, mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { chromium } from '@playwright/test';

const W = 1920;
const H = 1200;
/** Brightest grey (0..255) allowed in each view of the stone. Blurs are in
 *  picture pixels, smaller than the screen's so a picture shown at up to
 *  1.5x still meets them. */
export const STONE_LIMITS = {
  raw: 120, // the crags themselves, where no text reads
  top: 54, // the top quarter, sharp: what the window bar sits on
  panel: 54, // blurred 16px: what a panel's text sits over (glass at default or clearer)
  phone: 100, // blurred 6px, before the phone's brightness(0.55)
};
export const SPHERES_MIN = 205; // darkest grey the spheres may reach
const OUT = resolve('src/assets/backdrops');

/* ------------------------------------------------------------------ stone */
// Crags as rough outlines; the filter makes their edges ragged and their faces rock.
const crags = [
  // The big crag rising from the left, its top lit (moved down below the window bar's strip).
  'M-40 1240 L-40 120 L60 70 L150 150 L210 120 L300 230 L360 210 L430 330 L520 360 L600 470 L640 455 L720 560 L760 640 L700 720 L760 820 L700 930 L820 1060 L780 1240 Z',
  // A low mass across the foreground.
  'M380 1240 L420 1060 L520 980 L600 1000 L700 900 L820 940 L930 880 L1040 930 L1120 900 L1220 980 L1300 1000 L1360 1100 L1400 1240 Z',
  // The rock on the right.
  'M1300 1240 L1340 1060 L1420 990 L1500 1010 L1580 930 L1680 900 L1760 820 L1850 840 L1960 760 L1960 1240 Z',
];
const stoneSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
  <defs>
    <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#141416"/><stop offset="0.55" stop-color="#0b0b0d"/><stop offset="1" stop-color="#050506"/>
    </linearGradient>
    <radialGradient id="glow" cx="0.62" cy="-0.05" r="0.6">
      <stop offset="0" stop-color="#4a4a50" stop-opacity="0.3"/><stop offset="1" stop-color="#4a4a50" stop-opacity="0"/>
    </radialGradient>
    <filter id="rock" x="-10%" y="-10%" width="120%" height="120%" color-interpolation-filters="sRGB">
      <feTurbulence type="fractalNoise" baseFrequency="0.0045" numOctaves="5" seed="11" result="warp"/>
      <feDisplacementMap in="SourceGraphic" in2="warp" scale="230" xChannelSelector="R" yChannelSelector="G" result="shape"/>
      <feTurbulence type="turbulence" baseFrequency="0.006 0.009" numOctaves="8" seed="4" result="relief"/>
      <feDiffuseLighting in="relief" surfaceScale="16" diffuseConstant="1.1" lighting-color="#c4c4ca" result="lit">
        <feDistantLight azimuth="255" elevation="28"/>
      </feDiffuseLighting>
      <feComponentTransfer in="lit" result="deep">
        <feFuncR type="gamma" amplitude="1" exponent="2.3"/><feFuncG type="gamma" amplitude="1" exponent="2.3"/><feFuncB type="gamma" amplitude="1" exponent="2.3"/>
      </feComponentTransfer>
      <feComposite in="deep" in2="shape" operator="in" result="rock"/>
      <feMorphology in="shape" operator="erode" radius="4" result="inner"/>
      <feComposite in="shape" in2="inner" operator="out" result="rim"/>
      <feGaussianBlur in="rim" stdDeviation="2.5" result="rimSoft"/>
      <feColorMatrix in="rimSoft" type="matrix" values="0 0 0 0 0.6  0 0 0 0 0.6  0 0 0 0 0.63  0 0 0 0.28 0" result="rimLit"/>
      <feMerge><feMergeNode in="rock"/><feMergeNode in="rimLit"/></feMerge>
    </filter>
    <linearGradient id="litTop" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#000" stop-opacity="0"/><stop offset="0.5" stop-color="#000" stop-opacity="0.1"/><stop offset="1" stop-color="#000" stop-opacity="0.55"/>
    </linearGradient>
    <filter id="haze"><feGaussianBlur stdDeviation="2.2"/></filter>
  </defs>
  <rect width="${W}" height="${H}" fill="url(#sky)"/>
  <rect width="${W}" height="${H}" fill="url(#glow)"/>
  <g filter="url(#haze)"><g filter="url(#rock)">${crags.map((d, i) => `<path d="${d}" fill="#fff"${i === 0 ? ' transform="translate(0 330)"' : ''}/>`).join('')}</g></g>
  <rect width="${W}" height="${H}" fill="url(#litTop)"/>
  <rect width="${W}" height="${H}" fill="url(#glow)" opacity="0.6"/>
</svg>`;

/* ---------------------------------------------------------------- spheres */
// [cx, cy, r, blur]: big soft ones at the edges, one crisp mid-size, a few small.
const balls = [
  [1560, 150, 250, 10],
  [130, 560, 210, 14],
  [1640, 1060, 330, 6],
  [760, 1180, 170, 16],
  [1080, 120, 90, 3],
  [430, 220, 70, 18],
  [1270, 690, 110, 0],
];
const sphereSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
  <defs>
    <radialGradient id="ball" cx="0.36" cy="0.3" r="0.78">
      <stop offset="0" stop-color="#ffffff"/><stop offset="0.35" stop-color="#fbfbfc"/><stop offset="0.72" stop-color="#ececee"/><stop offset="1" stop-color="#dcdce0"/>
    </radialGradient>
    <radialGradient id="shade" cx="0.5" cy="0.5" r="0.5">
      <stop offset="0" stop-color="#9a9aa2" stop-opacity="0.32"/><stop offset="1" stop-color="#9a9aa2" stop-opacity="0"/>
    </radialGradient>
    ${balls.map(([, , , b], i) => `<filter id="b${i}" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="${b}"/></filter>`).join('')}
  </defs>
  <rect width="${W}" height="${H}" fill="#f6f6f7"/>
  ${balls
    .map(
      ([cx, cy, r], i) => `<g filter="url(#b${i})">
    <ellipse cx="${cx + r * 0.25}" cy="${cy + r * 0.95}" rx="${r * 1.05}" ry="${r * 0.38}" fill="url(#shade)"/>
    <circle cx="${cx}" cy="${cy}" r="${r}" fill="url(#ball)"/>
  </g>`,
    )
    .join('')}
</svg>`;

/* ----------------------------------------------------------------- render */
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
mkdirSync(OUT, { recursive: true });
const stats = {};

async function render(name, svg, cap) {
  await page.setContent(`<html><body style="margin:0;background:#000">${svg}</body></html>`);
  const png = await page.locator('svg').screenshot({ type: 'png' });
  const result = await page.evaluate(
    async ({ src, cap, W, H }) => {
      const img = new Image();
      img.src = src;
      await img.decode();
      const c = document.createElement('canvas');
      c.width = W;
      c.height = H;
      const ctx = c.getContext('2d');
      ctx.drawImage(img, 0, 0);
      const data = ctx.getImageData(0, 0, W, H);
      const d = data.data;
      // The brightest channel of the picture as one view sees it: blurred, or only its top quarter.
      const view = (source, blur, topOnly) => {
        const v = document.createElement('canvas');
        v.width = W;
        v.height = H;
        const vc = v.getContext('2d');
        vc.filter = blur ? `blur(${blur}px)` : 'none';
        vc.drawImage(source, 0, 0);
        const px = vc.getImageData(0, 0, W, topOnly ? Math.round(H / 4) : H).data;
        let top = 0;
        for (let i = 0; i < px.length; i += 4) top = Math.max(top, px[i], px[i + 1], px[i + 2]);
        return top;
      };
      const views = (source) => ({ raw: view(source, 0, false), top: view(source, 0, true), panel: view(source, 16, false), phone: view(source, 6, false) });
      let lo = 255;
      for (let i = 0; i < d.length; i += 4) lo = Math.min(lo, d[i], d[i + 1], d[i + 2]);
      if (cap.limits) {
        // Scale the stone down until every view is under its limit (with a grey of margin for compression).
        const seen = views(c);
        const scale = Math.min(...Object.keys(cap.limits).map((k) => (cap.limits[k] - 1) / Math.max(seen[k], 1)));
        for (let i = 0; i < d.length; i += 4) for (let k = 0; k < 3; k++) d[i + k] = Math.round(d[i + k] * scale);
      } else {
        // Lift the spheres so no shade is darker than the floor.
        for (let i = 0; i < d.length; i += 4) for (let k = 0; k < 3; k++) d[i + k] = Math.round(cap.min + ((d[i + k] - lo) / Math.max(255 - lo, 1)) * (255 - cap.min));
      }
      ctx.putImageData(data, 0, 0);
      const webp = c.toDataURL('image/webp', 0.82);
      // Measure what actually ships (after compression).
      const back = new Image();
      back.src = webp;
      await back.decode();
      ctx.drawImage(back, 0, 0);
      const e = ctx.getImageData(0, 0, W, H).data;
      let min = 255;
      for (let i = 0; i < e.length; i += 4) min = Math.min(min, e[i], e[i + 1], e[i + 2]);
      return { webp, min, ...views(c) };
    },
    { src: `data:image/png;base64,${png.toString('base64')}`, cap, W, H },
  );
  const bytes = Buffer.from(result.webp.split(',')[1], 'base64');
  writeFileSync(resolve(OUT, `${name}.webp`), bytes);
  const seen = { ...result };
  delete seen.webp;
  stats[name] = seen;
  console.log(`${name}.webp ${(bytes.length / 1024).toFixed(0)} KB`, JSON.stringify(seen));
}

await render('stone-dark', stoneSvg, { limits: STONE_LIMITS });
await render('spheres-light', sphereSvg, { min: SPHERES_MIN });
await browser.close();

const stone = stats['stone-dark'];
for (const k of Object.keys(STONE_LIMITS)) if (stone[k] > STONE_LIMITS[k]) throw new Error(`stone ${k} view too bright: ${stone[k]} > ${STONE_LIMITS[k]}`);
if (stats['spheres-light'].min < SPHERES_MIN - 1) throw new Error(`spheres too dark: ${stats['spheres-light'].min}`);
const out = { stone: { raw: stone.raw, top: stone.top, panel: stone.panel, phone: stone.phone }, spheresMin: stats['spheres-light'].min };
writeFileSync(resolve(OUT, 'backdrops.json'), `${JSON.stringify(out, null, 2)}\n`);
