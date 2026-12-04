// Writes public/admin/vendor/motion.js from node_modules/motion (see admin-motion-core.mjs).
// Run after upgrading motion: npm run gen:admin-motion (adminMotion.test.ts fails until you do).
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildVendoredMotion } from './admin-motion-core.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const pkg = JSON.parse(readFileSync(join(ROOT, 'node_modules/motion/package.json'), 'utf8'));
const dist = readFileSync(join(ROOT, 'node_modules/motion/dist/motion.js'), 'utf8');
writeFileSync(join(ROOT, 'public/admin/vendor/motion.js'), buildVendoredMotion(pkg.version, dist));
console.log(`admin-motion: public/admin/vendor/motion.js (motion ${pkg.version})`);
