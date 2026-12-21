// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

vi.mock('@/store/toastStore', () => ({ toast: vi.fn() }));
import { Markdown, safeUrl } from './Markdown';
import { PARTS } from './parts';
import type { Source } from '../../engine/types';

afterEach(cleanup);
const html = (md: string, sources?: Source[]) => render(<MemoryRouter><Markdown text={md} sources={sources} parts={PARTS} /></MemoryRouter>).container;

describe('<Markdown />: model output is untrusted', () => {
  it('shows raw HTML as text, never as elements', () => {
    const c = html('Hello <img src=x onerror="alert(1)"> and <script>alert(2)</script>\n\n<div onclick="x()">block</div>');
    expect(c.querySelector('img, script, div[onclick]')).toBeNull();
    expect(c.textContent).toContain('<img src=x onerror="alert(1)">');
    expect(c.textContent).toContain('<div onclick="x()">block</div>');
  });

  it('keeps only web and mail links, opening in a new tab', () => {
    const c = html('[a](javascript:alert(1)) [b](data:text/html,x) [c](/admin) [d](https://example.com) [e](mailto:x@example.com)');
    const links = [...c.querySelectorAll('a')];
    expect(links.map((a) => a.getAttribute('href'))).toEqual(['https://example.com', 'mailto:x@example.com']);
    for (const a of links) expect(a.getAttribute('rel')).toBe('noopener noreferrer nofollow');
    expect(safeUrl(' HTTPS://x.dev ')).toBe('HTTPS://x.dev');
    expect(safeUrl('vbscript:x')).toBe('');
  });

  it('never loads an image: it becomes a link', () => {
    const c = html('![a chart](https://tracker.example/pixel.png)');
    expect(c.querySelector('img')).toBeNull();
    expect(c.querySelector('a')?.getAttribute('href')).toBe('https://tracker.example/pixel.png');
  });

  it('renders GFM and code blocks with a language label, Wrap and Copy', () => {
    const c = html('| a | b |\n|---|---|\n| 1 | 2 |\n\n- [x] done\n\n~~old~~\n\n```python\nprint("hi")\n```');
    expect(c.querySelector('table td')?.textContent).toBe('1');
    expect(c.querySelector('input[type="checkbox"]')).not.toBeNull();
    expect(c.querySelector('del')?.textContent).toBe('old');
    expect(c.querySelector('.axm-code-lang')?.textContent).toBe('python');
    expect(c.querySelector('.axm-code pre code')?.textContent).toBe('print("hi")');
    const wrap = [...c.querySelectorAll('button')].find((b) => b.textContent === 'Wrap')!;
    fireEvent.click(wrap);
    expect(wrap.getAttribute('aria-pressed')).toBe('true');
    expect(c.querySelector('.axm-code.is-wrapped')).not.toBeNull();
  });

  it('copies a table as CSV', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.assign(navigator, { clipboard: { writeText } });
    const c = html('| name | note |\n|---|---|\n| Yaman | evening, calm |');
    fireEvent.click([...c.querySelectorAll('button')].find((b) => b.textContent?.includes('Copy as CSV'))!);
    await waitFor(() => expect(writeText).toHaveBeenCalledWith('name,note\nYaman,"evening, calm"'));
  });

  it('turns [n] into a citation chip when source n exists; shows the source on focus', () => {
    const sources: Source[] = [{ n: 1, url: 'https://a.example/x', title: 'About Yaman', site: 'a.example' }];
    const c = html('Yaman is an evening raga [1] and [7] stays.', sources);
    const chip = c.querySelector('a.axm-cite')!;
    expect(chip.getAttribute('href')).toBe('https://a.example/x');
    expect(chip.getAttribute('aria-label')).toBe('Source 1: About Yaman, a.example');
    expect(c.textContent).toContain('[7]');
    fireEvent.focus(chip);
    expect(c.querySelector('[role="tooltip"]')?.textContent).toContain('About Yaman');
  });

  it('shows a playlist block as a card and bad question JSON as code', () => {
    const c = html('```vinax-playlist\ntitle: Evening\nKun Faya Kun — A. R. Rahman\nTum Hi Ho — Arijit Singh\n```\n\n```questions\nnot json\n```');
    expect(c.querySelector('.axm-playlist strong')?.textContent).toBe('Evening');
    expect(c.querySelectorAll('.axm-playlist-list li')).toHaveLength(2);
    expect(c.querySelector('.axm-code-lang')?.textContent).toBe('json');
  });

  it('draws maths once KaTeX has loaded, and keeps prices as prices', async () => {
    const c = html('Area is $\\pi r^2$ and tickets cost $5 and $10.\n\n$$\nE = mc^2\n$$');
    await waitFor(() => expect(c.querySelector('.axm-math .katex')).not.toBeNull(), { timeout: 5000 });
    expect(c.querySelector('.axm-math-display .katex-display')).not.toBeNull();
    expect(c.querySelector('math')).not.toBeNull();
    expect(c.textContent).toContain('tickets cost $5 and $10.');
  });
});
