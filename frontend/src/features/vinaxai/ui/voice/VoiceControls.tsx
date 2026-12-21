/**
 * VinaX AI voice — the composer's voice slot (README.md (VinaX AI) "Voice").
 *
 * The mic dictates: tap it and a recording bar takes the row (a calm level
 * meter, the time, Cancel and Finish). The words land in the draft for the
 * person to read and fix; they are never sent on their own. Music pauses
 * while the mic is open (engine/useVoiceDictation.ts).
 *
 * With the box empty, a second button starts Live voice (when the owner has
 * it on): a spoken conversation that goes on while the person browses VinaX.
 */
import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { CheckIcon, MicIcon, WaveformIcon, XIcon } from '@/components/Icons';
import { useT } from '@/i18n';
import '@/styles/pages/vinaxai-voice.css';
import type { VoiceInfo } from '../../engine/types';
import { useVoiceDictation, type Dictation } from '../../engine/useVoiceDictation';
import { openLiveCall } from './openLive';

interface Props {
  /** What the server offers (GET /api/ai/models → voice); nothing shows without it. */
  voice: VoiceInfo | undefined;
  /** The composer's text: Live voice is offered only while it is empty. */
  draft: string;
  /** A reply is being written. */
  streaming: boolean;
  /** Dictated words, for the draft. */
  onText(text: string): void;
}

/** 65 → "1:05". */
export const clock = (seconds: number): string => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;

/** The meter's bars: one level, shaped like a soft wave. */
const SHAPE = [0.45, 0.7, 1, 0.8, 0.55, 0.85, 0.6];

export function VoiceControls({ voice, draft, streaming, onText }: Props): ReactNode {
  const dictation = useVoiceDictation(onText);
  if (!voice || (!voice.dictation && !voice.live)) return null;
  if (dictation.phase !== 'idle') return <RecordingBar d={dictation} />;
  return <IdleButtons d={dictation} voice={voice} showLive={voice.live && !streaming && !draft.trim()} />;
}

function IdleButtons({ d, voice, showLive }: { d: Dictation; voice: VoiceInfo; showLive: boolean }): ReactNode {
  const t = useT();
  return (
    <span className="axv-voice">
      {d.notice && (
        <span className="axv-notice" role="alert">
          <span>{d.notice}</span>
          {d.noticeIsMic && <Link className="axv-notice-link" to="/vinaxai/settings/voice">{t('Microphone settings')}</Link>}
          <button type="button" className="axv-icon-btn is-sm" onClick={d.dismiss} aria-label={t('Dismiss')}><XIcon className="ax-ico-sm" /></button>
        </span>
      )}
      {voice.dictation && d.supported && (
        <button type="button" className="axv-icon-btn" onClick={d.start} aria-label={t('Dictate')} title={t('Dictate')}>
          <MicIcon className="ax-ico" />
        </button>
      )}
      {showLive && (
        <button type="button" className="axv-icon-btn is-live" onClick={() => openLiveCall(voice)} aria-label={t('Start Live voice')} title={t('Start Live voice')}>
          <WaveformIcon className="ax-ico" />
        </button>
      )}
    </span>
  );
}

function RecordingBar({ d }: { d: Dictation }): ReactNode {
  const t = useT();
  const writing = d.phase === 'transcribing';
  const status = d.phase === 'starting' ? t('Opening the microphone…') : writing ? t('Writing it down…') : d.silent ? t('No sound from your microphone yet') : t('Recording');
  return (
    <span className="axv-voice is-rec" role="group" aria-label={t('Dictation')}>
      <button type="button" className="axv-icon-btn" onClick={d.cancel} aria-label={t('Cancel dictation')} title={t('Cancel dictation')}>
        <XIcon className="ax-ico" />
      </button>
      <span className="axv-meter" aria-hidden>
        {SHAPE.map((k, i) => <i key={i} style={{ transform: `scaleY(${(0.12 + 0.88 * Math.min(1, d.level * k * 1.6)).toFixed(3)})` }} />)}
      </span>
      <span className={d.silent && !writing ? 'axv-rec-status is-warn' : 'axv-rec-status'} role="status">{status}</span>
      <span className="axv-time">{clock(d.seconds)}</span>
      <button
        type="button"
        className="axv-icon-btn is-finish"
        onClick={d.finish}
        disabled={d.phase !== 'recording'}
        aria-label={t('Finish dictation')}
        title={t('Finish dictation')}
      >
        <CheckIcon className="ax-ico" />
      </button>
    </span>
  );
}
