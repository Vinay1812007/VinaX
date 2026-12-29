import { useRef, useState } from 'react';
import { Dialog } from '@/components/ui/Dialog';
import { useLibraryStore, type LocalCollection } from '@/store/libraryStore';
import { toast } from '@/store/toastStore';
import { CollageCover } from './CollageCover';
import { COVER_TITLE_MAX, COVER_TONES, coverUrl, photoCover, type PlaylistCover } from './cover';

const TONE_NAMES = ['Red', 'Orange', 'Gold', 'Green', 'Teal', 'Blue', 'Indigo', 'Purple', 'Pink', 'Grey'];

/** "Change cover": a photo from this device, a colour with a title, or back to the artworks. */
export function CoverSheet({ collection, onClose }: { collection: LocalCollection; onClose: () => void }) {
  const [cover, setCover] = useState<PlaylistCover | undefined>(collection.cover);
  const [reading, setReading] = useState(false);
  const picker = useRef<HTMLInputElement>(null);
  const toned = cover && 'tone' in cover ? cover : null;
  const pick = async (file: File | undefined): Promise<void> => {
    if (!file) return;
    setReading(true);
    const made = await photoCover(file);
    setReading(false);
    if (made) setCover(made);
    else toast('That file is not a picture this device can open');
  };
  const save = (): void => {
    if (!useLibraryStore.getState().setCollectionCover(collection.id, cover ?? null)) {
      toast('Your playlists hold as many photo covers as your account can carry. Use a colour here, or take a photo off another playlist', { duration: 6000 });
      return;
    }
    toast(cover ? 'Cover changed' : 'The cover is made from the songs again');
    onClose();
  };
  return (
    <Dialog
      open
      onClose={onClose}
      title="Change cover"
      actions={
        <>
          {cover && <button type="button" className="vx-quiet-btn" onClick={() => setCover(undefined)}>Use the artworks</button>}
          <button type="button" className="btn-primary vx-lp-create" onClick={save}>Save</button>
        </>
      }
    >
      <div className="vx-cover-now">
        {cover ? <img src={coverUrl(cover, collection.name)} alt="The new cover" width={176} height={176} /> : <CollageCover songs={collection.songs} emoji={collection.emoji} minPx={300} />}
      </div>
      <input
        ref={picker}
        type="file"
        accept="image/*"
        hidden
        aria-label="Choose a photo for the cover"
        onChange={(e) => {
          const file = e.currentTarget.files?.[0];
          e.currentTarget.value = '';
          void pick(file);
        }}
      />
      <button type="button" className="vx-quiet-btn vx-cover-photo" disabled={reading} onClick={() => picker.current?.click()}>{reading ? 'Reading the photo…' : 'Choose a photo'}</button>
      <p className="vx-cover-or" id="vx-cover-tones">Or a colour with a title</p>
      <div className="vx-cover-tones" role="group" aria-labelledby="vx-cover-tones">
        {COVER_TONES.map((hex, i) => (
          <button key={hex} type="button" aria-label={TONE_NAMES[i]} aria-pressed={toned?.tone === i} style={{ background: hex }} onClick={() => setCover({ tone: i, title: toned?.title ?? '' })} />
        ))}
      </div>
      {toned && (
        <label className="vx-cover-title">
          <span>Title on the cover</span>
          <input className="glass-input w-full px-4 py-2 rounded-xl" value={toned.title} maxLength={COVER_TITLE_MAX} placeholder={collection.name} onChange={(e) => setCover({ tone: toned.tone, title: e.target.value })} />
        </label>
      )}
    </Dialog>
  );
}
