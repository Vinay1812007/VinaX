/** The room must be clear this long: What's New opens a moment after start, once its notes have loaded. */
const CLEAR_MS = 3000;
const CHECK_MS = 500;

/**
 * Runs `fn` once no modal dialog has been open for a few seconds: a notice
 * sent while a sheet covers the app (What's New at start) would come and go
 * behind it. Returns a way to call it off.
 */
export function whenNoDialog(fn: () => void): () => void {
  let clear = 0;
  const timer = window.setInterval(() => {
    clear = document.querySelector('[aria-modal="true"]') ? 0 : clear + CHECK_MS;
    if (clear < CLEAR_MS) return;
    window.clearInterval(timer);
    fn();
  }, CHECK_MS);
  return () => window.clearInterval(timer);
}
