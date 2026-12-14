// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { DitherMusicPlayer, type DitherEngine } from './dither-music-player';
import { bandEdges, createSampler } from '@/features/player/ditherEngine';

const engine = (over: Partial<DitherEngine> = {}): DitherEngine => ({
  duration: 200, isPlaying: false, isBuffering: false,
  toggle: vi.fn(), next: vi.fn(), prev: vi.fn(), seek: vi.fn(),
  getCurrentTime: () => 42, getBufferedRatio: () => 0.5, sampleSpectrum: () => ({ bands: new Float32Array(24), bass: 0 }), getBass: () => 0, ...over,
});
const labels = { play: 'Play', pause: 'Pause', prev: 'Previous', next: 'Next' };
const track = { id: 's1', title: 'Srivalli', artist: 'Sid Sriram', artwork: 'https://c.example/a.jpg' };

beforeEach(() => {
  // jsdom has no canvas: the player must work as plain glass.
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('DitherMusicPlayer', () => {
  it('works without a canvas: names its song, and every key drives the engine it was given', () => {
    const e = engine();
    render(<DitherMusicPlayer track={track} engine={e} color="#ffffff" playColor="#04122b" labels={labels} />);
    expect(screen.getByText('Srivalli')).toBeTruthy();
    expect(screen.getByText('Sid Sriram')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Play' }));
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    fireEvent.click(screen.getByRole('button', { name: 'Previous' }));
    expect(e.toggle).toHaveBeenCalledOnce();
    expect(e.next).toHaveBeenCalledOnce();
    expect(e.prev).toHaveBeenCalledOnce();
    // It plays nothing itself.
    expect(document.querySelector('audio')).toBeNull();
  });

  it('says Pause while playing, and the line is a slider the keyboard can move', () => {
    const e = engine({ isPlaying: true });
    const onWindow = vi.fn();
    window.addEventListener('keydown', onWindow);
    render(<DitherMusicPlayer track={track} engine={e} color="#ffffff" playColor="#04122b" labels={labels} header={<h1>Mine</h1>} />);
    expect(screen.getByRole('button', { name: 'Pause' })).toBeTruthy();
    expect(screen.queryByText('Srivalli')).toBeNull();
    const slider = screen.getByRole('slider', { name: 'Seek' });
    expect(slider.getAttribute('aria-valuemax')).toBe('200');
    fireEvent.keyDown(slider, { key: 'ArrowRight' });
    expect(e.seek).toHaveBeenLastCalledWith(47);
    fireEvent.keyDown(slider, { key: 'End' });
    expect(e.seek).toHaveBeenLastCalledWith(200);
    // The app's own arrow-key shortcuts do not seek a second time.
    expect(onWindow).not.toHaveBeenCalled();
    window.removeEventListener('keydown', onWindow);
  });
});

describe('the equaliser’s spectrum', () => {
  it('spreads 24 bands over 40 Hz to 12 kHz, never past the last bin', () => {
    const edges = bandEdges(46.875);
    expect(edges).toHaveLength(24);
    expect(edges.every(([a, b], i) => a <= b && b < 512 && (i === 0 || a >= edges[i - 1][0]))).toBe(true);
    expect(edges[23][1] * 46.875).toBeGreaterThan(11_000);
  });

  it('follows the real sound when there is an analyser, a steady pattern when there is none, and rests when paused', () => {
    let playing = true;
    let t = 1;
    const loudBass = (out: Uint8Array<ArrayBuffer>) => {
      out.fill(0);
      out.fill(220, 0, 4);
      return 46.875;
    };
    const real = createSampler(() => ({ playing, at: t }), () => loudBass);
    for (let i = 0; i < 30; i += 1) real.sample(0.016);
    const { bands, bass } = real.sample(0.016);
    expect(bass).toBeGreaterThan(0.5);
    expect(bands[20]).toBe(0);
    const made = createSampler(() => ({ playing, at: t }), () => null);
    for (let i = 0; i < 30; i += 1) { t += 0.016; made.sample(0.016); }
    expect(Math.max(...made.sample(0.016).bands)).toBeGreaterThan(0.3);
    playing = false;
    for (let i = 0; i < 200; i += 1) made.sample(0.016);
    expect(Math.max(...made.sample(0.016).bands)).toBeLessThan(0.01);
  });
});
