/**
 * VinaX AI — the files waiting above the composer: a picture's thumbnail
 * or the file's kind, its name, whether it is still being prepared or why
 * it failed, and a button to remove it.
 */
import type { ReactNode } from 'react';
import { AlertIcon, FileTextIcon, XIcon } from '@/components/Icons';
import { useT } from '@/i18n';
import type { PendingFile } from '../../engine/usePendingFiles';

export function FileChips({ files, onRemove }: { files: PendingFile[]; onRemove(key: string): void }): ReactNode {
  const t = useT();
  if (!files.length) return null;
  return (
    <ul className="axc-files" aria-label={t('Attached files')}>
      {files.map((f) => (
        <li key={f.key} className={`axc-file is-${f.status}`}>
          {f.preview && f.kind === 'image'
            ? <img className="axc-file-thumb" src={f.preview} alt="" />
            : <span className="axc-file-kind" aria-hidden="true">{f.status === 'error' ? <AlertIcon className="ax-ico-sm" /> : <FileTextIcon className="ax-ico-sm" />}</span>}
          <span className="axc-file-text">
            <span className="axc-file-name">{f.name}</span>
            <span className="axc-file-meta">
              {f.status === 'preparing' ? t('Uploading') : f.status === 'error' ? (f.error ? t(f.error) : t('Couldn’t be added')) : f.kind === 'pdf' ? 'PDF' : f.kind === 'image' ? t('Image') : t('Text')}
            </span>
          </span>
          {f.status === 'preparing' && <span className="axc-file-spin" aria-hidden="true" />}
          <button type="button" className="axc-file-x" onClick={() => onRemove(f.key)} aria-label={t('Remove {name}', { name: f.name })}>
            <XIcon className="ax-ico-xs" />
          </button>
        </li>
      ))}
    </ul>
  );
}
