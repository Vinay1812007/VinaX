// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

vi.mock('@/store/toastStore', () => ({ toast: vi.fn() }));
import { Reply, UserMessage, type BranchInfo } from './Message';
import { ArtifactSlot } from './artifactSlot';
import { branchMap } from '../Thread';
import type { ChatMessage } from '../../engine/types';

afterEach(cleanup);

const msg = (over: Partial<ChatMessage>): ChatMessage => ({
  id: 'r1', parentId: 'u1', role: 'assistant', text: '', thinking: '', thinkingMs: null, model: null, stopReason: 'end', error: null, createdAt: '2026-12-20T10:00:00Z', ...over,
});
const noop = () => undefined;
const reply = (m: ChatMessage, extra: Partial<Parameters<typeof Reply>[0]> = {}) => render(
  <MemoryRouter>
    <Reply m={m} writing={false} branch={null} busy={false} conversationId="c1" canReadAloud={false} onRetry={noop} onContinue={noop} onSelect={noop} {...extra} />
  </MemoryRouter>,
);

describe('a reply', () => {
  it('folds its thinking as "Thought for N seconds" and opens it on a tap', () => {
    reply(msg({ text: 'Answer.', thinking: 'Let me think about ragas.', thinkingMs: 12_300 }));
    const fold = screen.getByRole('button', { name: 'Thought for 12 seconds' });
    expect(fold.getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByText('Let me think about ragas.')).toBeNull();
    fireEvent.click(fold);
    expect(screen.getByText('Let me think about ragas.')).toBeTruthy();
  });

  it('says Thinking while it thinks, with no actions yet', () => {
    reply(msg({ thinking: 'Hmm', stopReason: null }), { writing: true });
    expect(screen.getByRole('button', { name: /Thinking/ })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Copy reply' })).toBeNull();
  });

  it('has Copy, thumbs, Retry and the model label once finished', () => {
    const onRetry = vi.fn();
    reply(msg({ text: 'Yaman is an evening raga.', model: { id: 'm', name: 'GPT-OSS 120B', provider: 'Groq' } }), { onRetry });
    expect(screen.getByRole('button', { name: 'Copy reply' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Good reply' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Bad reply' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(onRetry).toHaveBeenCalledWith('u1');
    expect(screen.getByText('GPT-OSS 120B · Groq')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Read aloud' })).toBeNull();
  });

  it('shows search and tool steps that open', () => {
    reply(msg({
      text: 'Done.',
      sources: { via: 'research', queries: ['yaman history'], items: [{ n: 1, url: 'https://a.example', title: 'A', site: 'a.example' }] },
      tools: [{ id: 't', connector: 'c', connectorName: 'Library', name: 'search_songs', input: '{"q":"x"}', output: 'ok', status: 'done', ms: 900 }],
    }));
    fireEvent.click(screen.getByRole('button', { name: 'Researched 1 searches · 1 sources' }));
    expect(screen.getByText('yaman history')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Used Library · search_songs/ }));
    expect(screen.getByText('{"q":"x"}')).toBeTruthy();
    expect(screen.getByRole('region', { name: 'Sources' })).toBeTruthy();
  });

  it('draws artifacts through the ArtifactSlot, never as inline code', () => {
    const slot = vi.fn((a: { title: string }) => <p>card: {a.title}</p>);
    render(
      <MemoryRouter>
        <ArtifactSlot.Provider value={slot as never}>
          <Reply m={msg({ text: 'Here.\n\n```html id=p title="Tiny page"\n<p>Hi</p>\n```' })} writing={false} branch={null} busy={false} conversationId="c1" canReadAloud={false} onRetry={noop} onContinue={noop} onSelect={noop} />
        </ArtifactSlot.Provider>
      </MemoryRouter>,
    );
    expect(screen.getByText('card: Tiny page')).toBeTruthy();
    expect(slot).toHaveBeenCalledWith(expect.objectContaining({ id: 'p', type: 'html' }), 'r1');
    expect(document.querySelector('.axm-code')).toBeNull();
  });

  it('offers Continue for a reply that was cut short', () => {
    const onContinue = vi.fn();
    reply(msg({ text: 'Part one', stopReason: 'length' }), { onContinue });
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    expect(onContinue).toHaveBeenCalledWith('r1');
  });
});

describe('your message', () => {
  it('edits inline; sending a changed text calls onEdit', () => {
    const onEdit = vi.fn();
    const m = msg({ id: 'u2', parentId: 'r1', role: 'user', text: 'Old question' });
    render(<UserMessage m={m} branch={null} busy={false} onEdit={onEdit} onSelect={noop} />);
    fireEvent.click(screen.getByRole('button', { name: 'Edit message' }));
    const box = screen.getByRole('textbox', { name: 'Edit your message' });
    fireEvent.change(box, { target: { value: 'New question' } });
    fireEvent.keyDown(box, { key: 'Enter' });
    expect(onEdit).toHaveBeenCalledWith(m, 'New question');
  });

  it('Escape cancels an edit without sending', () => {
    const onEdit = vi.fn();
    render(<UserMessage m={msg({ id: 'u2', role: 'user', text: 'Q' })} branch={null} busy={false} onEdit={onEdit} onSelect={noop} />);
    fireEvent.click(screen.getByRole('button', { name: 'Edit message' }));
    fireEvent.keyDown(screen.getByRole('textbox'), { key: 'Escape' });
    expect(screen.queryByRole('textbox')).toBeNull();
    expect(onEdit).not.toHaveBeenCalled();
  });

  it('moves between versions with ‹ n / m ›', () => {
    const onSelect = vi.fn();
    const branch: BranchInfo = { n: 2, count: 3, prev: 'a', next: 'c' };
    render(<UserMessage m={msg({ id: 'b', role: 'user', text: 'Q' })} branch={branch} busy={false} onEdit={noop} onSelect={onSelect} />);
    expect(screen.getByText('2 / 3')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Previous version' }));
    fireEvent.click(screen.getByRole('button', { name: 'Next version' }));
    expect(onSelect.mock.calls).toEqual([['a'], ['c']]);
  });
});

describe('branchMap', () => {
  it('numbers siblings by time, per parent and role', () => {
    const all: Record<string, ChatMessage> = {
      u1: msg({ id: 'u1', parentId: null, role: 'user', createdAt: '1' }),
      u1b: msg({ id: 'u1b', parentId: null, role: 'user', createdAt: '2' }),
      r1: msg({ id: 'r1', parentId: 'u1', createdAt: '3' }),
    };
    const map = branchMap(all);
    expect(map.get('u1')).toEqual({ n: 1, count: 2, prev: null, next: 'u1b' });
    expect(map.get('u1b')).toEqual({ n: 2, count: 2, prev: 'u1', next: null });
    expect(map.has('r1')).toBe(false);
  });
});
