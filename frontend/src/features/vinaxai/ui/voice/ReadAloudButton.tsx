/**
 * VinaX AI voice — Read aloud for one reply (for the message actions row).
 * One reading at a time (engine/readAloud.ts): pressing it stops any other
 * reading and reads this reply; pressing it again stops. Music plays on,
 * quietly, while it reads. A reading that fails says why, next to the button.
 */
import { useEffect, useId, useState, type ReactNode } from 'react';
import { StopIcon, VolumeIcon } from '@/components/Icons';
import { useT } from '@/i18n';
import '@/styles/pages/vinaxai-voice.css';
import { dismissReadNotice, readAloud, stopReading, useReadAloud } from '../../engine/readAloud';

interface Props {
  /** The reply's text (markup and code are left out of what is read). */
  text: string;
  /** The message id; any stable id works. */
  id?: string;
  className?: string;
}

export function ReadAloudButton({ text, id, className }: Props): ReactNode {
  const t = useT();
  const own = useId();
  const key = id ?? own;
  const reading = useReadAloud((s) => s.messageId === key);
  const phase = useReadAloud((s) => s.phase);
  const notice = useReadAloud((s) => s.notice);
  /** This button started the last reading, so a failure notice belongs here. */
  const [mine, setMine] = useState(false);
  // A reply leaving the screen stops its reading.
  useEffect(() => () => { if (useReadAloud.getState().messageId === key) stopReading(); }, [key]);
  const onClick = () => {
    if (reading) { stopReading(); return; }
    setMine(true);
    void readAloud(key, text);
  };
  return (
    <>
      <button
        type="button"
        className={className ?? 'axv-icon-btn is-sm'}
        onClick={onClick}
        aria-pressed={reading}
        aria-label={reading ? t('Stop reading') : t('Read aloud')}
        title={reading ? t('Stop reading') : t('Read aloud')}
        data-loading={reading && phase === 'loading' ? '' : undefined}
      >
        {reading ? <StopIcon className="ax-ico-sm" /> : <VolumeIcon className="ax-ico-sm" />}
      </button>
      {mine && notice && !reading && (
        <span className="axv-read-note" role="alert">
          {notice}
          <button type="button" className="axv-notice-link" onClick={() => { dismissReadNotice(); setMine(false); }}>{t('Dismiss')}</button>
        </span>
      )}
    </>
  );
}
