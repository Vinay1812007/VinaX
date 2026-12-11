import { useQuery } from '@tanstack/react-query';
import type { Song } from '@/types';
import { SongRow } from '@/components/SongRow';
import { SectionHeader } from '@/components/SectionHeader';
import { DeferredBlock } from '@/features/home/blocks/shared';
import { useShelfSafety } from '@/features/home/useShelfSafety';
import { songKey } from '@/services/recommendation/songKey';
import { tasteStamp } from '@/features/home/homeRefresh';

/** How many songs the section shows. */
export const LIST_RECS_SIZE = 10;
/** The list's songs the seed is drawn from: its most played ones. */
const SEED_POOL = 5;

/**
 * 1.27 — "You might also like", under an album or a playlist: songs that are
 * NOT in the list, chosen for this listener by the same on-device engine that
 * plans Autoplay (services/recommendation/engine.ts): the taste walk out from
 * one of the list's best-known songs, the rules, the taste score.
 *
 * It is a plan that is only shown: nothing is queued, so nothing is
 * committed to the engine's memories. A visit later in the day (or after the
 * listener's taste has moved) walks another way.
 */
export function pickListSeed(songs: readonly Song[], salt: number): Song | null {
  const playable = songs.filter((s) => s?.id);
  if (!playable.length) return null;
  const known = [...playable].sort((a, b) => (b.playCount ?? 0) - (a.playCount ?? 0)).slice(0, SEED_POOL);
  return known[Math.abs(Math.floor(salt)) % known.length];
}

async function recommendForList(songs: readonly Song[], salt: number, signal?: AbortSignal): Promise<Song[]> {
  const seed = pickListSeed(songs, salt);
  if (!seed) return [];
  const [{ planNextSongs }, { getRecommendationContext }, { armLifts }, { walkRng }] = await Promise.all([
    import('@/services/recommendation/engine'),
    import('@/services/recommendation/context'),
    import('@/services/recommendation/arms'),
    import('@/services/recommendation/walk'),
  ]);
  const base = getRecommendationContext(seed, 'playlist');
  const planSalt = base.salt + salt * 15_485_863;
  const plan = await planNextSongs(
    seed,
    { ...base, salt: planSalt, walk: true, temperature: 0.05, armLift: armLifts(walkRng(planSalt)) },
    { limit: LIST_RECS_SIZE + 4, excludeIds: songs.map((s) => s.id), excludeKeys: songs.map(songKey), signal, deadlineMs: 6_000 },
  );
  return plan.songs.slice(0, LIST_RECS_SIZE);
}

function Section({ listId, songs }: { listId: string; songs: readonly Song[] }) {
  const allowed = useShelfSafety();
  // One walk per list per half hour of the day, and another once the listener's taste has moved.
  const salt = Math.floor(Date.now() / (30 * 60_000));
  const { data } = useQuery({
    queryKey: ['list-recs', listId, salt, tasteStamp()],
    queryFn: ({ signal }) => recommendForList(songs, salt, signal).catch(() => [] as Song[]),
    staleTime: 30 * 60_000,
    gcTime: 60 * 60_000,
    retry: false,
  });
  const picks = (data ?? []).filter(allowed);
  if (picks.length < 3) return null;
  return (
    <section className="vx-esection vx-listrecs" aria-label="You might also like">
      <SectionHeader title="You might also like" explanation="Picked for you from songs around this list" />
      <div className="vx-tracklist">
        {picks.map((song, i) => <SongRow key={song.id} song={song} songs={picks} index={i} />)}
      </div>
    </section>
  );
}

/** Mounts (and asks the catalogue) only when the end of the list scrolls near. */
export function ListRecommendations({ listId, songs }: { listId: string; songs: readonly Song[] }) {
  if (songs.length === 0) return null;
  return <DeferredBlock render={() => <Section listId={listId} songs={songs} />} />;
}
