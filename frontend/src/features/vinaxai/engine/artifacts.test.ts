/**
 * VinaX AI — the page's artifact parser keeps the contract the Worker's
 * does: every case in shared/artifact-vectors.json.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { artifactsOf, downloadName, hasPreview, mayHaveArtifacts } from './artifacts';

interface Vectors { cases: Array<{ why: string; text: string; artifacts: Array<{ id: string; type: string; title: string; language: string | null; first: string; incomplete: boolean }> }> }
const vectors = JSON.parse(readFileSync(fileURLToPath(new URL('../../../../../shared/artifact-vectors.json', import.meta.url)), 'utf8')) as Vectors;

describe('the shared artifact contract', () => {
  for (const c of vectors.cases) {
    it(c.why, () => {
      const got = artifactsOf(c.text).map((a) => ({ id: a.id, type: a.type, title: a.title, language: a.language, first: a.content.split('\n')[0], incomplete: a.incomplete }));
      expect(got).toEqual(c.artifacts);
    });
  }
});

describe('page helpers', () => {
  it('spots the new format and names downloads by type', () => {
    expect(mayHaveArtifacts('```python id=x title="X"\nprint(1)\n```')).toBe(true);
    expect(downloadName({ type: 'csv', title: 'My Budget', language: null, id: 'b' })).toEqual({ name: 'my-budget.csv', mime: 'text/csv' });
    expect(downloadName({ type: 'code', title: 'Renamer', language: 'python', id: 'r' }).name).toBe('renamer.py');
    expect(hasPreview('slides')).toBe(true);
    expect(hasPreview('code')).toBe(false);
  });
});
