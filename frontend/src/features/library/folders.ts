/** Playlist folders: a folder is only a name its playlists share, so it is gone when the last one leaves. */
export const FOLDER_MAX = 40;
export const cleanFolder = (raw: unknown): string => (typeof raw === 'string' ? raw.replace(/\s+/g, ' ').trim().slice(0, FOLDER_MAX).trim() : '');

const collator = new Intl.Collator(undefined, { sensitivity: 'base', numeric: true });

/** Every folder in use, A to Z. */
export const allFolders = (all: ReadonlyArray<{ folder?: string }>): string[] => [...new Set(all.map((c) => c.folder).filter((f): f is string => !!f))].sort(collator.compare);

/** The spelling a folder already has, so "gym" goes into "Gym". */
export const folderNamed = (all: ReadonlyArray<{ folder?: string }>, name: string): string => allFolders(all).find((f) => collator.compare(f, name) === 0) ?? name;
