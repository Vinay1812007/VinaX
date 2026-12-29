import { useEffect } from 'react';
import { toast } from '@/store/toastStore';
import { tr } from '@/i18n';
import { holdScreenAwake, onWakeLockState, wakeLockState } from '@/utils/wakeLock';

/** A refusal is often put right by the first tap: only one that lasts is worth a word. */
const SAY_AFTER_MS = 4000;

/**
 * Keep the screen on while this is mounted and `on` (utils/wakeLock.ts has
 * the rules). With `say`, a device that will not allow it is told so once per
 * visit: silence would look like the mode is broken when the screen goes dark.
 */
export function useKeepScreenOn(on = true, say = false): void {
  useEffect(() => {
    if (!on) return;
    const letGo = holdScreenAwake();
    let timer: ReturnType<typeof setTimeout> | null = null;
    let said = !say;
    const check = () => {
      const s = wakeLockState();
      const bad = s === 'refused' || s === 'unsupported';
      if (!bad && timer != null) {
        clearTimeout(timer);
        timer = null;
      } else if (bad && !said && timer == null) {
        timer = setTimeout(() => {
          said = true;
          toast(tr('This device won’t let VinaX keep the screen on. Set a longer screen timeout in its settings.'));
        }, SAY_AFTER_MS);
      }
    };
    const stop = onWakeLockState(check);
    check();
    return () => {
      stop();
      if (timer != null) clearTimeout(timer);
      letGo();
    };
  }, [on, say]);
}
