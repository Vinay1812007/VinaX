/**
 * The live listening simulation — on demand only, and it talks to the real
 * catalogue. Run it from `frontend/`:
 *
 *   npx vitest run --config eval/live/vitest.config.ts
 *
 * SIM_CATALOGUE names the catalogue base (default: the production one).
 * SIM_PLAYS, SIM_DAYS and SIM_SEED size the run (see autoplay-live.sim.ts).
 */
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

const here = (p: string): string => fileURLToPath(new URL(p, import.meta.url));

export default defineConfig({
  root: here('../..'),
  define: {
    __APP_VERSION__: JSON.stringify('simulation'),
    'import.meta.env.VITE_API_BASES': JSON.stringify(process.env.SIM_CATALOGUE ?? 'https://www.vinaxmusic.online/api/cat'),
  },
  resolve: { alias: { '@': here('../../src') } },
  test: {
    include: ['eval/live/**/*.sim.ts'],
    environment: 'jsdom',
    pool: 'forks',
    testTimeout: 30 * 60_000,
    hookTimeout: 60_000,
    reporters: ['default'],
    passWithNoTests: false,
  },
});
