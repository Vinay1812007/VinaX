import { useEffect } from 'react';
import { useUiStore } from '@/store/uiStore';
import { brandTitle } from '@/seo/title';

/**
 * The tab title (" | VinaX Music", seo/title.ts, the same suffix the static
 * pages carry) and the name the sticky top bar shows. `documentTitle`, when
 * given, is the tab's words instead of `title` (a public page whose search
 * title is longer than its name, e.g. Help).
 */
export function usePageTitle(title?: string, documentTitle?: string): void {
  useEffect(() => {
    document.title = brandTitle(documentTitle ?? title);
    // 1.15 — the sticky top bar shows the page's name once it scrolls.
    useUiStore.getState().setPage({ pageTitle: title || null });
    return () => {
      document.title = brandTitle();
      useUiStore.getState().setPage({ pageTitle: null });
    };
  }, [title, documentTitle]);
}
