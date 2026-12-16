/**
 * Mood × language hub pages — the category-landing-page layer (the same play
 * the big streaming apps use to own "<language> <mood> songs" queries). Each entry
 * becomes 12 routes (one per HUB_LANGUAGE): /telugu-romantic-songs, etc.
 * The static pages, the sitemap and the routes are all made from this list.
 */
export interface MoodHub {
  /** URL slug segment: /<lang>-<slug>-songs */
  slug: string;
  label: string;
  /** Catalog seed appended to the language ("telugu romantic hits"). */
  query: string;
  /** One-line hub description flavor. */
  blurb: string;
  /** The label goes before the language ("Old Telugu Songs"), as people search it, and no year is named. */
  era?: boolean;
}

/** "Telugu Romantic Songs", "Old Telugu Songs"; `plain` for the middle of a sentence ("old Telugu songs"). */
export function hubName(language: string, mood: Pick<MoodHub, 'label' | 'era'>, plain = false): string {
  const label = plain ? mood.label.toLowerCase() : mood.label;
  return `${mood.era ? `${label} ${language}` : `${language} ${label}`} ${plain ? 'songs' : 'Songs'}`;
}

export const MOOD_HUBS: MoodHub[] = [
  { slug: 'romantic', label: 'Romantic', query: 'romantic hits', blurb: 'love songs and melodies for every heartbeat' },
  { slug: 'sad', label: 'Sad', query: 'sad heartbreak songs', blurb: 'heartbreak and healing, one song at a time' },
  { slug: 'party', label: 'Party', query: 'party dance hits', blurb: 'dance-floor anthems and beat drops' },
  { slug: 'devotional', label: 'Devotional', query: 'devotional bhajan songs', blurb: 'bhajans and devotional classics' },
  { slug: 'melody', label: 'Melody', query: 'melody hits', blurb: 'timeless melodies, soft and soulful' },
  { slug: 'workout', label: 'Workout', query: 'workout gym motivation songs', blurb: 'high-energy tracks that keep you moving' },
  // 1.35 — three of the most searched kinds that had no page.
  { slug: 'old', label: 'Old', query: 'old classic evergreen songs', blurb: 'evergreen classics and golden-era favourites', era: true },
  { slug: '90s', label: '90s', query: '90s hits', blurb: 'the hits of the nineties, from films and albums', era: true },
  { slug: 'wedding', label: 'Wedding', query: 'wedding marriage songs', blurb: 'songs for the sangeet, the ceremony and the procession' },
];
