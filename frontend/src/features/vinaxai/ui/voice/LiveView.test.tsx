// @vitest-environment jsdom
/**
 * The redesigned Live voice view (ported from the old view's tests): the
 * loudspeaker / earpiece button only in an Android app that has the route
 * plugin, remembered; an older app says how to get it; the web shows neither.
 * The pickers behind Voice options, captions, the slim bar in the background,
 * music muting the mic, sharing, the keepalive transcript, and the wording.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';

const h = vi.hoisted(() => ({
  cap: { native: true, plugin: true },
  route: 'speaker' as string | null,
  opts: null as null | { speaker?: boolean; language?: string; voice?: string },
  setOptions: vi.fn(),
  state: 'listening',
  setSpeaker: vi.fn(async (on: boolean) => (on ? 'speaker' : 'earpiece')),
  muted: [] as boolean[],
  turns: [] as Array<{ role: 'user' | 'assistant'; text: string }>,
  model: null as null | { id: string; name: string },
  keep: vi.fn((_path: string, _body: string) => true),
  save: vi.fn(),
}));

vi.mock('@capacitor/core', () => ({
  Capacitor: {
    isNativePlatform: () => h.cap.native,
    isPluginAvailable: (name: string) => h.cap.native && h.cap.plugin && name === 'VinaxAudioRoute',
    getPlatform: () => (h.cap.native ? 'android' : 'web'),
  },
  registerPlugin: () => ({}),
}));
vi.mock('../../engine/musicHold', () => ({ holdMusic: () => () => undefined }));
vi.mock('../../engine/api', () => ({ saveLiveTranscript: h.save, voiceNotice: (c: string) => c }));
vi.mock('../../engine/keepOnLeave', () => ({ sendKeepalive: h.keep, transcriptKeepaliveBody: (b: unknown) => JSON.stringify(b) }));
vi.mock('../../engine/live/liveSession', () => ({
  LiveSession: class {
    transcript = { turns: () => h.turns };
    model = h.model;
    search = false;
    constructor(opts: { speaker?: boolean; search?: boolean }, private readonly cb: { onRoute?(r: string | null): void; onState(s: string): void }) {
      h.opts = opts;
      this.search = !!opts.search;
    }
    setOptions = h.setOptions;
    async start() {
      this.cb.onState(h.state);
      if (h.cap.native && h.cap.plugin) this.cb.onRoute?.(h.route);
    }
    setSpeaker = async (on: boolean) => {
      const r = await h.setSpeaker(on);
      this.cb.onRoute?.(r);
      return r;
    };
    stop() { /* */ }
    setMuted(m: boolean) { h.muted.push(m); }
    sendFrame() { return true; }
    async setSearch() { /* */ }
    async switchMic() { /* */ }
  },
}));

import LiveView, { endMessage, statusOf } from './LiveView';
import { PREFS_KEY, usePrefs } from '../../engine/prefs';
import { usePlayerStore } from '@/store/playerStore';

const view = () => render(<LiveView conversationId={null} parentMessageId={null} thinking={false} voice="Kore" model="auto" micId="" onClose={() => undefined} />);

beforeEach(() => {
  h.cap.native = true;
  h.cap.plugin = true;
  h.route = 'speaker';
  h.setSpeaker.mockClear();
  h.setOptions.mockClear();
  h.state = 'listening';
  h.turns = [];
  h.model = null;
  h.keep.mockClear();
  h.save.mockClear();
  localStorage.clear();
  usePrefs.getState().set({ liveSpeaker: true });
});
afterEach(cleanup);

describe('Live voice: the loudspeaker button', () => {
  it('shows in the app with the plugin, starts on the loudspeaker, and remembers a switch to the earpiece', async () => {
    view();
    const btn = await screen.findByRole('button', { name: 'Loudspeaker' });
    expect(h.opts?.speaker).toBe(true);
    expect(btn.getAttribute('aria-pressed')).toBe('true');
    await act(async () => { fireEvent.click(btn); });
    expect(h.setSpeaker).toHaveBeenCalledWith(false);
    expect(screen.getByRole('button', { name: 'Loudspeaker' }).getAttribute('aria-pressed')).toBe('false');
    expect(usePrefs.getState().liveSpeaker).toBe(false);
    expect(JSON.parse(localStorage.getItem(PREFS_KEY) ?? '{}').liveSpeaker).toBe(false);
    expect(screen.queryByText(/Update the VinaX app/)).toBeNull();
  });

  it('starts on the earpiece when that was the last choice', async () => {
    usePrefs.getState().set({ liveSpeaker: false });
    h.route = 'earpiece';
    view();
    const btn = await screen.findByRole('button', { name: 'Loudspeaker' });
    expect(h.opts?.speaker).toBe(false);
    expect(btn.getAttribute('aria-pressed')).toBe('false');
  });

  it('an app built before the plugin: no button, and a line saying an update brings it', async () => {
    h.cap.plugin = false;
    view();
    await screen.findByText(/Update the VinaX app to switch between the loudspeaker and the earpiece/);
    expect(screen.queryByRole('button', { name: 'Loudspeaker' })).toBeNull();
  });

  it('the web: neither', async () => {
    h.cap.native = false;
    view();
    await screen.findByRole('button', { name: 'End' });
    expect(screen.queryByRole('button', { name: 'Loudspeaker' })).toBeNull();
    expect(screen.queryByText(/Update the VinaX app/)).toBeNull();
  });
});

describe('Live voice: model, voice and language pickers, captions', () => {
  const info = {
    dictation: true, readAloud: true, live: true, voices: ['troy'], liveVoices: ['Kore', 'Puck'],
    liveModels: [{ id: 'gemini-3.8-live', name: 'Gemini 3.8 Live' }],
    liveLanguages: [{ code: 'en', name: 'English', native: 'English' }, { code: 'te', name: 'Telugu', native: 'తెలుగు' }],
  };
  const withInfo = () => render(<LiveView conversationId={null} parentMessageId={null} thinking={false} voice="Kore" model="auto" micId="" voiceInfo={info} onClose={() => undefined} />);

  it('shows the pickers while it is still connecting, and a choice is remembered and applied to the call', async () => {
    h.cap.native = false;
    h.state = 'connecting';
    usePrefs.getState().set({ liveLanguage: 'en' });
    withInfo();
    await screen.findByText('Connecting…');
    expect(h.opts).toMatchObject({ language: 'en', voice: 'Kore' });
    // The pickers sit behind Voice options.
    expect(screen.queryByRole('combobox', { name: 'Voice' })).toBeNull();
    const options = screen.getByRole('button', { name: 'Voice options' });
    fireEvent.click(options);
    expect(options.getAttribute('aria-expanded')).toBe('true');
    const voice = screen.getByRole('combobox', { name: 'Voice' });
    expect(screen.getByRole('option', { name: 'Puck · Upbeat' })).toBeTruthy();
    fireEvent.change(voice, { target: { value: 'Puck' } });
    expect(h.setOptions).toHaveBeenLastCalledWith({ voice: 'Puck' });
    expect(usePrefs.getState().liveVoice).toBe('Puck');
    fireEvent.change(screen.getByRole('combobox', { name: 'Language' }), { target: { value: 'te' } });
    expect(h.setOptions).toHaveBeenLastCalledWith({ language: 'te' });
    expect(usePrefs.getState().liveLanguage).toBe('te');
    fireEvent.change(screen.getByRole('combobox', { name: 'Model' }), { target: { value: 'gemini-3.8-live' } });
    expect(h.setOptions).toHaveBeenLastCalledWith({ model: 'gemini-3.8-live' });
    expect(usePrefs.getState().liveModel).toBe('gemini-3.8-live');
  });

  it('the captions button hides and shows what is said, and is remembered', async () => {
    h.cap.native = false;
    usePrefs.getState().set({ liveCaptions: true });
    withInfo();
    const cc = await screen.findByRole('button', { name: 'Captions' });
    expect(cc.getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(cc);
    expect(usePrefs.getState().liveCaptions).toBe(false);
    expect(screen.getByRole('button', { name: 'Captions' }).getAttribute('aria-pressed')).toBe('false');
  });
});

describe('Live voice: in the background, with music, and showing things', () => {
  beforeEach(() => { h.cap.native = false; h.muted.length = 0; act(() => { usePlayerStore.setState({ isPlaying: false }); }); });

  it('the arrow sends the call to the background; the small bar opens it again or ends it', async () => {
    const onMinimize = vi.fn();
    const onExpand = vi.fn();
    const onClose = vi.fn();
    const r = render(<LiveView conversationId={null} parentMessageId={null} thinking={false} voice="Kore" model="auto" micId="" onClose={onClose} onMinimize={onMinimize} onExpand={onExpand} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Keep talking while you browse' }));
    expect(onMinimize).toHaveBeenCalled();
    r.rerender(<LiveView conversationId={null} parentMessageId={null} thinking={false} voice="Kore" model="auto" micId="" onClose={onClose} onMinimize={onMinimize} onExpand={onExpand} minimized />);
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByRole('region', { name: 'Live voice' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /^Live voice/ }));
    expect(onExpand).toHaveBeenCalled();
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'End' })); });
    expect(onClose).toHaveBeenCalledWith(null);
  });

  it('music starting mutes the mic; it stopping unmutes it; asks for music control', async () => {
    view();
    expect(h.opts).toMatchObject({ music: true });
    await act(async () => { usePlayerStore.setState({ isPlaying: true }); });
    expect(screen.getByRole('status').textContent).toBe('Muted while music plays');
    expect(h.muted).toEqual([true]);
    await act(async () => { usePlayerStore.setState({ isPlaying: false }); });
    expect(h.muted).toEqual([true, false]);
  });

  it('offers the camera and a photo (screen sharing only where the browser has it)', async () => {
    view();
    expect(await screen.findByRole('button', { name: 'Show a photo' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Share screen' })).toBeNull();
  });

  it('the page closing mid-call sends the transcript with keepalive, once; going to the background does not', async () => {
    h.model = { id: 'live:gemini', name: 'Gemini Live' };
    h.turns = [{ role: 'user', text: 'Hi' }, { role: 'assistant', text: 'Hello!' }];
    const onClose = vi.fn();
    render(<LiveView conversationId={null} parentMessageId={null} thinking={false} voice="Kore" model="auto" micId="" onClose={onClose} />);
    await screen.findByRole('button', { name: 'End' });
    document.dispatchEvent(new Event('visibilitychange'));
    expect(h.keep).not.toHaveBeenCalled();
    window.dispatchEvent(new Event('pagehide'));
    window.dispatchEvent(new Event('pagehide'));
    expect(h.keep).toHaveBeenCalledTimes(1);
    expect(h.keep.mock.calls[0][0]).toBe('/live-transcript');
    expect(JSON.parse(h.keep.mock.calls[0][1])).toEqual({ conversationId: null, model: 'live:gemini', turns: h.turns });
    // Back from the page cache: ending the call does not save it a second time.
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'End' })); });
    expect(h.save).not.toHaveBeenCalled();
    expect(onClose).toHaveBeenCalledWith(null);
  });
});

describe('Live voice: web search and wording', () => {
  beforeEach(() => { h.cap.native = false; });

  it('the web search switch sits in Voice options, only when the owner allows it, and is remembered', async () => {
    const r = render(<LiveView conversationId={null} parentMessageId={null} thinking={false} voice="Kore" model="auto" micId="" searchAllowed search onClose={() => undefined} />);
    await screen.findByRole('button', { name: 'End' });
    expect(screen.getByText(/It may search the web for what you ask/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Voice options' }));
    const sw = screen.getByRole('switch', { name: /Search the web/ });
    expect(sw.getAttribute('aria-checked')).toBe('true');
    fireEvent.click(sw);
    expect(screen.getByRole('switch', { name: /Search the web/ }).getAttribute('aria-checked')).toBe('false');
    expect(usePrefs.getState().liveSearch).toBe(false);
    expect(screen.queryByText(/It may search the web/)).toBeNull();
    r.unmount();
    render(<LiveView conversationId={null} parentMessageId={null} thinking={false} voice="Kore" model="auto" micId="" onClose={() => undefined} />);
    await screen.findByRole('button', { name: 'End' });
    expect(screen.queryByRole('button', { name: 'Voice options' })).toBeNull();
  });

  it('says what is happening in short plain words', () => {
    const base = { ended: false, musicMuted: false, muted: false, searching: false, state: 'listening' as const };
    expect(statusOf(base)).toBe('Listening');
    expect(statusOf({ ...base, state: 'speaking' })).toBe('VinaX AI is speaking');
    expect(statusOf({ ...base, searching: true })).toBe('Searching the web…');
    expect(statusOf({ ...base, searching: true, state: 'connecting' })).toBe('Connecting…');
    expect(statusOf({ ...base, muted: true, searching: true })).toBe('Muted');
    expect(statusOf({ ...base, muted: true, musicMuted: true })).toBe('Muted while music plays');
    expect(statusOf({ ...base, ended: true, muted: true })).toBe('Live voice ended');
    expect(endMessage('closed')).toBeNull();
    expect(endMessage('time')).toBe('Live voice stops after about ten minutes. Start again to keep talking.');
    expect(endMessage('dropped')).toBe('The connection dropped. Start again to keep talking.');
    expect(endMessage('failed', 'unsupported')).toBe('Live voice doesn’t work in this browser.');
    expect(endMessage('failed', 'voice_busy')).toBe('voice_busy');
  });
});
