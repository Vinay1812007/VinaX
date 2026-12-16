/**
 * 1.35 — what the listener chose for notifications on this device: on, off,
 * or quiet until a time.
 *
 * Permission alone never said this. A browser keeps "granted" after the
 * switch in Settings is turned off, so the start-up sync subscribed the
 * device again five seconds after the next visit; and the Android app's
 * switch and its "Mute for 7 days" only stopped the in-app copy while pushes
 * kept arriving. Every path that registers or draws now asks here first.
 */
export const PUSH_CHOICE_KEY = 'vinax.push.choice.v1';

/** True while the listener has notifications off, or muted until later. */
export function pushOff(now = Date.now()): boolean {
  try {
    const v = localStorage.getItem(PUSH_CHOICE_KEY);
    return v === 'off' || Number(v) > now;
  } catch {
    return false;
  }
}

/** 'on', 'off', or the time (ms) until which this device stays quiet. */
export function setPushChoice(choice: 'on' | 'off' | number): void {
  try {
    if (choice === 'on') localStorage.removeItem(PUSH_CHOICE_KEY);
    else localStorage.setItem(PUSH_CHOICE_KEY, String(choice));
  } catch {
    /* storage blocked: permission alone decides, as before */
  }
}
