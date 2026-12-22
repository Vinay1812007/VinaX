import { useDownloadsStore } from '@/store/downloadsStore';

/** The small arrow before a song's artist: saved on this device, or on its way. */
export function SavedMark({ id }: { id: string }) {
  const state = useDownloadsStore((s) => (s.items[id] ? 'saved' : s.downloading[id] ? 'busy' : null));
  if (!state) return null;
  return (
    <span className="vx-saved" data-state={state} role="img" aria-label={state === 'saved' ? 'Downloaded' : 'Downloading'}>
      <svg viewBox="0 0 16 16" aria-hidden>
        <circle cx="8" cy="8" r="8" />
        <path d="M8 3.8v7.4M8 11.4 4.9 8.3M8 11.4l3.1-3.1" />
      </svg>
    </span>
  );
}
