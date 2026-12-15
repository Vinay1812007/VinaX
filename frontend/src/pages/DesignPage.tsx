import { useEffect } from 'react';
import { usePageTitle } from '@/hooks/usePageTitle';
import { Switch, Tabs } from '@/components/ui';
import type { ResolvedTheme } from '@/utils/theme';
import { usePreview } from '@/features/design/usePreview';
import { ColorSection, ShapeSection, TypeSection } from '@/features/design/Foundations';
import { MotionSection, PlayerDemo } from '@/features/design/Motion';
import { ComponentsSection } from '@/features/design/Components';
import { FlavoursSection } from '@/features/design/Flavours';
import '@/styles/pages/design.css';

/**
 * /design — the design system style guide (README.md › Design system).
 * 1.23: it covers all three surfaces (user app, VinaX AI, console).
 * Not linked from anywhere, not in the sitemap, noindex (here and in
 * public/_headers), kept out of the service-worker precache (vite.config.ts
 * ON_DEMAND_PAGES). The preview bar changes only what <html> looks like
 * while the page is open; it never touches the listener's settings.
 */

const THEMES = [
  { id: 'dark', label: 'Ink' },
  { id: 'light', label: 'Pearl' },
] as const;

const NAV = [
  ['colour', 'Colour'],
  ['type', 'Type'],
  ['shape', 'Glass'],
  ['motion', 'Motion'],
  ['components', 'Components'],
  ['player', 'Player'],
  ['flavours', 'Flavours'],
] as const;

function useNoIndex() {
  useEffect(() => {
    const meta = document.createElement('meta');
    meta.name = 'robots';
    meta.content = 'noindex, nofollow';
    document.head.appendChild(meta);
    return () => meta.remove();
  }, []);
}

export default function DesignPage() {
  usePageTitle('Design system');
  useNoIndex();
  const [p, set] = usePreview();
  const version = p.theme; // re-measures contrast when the look changes

  return (
    <div className="vx-ds">
      <header className="vx-ds-hero">
        <p className="vx-ds-overline">VinaX Music design system · Liquid glass</p>
        <h1>Glass over a <em>living background.</em></h1>
        <p className="vx-ds-hero-lead">
          Floating glass at three depths over soft colour fields taken from the playing song, Ink by night and Pearl by day, an accent that follows the artwork (coral at rest), Bricolage Grotesque and DM Sans, and three shared springs. Use the bar below to preview each theme and reduced motion. Nothing here changes your settings.
        </p>
        <nav aria-label="Style guide sections" className="vx-ds-nav">
          {NAV.map(([id, label]) => (
            <a key={id} href={`#${id}`}>{label}</a>
          ))}
        </nav>
      </header>

      <div className="vx-ds-bar vx-mat-chrome" role="group" aria-label="Preview">
        <Tabs label="Theme" items={THEMES} value={p.theme} onChange={(theme: ResolvedTheme) => set({ theme })} />
        <Switch className="vx-ds-bar-switch" checked={p.reduceMotion} onChange={(reduceMotion) => set({ reduceMotion })} label="Reduce motion" />
      </div>

      <ColorSection version={version} />
      <TypeSection />
      <ShapeSection />
      <MotionSection />
      <ComponentsSection />
      <PlayerDemo />
      <FlavoursSection />
    </div>
  );
}
