import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  // server/livePages.ts makes pages with the website's SEO engine, whose files import each other as "@/…".
  resolve: { alias: { '@': fileURLToPath(new URL('../frontend/src', import.meta.url)) } },
  test: { exclude: ['**/node_modules/**', '**/dist/**'] },
});
