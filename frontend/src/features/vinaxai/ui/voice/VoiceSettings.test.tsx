// @vitest-environment jsdom
/**
 * Settings › Voice: the choices are remembered on this device; options show
 * only when the server offers them; the loudspeaker default only in the
 * Android app with the route plugin; the mic test hears the mic and says so.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { VoiceInfo } from '../../engine/types';

const h = vi.hoisted(() => ({ route: false, heard: true }));

vi.mock('../../engine/live/audioRoute', () => ({ audioRouteAvailable: () => h.route }));
vi.mock('@/components/useAccount', () => ({ useAccount: () => null }));
vi.mock('../../engine/mic', async (orig) => ({
  ...(await orig<typeof import('../../engine/mic')>()),
  listMics: async () => [{ deviceId: 'a', label: 'Desk mic', virtual: false }, { deviceId: 'b', label: 'BlackHole 2ch', virtual: true }],
  openMic: async () => ({ getTracks: () => [], getAudioTracks: () => [{ label: 'Desk mic' }] }),
  newAudioContext: () => null,
  closeMic: () => undefined,
  watchMic: () => ({ level: () => 0.6, heard: () => h.heard, stop: () => undefined }),
}));

import { VoiceSettings } from './VoiceSettings';
import { PREFS_KEY, usePrefs } from '../../engine/prefs';

const VOICE: VoiceInfo = {
  dictation: true, readAloud: true, live: true, voices: ['troy', 'hannah'], liveVoices: ['Kore', 'Puck'], liveSearch: true,
  liveModels: [{ id: 'live-a', name: 'Live A' }], liveLanguages: [{ code: 'en', name: 'English', native: 'English' }, { code: 'te', name: 'Telugu', native: 'తెలుగు' }],
};
const view = (voice: VoiceInfo = VOICE) => render(<QueryClientProvider client={new QueryClient()}><VoiceSettings voice={voice} /></QueryClientProvider>);

beforeEach(() => {
  h.route = false;
  h.heard = true;
  localStorage.clear();
  usePrefs.getState().set({ voice: 'troy', liveVoice: 'Kore', liveModel: 'auto', liveLanguage: 'en', liveCaptions: true, liveSearch: true, liveSpeaker: true, micId: '' });
});
afterEach(() => { cleanup(); vi.useRealTimers(); });

describe('Settings › Voice', () => {
  it('remembers each choice on this device', async () => {
    view();
    fireEvent.change(screen.getByLabelText('Read aloud voice'), { target: { value: 'hannah' } });
    fireEvent.change(screen.getByLabelText('Live voice'), { target: { value: 'Puck' } });
    fireEvent.change(screen.getByLabelText('Live voice model'), { target: { value: 'live-a' } });
    fireEvent.change(screen.getByLabelText('Live voice language'), { target: { value: 'te' } });
    fireEvent.click(screen.getByRole('switch', { name: /Captions in Live voice/ }));
    fireEvent.click(screen.getByRole('switch', { name: /Search the web in Live voice/ }));
    expect(usePrefs.getState()).toMatchObject({ voice: 'hannah', liveVoice: 'Puck', liveModel: 'live-a', liveLanguage: 'te', liveCaptions: false, liveSearch: false });
    expect(JSON.parse(localStorage.getItem(PREFS_KEY) ?? '{}')).toMatchObject({ voice: 'hannah', liveCaptions: false });
    // The mics are listed by name, a virtual one marked.
    await screen.findByRole('option', { name: 'BlackHole 2ch (virtual)' });
    fireEvent.change(screen.getByLabelText('Microphone'), { target: { value: 'a' } });
    expect(usePrefs.getState().micId).toBe('a');
  });

  it('shows only what the server offers; no loudspeaker default on the web', () => {
    view({ ...VOICE, live: false, liveSearch: false, liveModels: [] });
    expect(screen.queryByLabelText('Live voice model')).toBeNull();
    expect(screen.queryByRole('switch', { name: /Search the web/ })).toBeNull();
    expect(screen.queryByRole('switch', { name: /Captions/ })).toBeNull();
    expect(screen.queryByRole('switch', { name: /loudspeaker/ })).toBeNull();
    expect(screen.getByLabelText('Read aloud voice')).toBeTruthy();
  });

  it('in the Android app: the loudspeaker default', () => {
    h.route = true;
    view();
    const sw = screen.getByRole('switch', { name: /Start on the loudspeaker/ });
    expect(sw.getAttribute('aria-checked')).toBe('true');
    fireEvent.click(sw);
    expect(usePrefs.getState().liveSpeaker).toBe(false);
  });

  it('the mic test hears the mic, then says it works', async () => {
    view();
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Test microphone' })); });
    await screen.findByRole('status', { name: 'Hearing sound' });
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Stop test' })); });
    expect(screen.getByText('“Desk mic” works.')).toBeTruthy();
  });

  it('a silent mic: the test says no sound is coming from it', async () => {
    h.heard = false;
    view();
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Test microphone' })); });
    await screen.findByRole('status', { name: 'No sound yet' });
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Stop test' })); });
    expect(screen.getByText(/No sound is coming from “Desk mic”\. Choose another one above\./)).toBeTruthy();
  });

  it('without voice from the server, says so', () => {
    render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><VoiceSettings voice={undefined} /></QueryClientProvider>);
    expect(screen.getByText('Loading…')).toBeTruthy();
  });
});
