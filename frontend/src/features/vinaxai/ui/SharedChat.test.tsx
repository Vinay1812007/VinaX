// @vitest-environment jsdom
/** The shared chat page draws replies with the chat's own renderer: safe links, HTML as text, citation chips, artifact cards. */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router-dom';

vi.mock('@/store/toastStore', () => ({ toast: vi.fn() }));
import { SharedChat } from './SharedChat';

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

const REPLY = [
  'Here is **bold** and <img src=x onerror="alert(1)"> as text [1].',
  '',
  '[bad](javascript:alert(1)) [good](https://example.com)',
  '',
  '<artifact identifier="page" type="html" title="A small page">',
  '<p>hi</p>',
  '</artifact>',
].join('\n');

function serve(): void {
  vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({
    share: {
      id: 'S1', title: 'Raga notes', createdAt: '2026-12-20T10:00:00Z', updatedAt: '2026-12-20T10:00:00Z',
      messages: [
        { role: 'user', text: 'Tell me', createdAt: '2026-12-20T10:00:00Z' },
        {
          role: 'assistant', text: REPLY, createdAt: '2026-12-20T10:00:01Z',
          sources: { items: [{ n: 1, title: 'Ragas', site: 'example.org', url: 'https://example.org/ragas' }, { n: 2, title: 'Bad', site: 'x', url: 'javascript:alert(2)' }] },
        },
      ],
    },
  }), { status: 200 })));
}

describe('<SharedChat />', () => {
  it('renders Markdown safely, with citation chips, web-only source links and a read-only artifact card', async () => {
    serve();
    const { container } = render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <MemoryRouter initialEntries={['/vinaxai/share/S1']}>
          <Routes><Route path="/vinaxai/share/:shareId" element={<SharedChat />} /></Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    );
    expect(await screen.findByRole('heading', { level: 1, name: 'Raga notes' })).toBeTruthy();
    await waitFor(() => expect(container.querySelector('strong')?.textContent).toBe('bold'));
    expect(container.querySelector('img, script')).toBeNull();
    expect(container.textContent).toContain('<img src=x onerror="alert(1)">');
    const hrefs = [...container.querySelectorAll('a')].map((a) => a.getAttribute('href'));
    expect(hrefs).toContain('https://example.com');
    expect(hrefs).toContain('https://example.org/ragas');
    expect(hrefs.some((h) => h?.startsWith('javascript:'))).toBe(false);
    expect(container.querySelector('.axm-cite')?.textContent).toBe('1');
    expect(screen.getByRole('group', { name: 'A small page' })).toBeTruthy();
    expect(container.textContent).not.toContain('<p>hi</p>');
  });
});
