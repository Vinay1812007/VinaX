/**
 * The microphone and the app's headers: voice search may open it, and no
 * AI service is reachable from the page (VinaX AI and its Live voice went
 * in 1.40).
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const headers = readFileSync(resolve(__dirname, '../../public/_headers'), 'utf8');
const csp = /Content-Security-Policy: (.+)/.exec(headers)![1];

describe('voice in the app headers', () => {
  it('lets the app (and only the app) use the microphone', () => {
    expect(headers).toMatch(/Permissions-Policy: [^\n]*microphone=\(self\)/);
  });
  it('names no AI provider and no artifact sandbox', () => {
    expect(csp).not.toMatch(/generativelanguage|groq|sandbox\.vinaxmusic\.online/);
  });
});
