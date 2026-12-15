import { useEffect, useState } from 'react';
import { useSettingsStore } from '@/store/settingsStore';
import { IconMorph } from '@/motion/IconMorph';
import { MoonIcon, SunIcon } from '@/components/Icons';
import { setRevealOrigin } from '@/utils/themeReveal';
import { GlassButton, type GlassButtonSize } from './GlassButton';

/** Which theme is on screen now (the class AppLayout puts on <html>). */
function paintedTheme(): 'dark' | 'light' {
  return typeof document !== 'undefined' && document.documentElement.classList.contains('light') ? 'light' : 'dark';
}

/**
 * Ink ↔ Pearl in one press. The new theme grows in a circle from this
 * button (utils/themeReveal.ts; a plain swap under reduced motion). The
 * first visit follows the device (Settings › Appearance › System); a press
 * here saves an explicit choice, which Settings can set back to System.
 */
export function ThemeToggle({ size = 'icon', className }: { size?: GlassButtonSize; className?: string }) {
  const setTheme = useSettingsStore((s) => s.setTheme);
  const pref = useSettingsStore((s) => s.theme);
  const [now, setNow] = useState<'dark' | 'light'>(paintedTheme);
  // Follow the painted theme (System can flip it at dusk; Settings can change it).
  useEffect(() => {
    const root = document.documentElement;
    setNow(paintedTheme());
    const mo = new MutationObserver(() => setNow(paintedTheme()));
    mo.observe(root, { attributes: true, attributeFilter: ['class'] });
    return () => mo.disconnect();
  }, [pref]);
  const next = now === 'dark' ? 'light' : 'dark';
  const label = next === 'light' ? 'Switch to Pearl (light)' : 'Switch to Ink (dark)';
  return (
    <GlassButton
      size={size}
      label={label}
      title={label}
      className={className}
      onClick={(e) => {
        const r = e.currentTarget.getBoundingClientRect();
        setRevealOrigin(r.left + r.width / 2, r.top + r.height / 2);
        setTheme(next);
      }}
    >
      <IconMorph state={now}>{now === 'dark' ? <MoonIcon className="w-5 h-5" /> : <SunIcon className="w-5 h-5" />}</IconMorph>
    </GlassButton>
  );
}
