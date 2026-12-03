// @vitest-environment jsdom
/**
 * VinaX AI connectors on the page: the + menu's switches, the tool-call rows
 * of a reply, the stream's `tool` and `action` events, and what a message
 * carries to the Worker.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { chatReducer, initialChat, LOCAL_REPLY, LOCAL_USER, type ChatState } from './chatState';
import { PlusMenu } from './PlusMenu';
import { ToolCalls, toolLine } from './ToolCalls';
import { usePrefs } from './prefs';
import { toggleConnector } from './ConnectorsSettings';
import type { ToolCall } from './types';

afterEach(cleanup);

const call = (over: Partial<ToolCall> = {}): ToolCall => ({ id: 'c1', connector: 'vinax-music', connectorName: 'VinaX Music', name: 'search_songs', input: '{"query":"raavana"}', output: '1. Raavana — Divya Kumar', status: 'done', ms: 420, ...over });

describe('the + menu lists connectors as switches', () => {
  it('shows each connector with its switch, toggles it, and offers Manage connectors…', () => {
    const onToggle = vi.fn();
    const onManage = vi.fn();
    render(<PlusMenu connectors={{ items: [{ id: 'vinax-music', name: 'VinaX Music', sub: 'Search and play', on: true }, { id: 'web', name: 'Web', on: false }], onToggle, onManage }} />);
    fireEvent.click(screen.getByRole('button', { name: 'More options' }));
    const music = screen.getByRole('menuitemcheckbox', { name: /VinaX Music/ });
    expect(music.getAttribute('aria-checked')).toBe('true');
    fireEvent.click(screen.getByRole('menuitemcheckbox', { name: /^Web/ }));
    expect(onToggle).toHaveBeenCalledWith('web', true);
    fireEvent.click(screen.getByRole('menuitem', { name: 'Manage connectors…' }));
    expect(onManage).toHaveBeenCalled();
  });

  it('the device remembers which connectors are on, and a message carries them', () => {
    usePrefs.getState().set({ connectors: [] });
    toggleConnector('vinax-music', true);
    toggleConnector('web', true);
    toggleConnector('vinax-music', false);
    expect(usePrefs.getState().connectors).toEqual(['web']);
    expect(JSON.parse(localStorage.getItem('vinax.vxai.prefs.v1') ?? '{}').connectors).toEqual(['web']);
    usePrefs.getState().set({ connectors: [] });
  });
});

describe('tool calls in a reply', () => {
  it('names what happened and opens to the input and the answer', () => {
    expect(toolLine(call())).toBe('Searched VinaX Music');
    expect(toolLine(call({ status: 'calling' }))).toBe('Searching VinaX Music');
    expect(toolLine(call({ name: 'read_page', connectorName: 'Web' }))).toBe('Read from Web');
    expect(toolLine(call({ name: 'play_music' }))).toBe('Asked VinaX Music to play music');
    expect(toolLine(call({ name: 'lookup', connectorName: 'Notes' }))).toBe('Searched Notes');
    render(<ToolCalls calls={[call(), call({ id: 'c2', name: 'read_page', connectorName: 'Web', status: 'error', output: 'The page answered HTTP 404.' })]} />);
    expect(screen.getByRole('heading', { name: /2 tool calls/ })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Searched VinaX Music/ }));
    expect(screen.getByText('1. Raavana — Divya Kumar')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Read from Web/ }));
    expect(screen.getByText('The page answered HTTP 404.')).toBeTruthy();
    expect(screen.getByText('Problem')).toBeTruthy();
  });

  it('a running call cannot be opened yet', () => {
    render(<ToolCalls calls={[call({ status: 'calling', output: '' })]} />);
    expect((screen.getByRole('button', { name: /Searching VinaX Music/ }) as HTMLButtonElement).disabled).toBe(true);
  });
});

describe('the stream', () => {
  const started = (): ChatState => {
    let s = chatReducer(initialChat(), { type: 'send', text: 'Who sang Raavana?', parentId: null, now: '2026-12-03T10:00:00Z' });
    s = chatReducer(s, { type: 'stream', now: 1, ev: { event: 'meta', data: { conversationId: 'c', userMessageId: 'u1', assistantMessageId: 'a1', model: { id: 'groq:x', name: 'GPT-OSS 120B', provider: 'Groq' }, connectors: ['vinax-music'] } } });
    return s;
  };

  it('a tool event adds a row, its done event fills it in, and the reply keeps the connectors it used', () => {
    let s = started();
    expect(s.messages[LOCAL_USER]).toBeUndefined();
    expect(s.messages[LOCAL_REPLY]).toBeUndefined();
    expect(s.messages.a1.routing?.connectors).toEqual(['vinax-music']);
    s = chatReducer(s, { type: 'stream', now: 2, ev: { event: 'tool', data: call({ status: 'calling', output: '' }) } });
    expect(s.messages.a1.tools).toEqual([expect.objectContaining({ id: 'c1', status: 'calling' })]);
    s = chatReducer(s, { type: 'stream', now: 3, ev: { event: 'tool', data: call() } });
    expect(s.messages.a1.tools).toHaveLength(1);
    expect(s.messages.a1.tools![0]).toMatchObject({ status: 'done', ms: 420 });
    s = chatReducer(s, { type: 'stream', now: 4, ev: { event: 'action', data: { kind: 'music', name: 'play_music', args: { query: 'x' } } } });
    expect(s.messages.a1.tools).toHaveLength(1);
    s = chatReducer(s, { type: 'stream', now: 5, ev: { event: 'text', data: { delta: 'Raavana is sung by Divya Kumar.' } } });
    s = chatReducer(s, { type: 'stream', now: 6, ev: { event: 'done', data: { stopReason: 'end', saved: true } } });
    expect(s.streaming).toBe(false);
    expect(s.messages.a1.text).toBe('Raavana is sung by Divya Kumar.');
  });
});
