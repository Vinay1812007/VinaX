// @vitest-environment jsdom
/**
 * The composer's voice slot: the mic and the Live voice button by what the
 * server offers and the draft; the recording bar's states (opening, recording,
 * silent mic, writing it down) with Cancel and Finish; a mic notice with the
 * way to Settings › Voice; and ReadAloudButton's pressed state.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import type { Dictation } from '../../engine/useVoiceDictation';
import type { VoiceInfo } from '../../engine/types';

const h = vi.hoisted(() => ({
  d: null as unknown as Dictation,
  onText: null as null | ((t: string) => void),
  openLive: vi.fn(),
  read: vi.fn(),
  stop: vi.fn(),
}));

vi.mock('../../engine/useVoiceDictation', () => ({
  useVoiceDictation: (onText: (t: string) => void) => { h.onText = onText; return h.d; },
}));
vi.mock('./openLive', () => ({ openLiveCall: h.openLive }));
vi.mock('../../engine/readAloud', async () => {
  const { create } = await import('zustand');
  const useReadAloud = create(() => ({ messageId: null as string | null, phase: 'idle', notice: null as string | null }));
  return {
    useReadAloud,
    readAloud: (id: string, text: string) => { h.read(id, text); useReadAloud.setState({ messageId: id, phase: 'loading' }); return Promise.resolve(); },
    stopReading: () => { h.stop(); useReadAloud.setState({ messageId: null, phase: 'idle' }); },
    dismissReadNotice: () => useReadAloud.setState({ notice: null }),
  };
});

import { clock, VoiceControls } from './VoiceControls';
import { ReadAloudButton } from './ReadAloudButton';

const VOICE: VoiceInfo = { dictation: true, readAloud: true, live: true, voices: ['troy'], liveVoices: ['Kore'] };
const dictation = (patch: Partial<Dictation> = {}): Dictation => ({
  phase: 'idle', seconds: 0, level: 0, silent: false, notice: null, noticeIsMic: false, supported: true,
  start: vi.fn(), finish: vi.fn(), cancel: vi.fn(), dismiss: vi.fn(), ...patch,
});
const view = (props: Partial<{ voice: VoiceInfo | undefined; draft: string; streaming: boolean }> = {}) => render(
  <MemoryRouter>
    <VoiceControls voice={'voice' in props ? props.voice : VOICE} draft={props.draft ?? ''} streaming={props.streaming ?? false} onText={() => undefined} />
  </MemoryRouter>,
);

beforeEach(() => { h.d = dictation(); h.openLive.mockClear(); h.read.mockClear(); h.stop.mockClear(); });
afterEach(cleanup);

describe('voice slot: idle', () => {
  it('shows the mic and, with an empty box, Live voice', () => {
    view();
    fireEvent.click(screen.getByRole('button', { name: 'Dictate' }));
    expect(h.d.start).toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Start Live voice' }));
    expect(h.openLive).toHaveBeenCalledWith(VOICE);
  });

  it('hides Live voice while there is text in the box or a reply is being written', () => {
    const r = view({ draft: 'Hello' });
    expect(screen.queryByRole('button', { name: 'Start Live voice' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Dictate' })).toBeTruthy();
    r.unmount();
    view({ streaming: true });
    expect(screen.queryByRole('button', { name: 'Start Live voice' })).toBeNull();
  });

  it('shows nothing without voice from the server, and only what the owner switched on', () => {
    const r = view({ voice: undefined });
    expect(screen.queryByRole('button')).toBeNull();
    r.unmount();
    const r2 = view({ voice: { ...VOICE, live: false } });
    expect(screen.queryByRole('button', { name: 'Start Live voice' })).toBeNull();
    r2.unmount();
    view({ voice: { ...VOICE, dictation: false } });
    expect(screen.queryByRole('button', { name: 'Dictate' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Start Live voice' })).toBeTruthy();
  });

  it('no mic button where the browser cannot record', () => {
    h.d = dictation({ supported: false });
    view();
    expect(screen.queryByRole('button', { name: 'Dictate' })).toBeNull();
  });

  it('a mic notice says why, links to the voice settings, and can be dismissed', () => {
    h.d = dictation({ notice: 'No microphone was found.', noticeIsMic: true });
    view();
    expect(screen.getByRole('alert').textContent).toContain('No microphone was found.');
    expect(screen.getByRole('link', { name: 'Microphone settings' }).getAttribute('href')).toBe('/vinaxai/settings/voice');
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss' }));
    expect(h.d.dismiss).toHaveBeenCalled();
  });
});

describe('voice slot: the recording bar', () => {
  it('while recording: time, Cancel and Finish', () => {
    h.d = dictation({ phase: 'recording', seconds: 65, level: 0.5 });
    view();
    expect(screen.getByRole('group', { name: 'Dictation' })).toBeTruthy();
    expect(screen.getByRole('status').textContent).toBe('Recording');
    expect(screen.getByText('1:05')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Start Live voice' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Finish dictation' }));
    expect(h.d.finish).toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel dictation' }));
    expect(h.d.cancel).toHaveBeenCalled();
  });

  it('Finish waits while the mic opens and while the words are written down', () => {
    h.d = dictation({ phase: 'starting' });
    const r = view();
    expect(screen.getByRole('status').textContent).toBe('Opening the microphone…');
    expect((screen.getByRole('button', { name: 'Finish dictation' }) as HTMLButtonElement).disabled).toBe(true);
    r.unmount();
    h.d = dictation({ phase: 'transcribing' });
    view();
    expect(screen.getByRole('status').textContent).toBe('Writing it down…');
    expect((screen.getByRole('button', { name: 'Finish dictation' }) as HTMLButtonElement).disabled).toBe(true);
  });

  it('says when the mic gives no sound', () => {
    h.d = dictation({ phase: 'recording', silent: true });
    view();
    expect(screen.getByRole('status').textContent).toBe('No sound from your microphone yet');
  });

  it('dictated words go to the caller (the draft), never sent', () => {
    view();
    h.onText?.('Say OK');
    // The slot only hands the words over; AiApp puts them in the draft.
    expect(h.openLive).not.toHaveBeenCalled();
  });

  it('formats the time', () => {
    expect(clock(0)).toBe('0:00');
    expect(clock(9)).toBe('0:09');
    expect(clock(600)).toBe('10:00');
  });
});

describe('ReadAloudButton', () => {
  it('reads the reply, shows Stop while reading, and stops', async () => {
    render(<ReadAloudButton id="m1" text="A raga is a melodic framework." />);
    const btn = screen.getByRole('button', { name: 'Read aloud' });
    expect(btn.getAttribute('aria-pressed')).toBe('false');
    await act(async () => { fireEvent.click(btn); });
    expect(h.read).toHaveBeenCalledWith('m1', 'A raga is a melodic framework.');
    const stop = screen.getByRole('button', { name: 'Stop reading' });
    expect(stop.getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(stop);
    expect(h.stop).toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Read aloud' })).toBeTruthy();
  });
});
