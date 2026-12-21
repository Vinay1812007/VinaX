/**
 * VinaX AI replies — files in a message: an image as a thumbnail, a
 * document by name; a picture VinaX AI made, shown large; and the
 * placeholder while one is being made.
 */
import { useEffect, useState, type ReactNode } from 'react';
import { DownloadIcon, FolderIcon } from '@/components/Icons';
import { useT } from '@/i18n';
import { fileUrl } from '../../engine/files';
import type { FileRef } from '../../engine/types';

/** A stored file as a local address (null until it loads, or when it cannot). */
function useFileUrl(file: FileRef): string | null {
  const [url, setUrl] = useState<string | null>(file.preview ?? null);
  useEffect(() => {
    if (file.preview) return;
    let live = true;
    void fileUrl(file.id).then((u) => { if (live) setUrl(u); }).catch(() => undefined);
    return () => { live = false; };
  }, [file.id, file.preview]);
  return url;
}

function Thumb({ file }: { file: FileRef }): ReactNode {
  const url = useFileUrl(file);
  return url
    ? <a href={url} target="_blank" rel="noopener noreferrer" className="axm-thumb"><img src={url} alt={file.name} /></a>
    : <span className="axm-thumb is-empty" role="img" aria-label={file.name} />;
}

export function MessageFiles({ files }: { files: FileRef[] }): ReactNode {
  const t = useT();
  return (
    <ul className="axm-files" aria-label={t('Attached files')}>
      {files.map((f) => (
        <li key={f.id}>
          {f.kind === 'image' ? <Thumb file={f} /> : (
            <span className="axm-file">
              <FolderIcon className="ax-ico" />
              <span className="axm-file-text">
                <span className="axm-file-name">{f.name}</span>
                <span className="axm-meta">{f.kind === 'pdf' ? (f.pages ? t('PDF · {n} pages', { n: f.pages }) : 'PDF') : t('Text')}</span>
              </span>
            </span>
          )}
        </li>
      ))}
    </ul>
  );
}

function MadeImage({ file, alt }: { file: FileRef; alt: string }): ReactNode {
  const t = useT();
  const url = useFileUrl(file);
  return (
    <figure className="axm-made">
      {url ? <img src={url} alt={alt} /> : <span className="axm-made-frame" role="img" aria-label={alt} />}
      {url && (
        <figcaption>
          <a className="ax-chip" href={url} download={file.name}><DownloadIcon className="ax-ico-xs" />{t('Download')}</a>
        </figcaption>
      )}
    </figure>
  );
}

export function MadeImages({ files, prompt }: { files: FileRef[]; prompt: string }): ReactNode {
  return <div className="axm-made-list">{files.map((f) => <MadeImage key={f.id} file={f} alt={prompt || f.name} />)}</div>;
}

export function MakingImage(): ReactNode {
  const t = useT();
  return <div className="axm-made-frame is-making" role="status"><span className="axm-shimmer">{t('Creating image…')}</span></div>;
}
