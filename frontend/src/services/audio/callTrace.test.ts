import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setCallTraceSink, traceEnd, traceOpen, traceStart, traceStep } from './callTrace';

describe('call timeline (1.35.6)', () => {
  const lines: string[] = [];
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(0);
    lines.length = 0;
    setCallTraceSink((l) => lines.push(l));
  });
  afterEach(() => {
    traceEnd('user');
    setCallTraceSink(null);
    vi.useRealTimers();
  });

  it('writes the steps with their seconds since the start, once, when it ends', () => {
    traceStart('C');
    vi.advanceTimersByTime(400);
    traceStart('P'); // already open: just a step
    vi.advanceTimersByTime(34_800);
    traceStep('E');
    traceStep('A');
    traceStep('R:NotAllowedError');
    traceStep('L');
    traceEnd('ok');
    traceEnd('ok');
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatch(/^v=\S+ C0\.0 P0\.4 E35\.2 A35\.2 R:NotAllowedError35\.2 L35\.2 =ok$/);
    expect(traceOpen()).toBe(false);
  });

  it('steps without an open timeline are dropped', () => {
    traceStep('L');
    traceEnd('ok');
    expect(lines).toEqual([]);
  });

  it('gives up after 15 minutes and stays short', () => {
    traceStart('P');
    for (let i = 0; i < 200; i += 1) traceStep('T');
    vi.advanceTimersByTime(15 * 60_000);
    expect(lines).toHaveLength(1);
    expect(lines[0].length).toBeLessThanOrEqual(300);
    expect(lines[0]).toMatch(/=timeout$/);
  });
});
