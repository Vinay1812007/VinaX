// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import FeedbackSheet from './FeedbackSheet';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const open = () =>
  render(
    <MemoryRouter>
      <FeedbackSheet onClose={() => {}} />
    </MemoryRouter>,
  );

describe('Ideas & bugs: My reports (1.35.7)', () => {
  it('lists what this device sent with its status step and the team reply', async () => {
    const fetchMock = vi.fn(async () =>
      new Response(JSON.stringify({ reports: [
        { id: 2, at: '2026-12-18T05:00:00Z', kind: 'bug', message: 'Song stops after a call', status: 'resolved', reply: { at: '2026-12-18', text: 'Fixed in 1.35.7' }, resolvedAt: '2026-12-18T08:00:00Z' },
        { id: 1, at: '2026-12-10T05:00:00Z', kind: 'idea', message: 'More Bollywood albums', status: 'read', reply: null, resolvedAt: null },
      ] }), { status: 200, headers: { 'content-type': 'application/json' } }),
    );
    vi.stubGlobal('fetch', fetchMock);
    open();
    fireEvent.click(screen.getByRole('button', { name: 'My reports' }));
    expect(await screen.findByText('Song stops after a call')).toBeTruthy();
    expect(String((fetchMock.mock.calls[0] as unknown[])[0])).toContain('/api/feedback-status');
    const lists = screen.getAllByRole('list', { name: /Status:/ });
    expect(lists[0].getAttribute('aria-label')).toBe('Status: Fixed');
    expect(lists[1].getAttribute('aria-label')).toBe('Status: Seen by the team');
    expect(screen.getByText('Fixed in 1.35.7')).toBeTruthy();
  });

  it('says so when nothing was sent, and offers to write one', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ reports: [] }), { status: 200 })));
    open();
    fireEvent.click(screen.getByRole('button', { name: 'My reports' }));
    expect(await screen.findByText(/Nothing sent from this device yet/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Write one' }));
    expect(screen.getByLabelText('Your message')).toBeTruthy();
  });

  it('offers a retry when the list cannot be read', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('offline'); }));
    open();
    fireEvent.click(screen.getByRole('button', { name: 'My reports' }));
    expect(await screen.findByRole('button', { name: 'Try again' })).toBeTruthy();
  });
});
