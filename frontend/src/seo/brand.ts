/**
 * VinaX SEO — the brand, in one place.
 *
 * Everything a search engine learns about who VinaX is comes from here: the
 * name and the ways people spell it ("vinax", "vinax music"), the one-line
 * description, the logo, the contact address and the Organization / WebSite
 * / SoftwareApplication graph the home page and the brand pages carry. The
 * alternate names are what make a search for "vinax music" land on this
 * site rather than on a similarly named artist: Google reads `alternateName`
 * on the WebSite and Organization nodes when it picks a site name.
 *
 * Rules: the facts here must be true today; no numbers that go stale.
 */

export const ORIGIN = 'https://www.vinaxmusic.online';

export const BRAND = Object.freeze({
  /**
   * The site's name: one name everywhere (WebSite and Organization JSON-LD,
   * og:site_name, the manifest, every title's suffix). Google picks the name it
   * shows above a result from these; when they disagree it shows the domain.
   */
  name: 'VinaX Music',
  /** Same as `name`; kept for the callers that say "the full name". */
  fullName: 'VinaX Music',
  /** The short name, for a title with no room for the full one and for app copy. */
  short: 'VinaX',
  /**
   * Spellings and phrasings people use for the brand ("vinax", "vinaxmusic",
   * "music vinax"). Not the domain: Google showed "vinaxmusic.online" as the
   * site's name while it was listed here (2026-12-28).
   */
  alternateNames: ['VinaX', 'Vinax', 'Vinax Music', 'VinaxMusic', 'vinaxmusic', 'Music VinaX', 'MusicVinaX', 'VinaX Music App'],
  tagline: 'Free music streaming for India',
  description:
    'VinaX Music is a free music streaming app for India: Telugu, Hindi, Tamil, Punjabi, Kannada, Malayalam, Bengali, Marathi, Bhojpuri, Gujarati, Urdu and English songs, charts, lyrics and radio. No subscription, no ads in the player; on the web and as an Android app.',
  email: 'hello@vinaxmusic.online',
  logo: `${ORIGIN}/icons/icon-512.png`,
  logoSize: 512,
  /** 1200×630: what a shared link shows for a page with no artwork of its own (scripts: README.md (SEO and indexing)). */
  card: `${ORIGIN}/icons/share-card.png`,
  /** Public profiles that are really VinaX's. */
  sameAs: ['https://github.com/Vinay1812007/VinaX'],
  /** Who started VinaX, as the About page says it; `url` is the founder's own public profile. */
  founder: { name: 'Sirimilla Vinay', url: 'https://www.instagram.com/sirimilla_vinay/' },
  /** The catalogue's languages, in the order the site names them. */
  languages: ['Hindi', 'Telugu', 'Tamil', 'Punjabi', 'Kannada', 'Malayalam', 'Bengali', 'Marathi', 'Bhojpuri', 'Gujarati', 'Urdu', 'English'],
  /** The Android package page. */
  downloadPath: '/download/',
});

/** `@id`s the whole site shares, so every page's JSON-LD points at the same nodes. */
export const IDS = Object.freeze({
  org: `${ORIGIN}/#org`,
  site: `${ORIGIN}/#website`,
  app: `${ORIGIN}/#app`,
  founder: `${ORIGIN}/#founder`,
});

/**
 * The site's name on its own, first on Home, in the exact shape Google's
 * site-name guide shows: results still said "vinaxmusic.online" while it was
 * only one node of the graph below (2026-12-29).
 */
export const siteNameLd = (): Record<string, unknown> => ({ '@context': 'https://schema.org', '@type': 'WebSite', '@id': IDS.site, name: BRAND.name, alternateName: ['VinaX', 'VinaxMusic'], url: `${ORIGIN}/` });

/** The brand graph: who VinaX is, the website (with its search box) and the app. */
export function brandGraph(): Record<string, unknown> {
  return {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'Organization',
        '@id': IDS.org,
        name: BRAND.name,
        alternateName: BRAND.alternateNames,
        url: `${ORIGIN}/`,
        logo: { '@type': 'ImageObject', url: BRAND.logo, width: BRAND.logoSize, height: BRAND.logoSize },
        image: BRAND.logo,
        slogan: BRAND.tagline,
        description: BRAND.description,
        email: BRAND.email,
        founder: { '@type': 'Person', '@id': IDS.founder, name: BRAND.founder.name, url: BRAND.founder.url, sameAs: [BRAND.founder.url] },
        foundingLocation: { '@type': 'Country', name: 'India' },
        areaServed: { '@type': 'Country', name: 'India' },
        knowsLanguage: BRAND.languages,
        sameAs: BRAND.sameAs,
        contactPoint: { '@type': 'ContactPoint', contactType: 'customer support', email: BRAND.email, availableLanguage: ['English', 'Hindi', 'Telugu'] },
      },
      {
        '@type': 'WebSite',
        '@id': IDS.site,
        url: `${ORIGIN}/`,
        name: BRAND.name,
        alternateName: BRAND.alternateNames,
        description: BRAND.description,
        publisher: { '@id': IDS.org },
        inLanguage: 'en-IN',
        potentialAction: {
          '@type': 'SearchAction',
          target: { '@type': 'EntryPoint', urlTemplate: `${ORIGIN}/search/{search_term_string}` },
          'query-input': 'required name=search_term_string',
        },
      },
      {
        '@type': 'SoftwareApplication',
        '@id': IDS.app,
        name: BRAND.name,
        alternateName: ['VinaX', 'VinaxMusic', 'Vinax Music App'],
        operatingSystem: 'Android, Web',
        applicationCategory: 'MusicApplication',
        applicationSubCategory: 'Music streaming',
        offers: { '@type': 'Offer', price: '0', priceCurrency: 'INR', availability: 'https://schema.org/InStock' },
        isAccessibleForFree: true,
        inLanguage: 'en-IN',
        publisher: { '@id': IDS.org },
        author: { '@id': IDS.org },
        url: `${ORIGIN}${BRAND.downloadPath}`,
        installUrl: `${ORIGIN}${BRAND.downloadPath}`,
        screenshot: BRAND.logo,
        featureList: [
          'Free music streaming in 12 Indian languages',
          'Top charts, trending and new releases',
          'Synced lyrics',
          'Radio from a song, an artist or a mood',
          'Listen Together rooms',
          'Offline downloads in the Android app',
        ],
      },
    ],
  };
}

// The title rules live in title.ts (no imports) so the app's first load can use them without the brand graph.
export { BRAND_SUFFIXES, brandedTitles, brandTitle, hasBrand } from './title';
