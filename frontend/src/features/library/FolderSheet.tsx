import { useState } from 'react';
import { Dialog } from '@/components/ui/Dialog';
import { useLibraryStore, type LocalCollection } from '@/store/libraryStore';
import { toast } from '@/store/toastStore';
import { allFolders, cleanFolder, FOLDER_MAX } from './folders';

/** "Move to folder": one of the folders in use, a new one, or out of the one it is in. */
export function FolderSheet({ collection, onClose }: { collection: LocalCollection; onClose: () => void }) {
  const collections = useLibraryStore((s) => s.collections);
  const [name, setName] = useState('');
  const folders = allFolders(collections);
  const move = (folder: string | null): void => {
    useLibraryStore.getState().setCollectionFolder(collection.id, folder);
    toast(folder ? `Moved “${collection.name}” to ${folder}` : `Took “${collection.name}” out of its folder`);
    onClose();
  };
  return (
    <Dialog open onClose={onClose} title="Move to folder" subtitle={collection.name}>
      {folders.length > 0 && (
        <ul className="vx-folder-list">
          {folders.map((f) => (
            <li key={f}><button type="button" aria-current={f === collection.folder ? 'true' : undefined} disabled={f === collection.folder} onClick={() => move(f)}>{f}{f === collection.folder && <small>It is here now</small>}</button></li>
          ))}
        </ul>
      )}
      <form
        className="vx-lp-create-row"
        onSubmit={(e) => {
          e.preventDefault();
          if (cleanFolder(name)) move(cleanFolder(name));
        }}
      >
        <span className="vx-lfield is-plain"><input value={name} onChange={(e) => setName(e.target.value)} maxLength={FOLDER_MAX} aria-label="New folder name" placeholder="New folder" /></span>
        <button type="submit" className="btn-primary vx-lp-create" disabled={!cleanFolder(name)}>Create</button>
      </form>
      {collection.folder && <button type="button" className="vx-quiet-btn" onClick={() => move(null)}>Take it out of {collection.folder}</button>}
    </Dialog>
  );
}

/** A folder's new name; every playlist in it moves along. */
export function RenameFolderSheet({ folder, onClose }: { folder: string; onClose: () => void }) {
  const [name, setName] = useState(folder);
  return (
    <Dialog open onClose={onClose} title="Rename folder">
      <form
        className="vx-lp-create-row"
        onSubmit={(e) => {
          e.preventDefault();
          const to = cleanFolder(name);
          if (!to) return;
          useLibraryStore.getState().renameFolder(folder, to);
          onClose();
        }}
      >
        <span className="vx-lfield is-plain"><input value={name} onChange={(e) => setName(e.target.value)} maxLength={FOLDER_MAX} aria-label="Folder name" autoFocus /></span>
        <button type="submit" className="btn-primary vx-lp-create" disabled={!cleanFolder(name)}>Save</button>
      </form>
    </Dialog>
  );
}
