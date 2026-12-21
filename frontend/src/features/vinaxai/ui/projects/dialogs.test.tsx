// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import type { ReactNode } from 'react';
import { MoveToProjectDialog } from './MoveToProjectDialog';
import { ShareDialog } from './ShareDialog';

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

const wrap = (ui: ReactNode) => render(
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><MemoryRouter>{ui}</MemoryRouter></QueryClientProvider>,
);
const SHARE = { id: 'S1', conversationId: 'c1', title: 'Raga Yaman', messageCount: 4, createdAt: '2026-12-20T10:00:00Z', updatedAt: '2026-12-20T10:00:00Z' };

interface Call { url: string; method: string; body: unknown }
function server(answer: (c: Call) => unknown): Call[] {
  const calls: Call[] = [];
  vi.stubGlobal('fetch', vi.fn(async (url: string, init: RequestInit = {}) => {
    const c = { url, method: init.method ?? 'GET', body: init.body ? JSON.parse(String(init.body)) : null };
    calls.push(c);
    const out = answer(c);
    return new Response(JSON.stringify(out), { status: out && typeof out === 'object' && 'error' in out ? 429 : 200 });
  }));
  return calls;
}

describe('ShareDialog', () => {
  it('makes a link, then updates it and stops sharing', async () => {
    let shared = false;
    const calls = server((c) => {
      if (c.method === 'POST') { shared = true; return { share: SHARE }; }
      if (c.method === 'DELETE') { shared = false; return { ok: true }; }
      return { items: shared ? [SHARE] : [] };
    });
    wrap(<ShareDialog conversationId="c1" open onClose={() => undefined} />);
    expect(screen.getByRole('dialog', { name: 'Share chat' })).toBeTruthy();
    fireEvent.click(await screen.findByRole('button', { name: 'Create link' }));
    const link = await screen.findByRole('textbox', { name: 'Link' });
    expect((link as HTMLInputElement).value).toMatch(/\/vinaxai\/share\/S1$/);
    expect(calls.find((c) => c.method === 'POST')).toMatchObject({ url: '/api/ai/shares', body: { conversationId: 'c1' } });
    expect(calls[0].url).toBe('/api/ai/shares?conversation=c1');

    fireEvent.click(screen.getByRole('button', { name: 'Update link' }));
    expect(await screen.findByText('The link now shows the chat as it is.')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Stop sharing' }));
    await screen.findByRole('button', { name: 'Create link' });
    expect(calls.some((c) => c.method === 'DELETE' && c.url === '/api/ai/shares/S1')).toBe(true);
  });

  it('a refusal shows in plain words', async () => {
    server((c) => (c.method === 'POST' ? { error: 'rate_limited' } : { items: [] }));
    wrap(<ShareDialog conversationId="c1" open onClose={() => undefined} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Create link' }));
    expect((await screen.findByRole('alert')).textContent).toBe('Too many changes at once. Wait a minute and try again.');
  });

  it('closed, it renders nothing', () => {
    server(() => ({ items: [] }));
    wrap(<ShareDialog conversationId="c1" open={false} onClose={() => undefined} />);
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});

describe('MoveToProjectDialog', () => {
  const projects = { items: [
    { id: 'p1', name: 'Exam revision', description: null, instructions: null, starred: false, createdAt: '', updatedAt: '' },
    { id: 'p2', name: 'Songwriting', description: null, instructions: null, starred: false, createdAt: '', updatedAt: '' },
  ] };

  it('moves the chat into the picked project and closes', async () => {
    const onClose = vi.fn();
    const calls = server((c) => (c.method === 'PATCH' ? { conversation: { id: 'c1' } } : projects));
    wrap(<MoveToProjectDialog conversationId="c1" currentProjectId="p1" open onClose={onClose} />);
    const current = await screen.findByRole('button', { name: /Exam revision/ });
    expect(current.getAttribute('aria-current')).toBe('true');
    fireEvent.click(screen.getByRole('button', { name: 'Songwriting' }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(calls.find((c) => c.method === 'PATCH')).toMatchObject({ url: '/api/ai/conversations/c1', body: { projectId: 'p2' } });
  });

  it('"No project" takes it out of projects', async () => {
    const calls = server((c) => (c.method === 'PATCH' ? { conversation: { id: 'c1' } } : projects));
    wrap(<MoveToProjectDialog conversationId="c1" currentProjectId="p1" open onClose={() => undefined} />);
    fireEvent.click(await screen.findByRole('button', { name: 'No project' }));
    await waitFor(() => expect(calls.find((c) => c.method === 'PATCH')).toMatchObject({ body: { projectId: null } }));
  });

  it('with no projects, it points to making one', async () => {
    server(() => ({ items: [] }));
    wrap(<MoveToProjectDialog conversationId="c1" currentProjectId={null} open onClose={() => undefined} />);
    expect(await screen.findByRole('link', { name: 'Make a project' })).toBeTruthy();
  });
});
