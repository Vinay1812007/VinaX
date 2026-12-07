import { useEffect } from 'react';
import { brandTitle } from '@/seo/title';

const DEFAULT_DESCRIPTION = 'VinaX Music is a free music streaming app for India: Telugu, Hindi, Tamil, Punjabi and 8 more languages, charts, new songs, lyrics and radio.';

function setMeta(attr: 'name' | 'property', key: string, content: string): void {
  let el = document.head.querySelector<HTMLMetaElement>(`meta[${attr}="${key}"]`);
  if (!el) {
    el = document.createElement('meta');
    el.setAttribute(attr, key);
    document.head.appendChild(el);
  }
  el.setAttribute('content', content);
}

function setCanonical(href: string): void {
  let el = document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]');
  if (!el) {
    el = document.createElement('link');
    el.rel = 'canonical';
    document.head.appendChild(el);
  }
  el.href = href;
}

/**
 * Per-page SEO + social meta. Sets the document title, description, canonical,
 * and Open Graph / Twitter tags so each song (and other entity) page is
 * shareable and indexable. Resets the title on unmount.
 */
export function usePageMeta(opts: {
  title?: string;
  description?: string;
  image?: string;
  type?: string;
  /** Site-absolute canonical path (e.g. from songPath()) — overrides the current URL. */
  canonicalPath?: string;
}): void {
  const { title, description, image, type, canonicalPath } = opts;
  useEffect(() => {
    // " | VinaX Music" like the static page; a title that already names VinaX (song pages) is left alone.
    const fullTitle = brandTitle(title);
    const desc = description || DEFAULT_DESCRIPTION;
    const url = canonicalPath ? `https://www.vinaxmusic.online${canonicalPath}` : window.location.href.split('?')[0];
    document.title = fullTitle;
    setMeta('name', 'description', desc);
    setMeta('property', 'og:title', fullTitle);
    setMeta('property', 'og:description', desc);
    setMeta('property', 'og:type', type || 'website');
    setMeta('property', 'og:url', url);
    setMeta('name', 'twitter:card', image ? 'summary_large_image' : 'summary');
    setMeta('name', 'twitter:title', fullTitle);
    setMeta('name', 'twitter:description', desc);
    if (image) {
      setMeta('property', 'og:image', image);
      setMeta('name', 'twitter:image', image);
    }
    setCanonical(url);
    return () => {
      document.title = brandTitle();
    };
  }, [title, description, image, type, canonicalPath]);
}
