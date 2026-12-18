/**
 * 1.35.6 — what happens to the song around a phone call, as one short line.
 *
 * Listeners on Android report that the song stays paused after a call even
 * after 1.35.5's retries, and nothing on a desk can make a real call. So the
 * app writes a timeline from the moment a call or an unrequested pause begins
 * until the song plays again, the app is opened, the listener pauses, or
 * 15 minutes pass, and sends it once as a `call-trace` event (consented
 * telemetry only; no song, no text the listener typed):
 *
 *   v=hidden C0 P0.4 E35.2 A35.9 T35.9 R:NotAllowedError36.0 T37.4 L37.5 =ok
 *
 *   C / E   the Android service saw the call begin / end (new APK only)
 *   P       the page's audio paused without being asked
 *   A       the service pressed play
 *   T       the page asked the audio to play
 *   R:x     that play was refused (x = the error's name)
 *   L       the audio is playing again
 *   V       the app came back on screen
 *   m<n> p q  (1.35.7, service) the mode that began the call; the end seen by
 *           the one-second check; a VoIP mode left behind after the call
 *   X:s     (1.35.8) playing, but the sound graph was asleep in state s
 *   B       (1.35.8) it stayed asleep: the song went on without the graph
 *   =ok / =back / =user / =timeout   how it ended
 *
 * The line goes out through a sink the telemetry module sets, so this file
 * imports nothing and costs the first load almost nothing.
 */
let trace: { t0: number; steps: string[] } | null = null;
let timer: ReturnType<typeof setTimeout> | null = null;
let sink: ((line: string) => void) | null = null;

const LIMIT_MS = 15 * 60_000;
const MAX_CHARS = 300;

export function setCallTraceSink(fn: ((line: string) => void) | null): void {
  sink = fn;
}

const vis = (): string => (typeof document !== 'undefined' ? document.visibilityState : 'none');

/** Begin a timeline (a call began, or the audio paused unasked), or add to the open one. */
export function traceStart(step: 'C' | 'P'): void {
  if (!trace) {
    trace = { t0: Date.now(), steps: [`v=${vis()}`] };
    timer = setTimeout(() => traceEnd('timeout'), LIMIT_MS);
  }
  traceStep(step);
}

/** Add a step to the open timeline; nothing when none is open. */
export function traceStep(step: string): void {
  if (!trace) return;
  const s = ((Date.now() - trace.t0) / 1000).toFixed(1);
  trace.steps.push(`${step}${s}`);
}

/** Close the open timeline and send it. */
export function traceEnd(how: 'ok' | 'back' | 'user' | 'timeout'): void {
  if (!trace) return;
  if (timer) clearTimeout(timer);
  timer = null;
  let line = `${trace.steps.join(' ')} =${how}`;
  if (line.length > MAX_CHARS) line = `${line.slice(0, MAX_CHARS - 12)} … =${how}`;
  trace = null;
  try {
    sink?.(line);
  } catch {
    /* diagnostics never affect playback */
  }
}

export function traceOpen(): boolean {
  return trace !== null;
}
