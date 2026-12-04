/**
 * 1.23 Aurora — the owner console animates with Motion, loaded as the
 * library's UMD build from public/admin/vendor/motion.js (the console has no
 * build step). The vendored copy must be exactly the installed version:
 * after upgrading `motion`, run `npm run gen:admin-motion`.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
// @ts-expect-error — a plain .mjs build script without types
import { buildVendoredMotion } from '../../scripts/admin-motion-core.mjs';

const root = resolve(__dirname, '../..');
const read = (p: string) => readFileSync(resolve(root, p), 'utf8');

describe('the console vendors Motion', () => {
  it('public/admin/vendor/motion.js is the installed motion, byte for byte', () => {
    const version = JSON.parse(read('node_modules/motion/package.json')).version as string;
    const vendored = read('public/admin/vendor/motion.js');
    expect(vendored.split('\n')[0]).toContain(`motion ${version}`);
    expect(vendored).toBe(buildVendoredMotion(version, read('node_modules/motion/dist/motion.js')));
  });

  it('index.html loads it without blocking (async), before core.js; VX.motion waits for it', () => {
    const html = read('public/admin/index.html');
    const tag = html.indexOf('<script src="/admin/vendor/motion.js" async></script>');
    expect(tag).toBeGreaterThan(0);
    expect(tag).toBeLessThan(html.indexOf('<script src="/admin/core.js"></script>'));
    expect(read('public/admin/core.js')).toMatch(/window\.Motion/);
  });

  it('package.json has the generator', () => {
    expect(JSON.parse(read('package.json')).scripts['gen:admin-motion']).toBe('node scripts/admin-motion.mjs');
  });
});
