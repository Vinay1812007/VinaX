/**
 * VinaX AI voice — Settings › Voice (README.md (VinaX AI) "Voice"): the
 * microphone (Automatic or a device, with a test that shows what it hears),
 * the Read aloud voice, and Live voice's voice, model, language, captions,
 * web search and, in the Android app, where its voice plays by default.
 * Every choice is kept on this device (engine/prefs.ts).
 */
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { MicIcon } from '@/components/Icons';
import { useAccount } from '@/components/useAccount';
import { useT } from '@/i18n';
import '@/styles/pages/vinaxai-voice.css';
import { getModels } from '../../engine/api';
import { audioRouteAvailable } from '../../engine/live/audioRoute';
import { voiceLabel } from '../../engine/live/liveOptions';
import { cleanMicLabel, closeMic, listMics, micLabelOf, MicError, micNotice, newAudioContext, openMic, silentMicNotice, watchMic, type MicDevice } from '../../engine/mic';
import { usePrefs } from '../../engine/prefs';
import type { VoiceInfo } from '../../engine/types';

const cap = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);

/** `voice`: what the server offers; read from the page's models query when not given. */
export function VoiceSettings({ voice: given }: { voice?: VoiceInfo }): ReactNode {
  const t = useT();
  const account = useAccount();
  const models = useQuery({ queryKey: ['vinaxai', 'models', account?.session ?? ''], queryFn: getModels, staleTime: 60_000, retry: 1, enabled: !given });
  const voice = given ?? models.data?.voice;
  const prefs = usePrefs();
  if (!voice) {
    return <p className="axv-set-empty">{models.isPending && !given ? t('Loading…') : t('Voice isn’t available right now. Try again later.')}</p>;
  }
  const read = voice.voices.includes(prefs.voice) ? prefs.voice : voice.voices[0];
  const live = voice.liveVoices.includes(prefs.liveVoice) ? prefs.liveVoice : voice.liveVoices[0];
  const liveModels = voice.liveModels ?? [];
  const languages = voice.liveLanguages ?? [];
  return (
    <div className="axv-set">
      {(voice.dictation || voice.live) && <MicSetting />}
      {voice.readAloud && read && (
        <Field id="read" label={t('Read aloud voice')}>
          <select id="axv-set-read" value={read} onChange={(e) => prefs.set({ voice: e.target.value })}>
            {voice.voices.map((v) => <option key={v} value={v}>{cap(v)}</option>)}
          </select>
        </Field>
      )}
      {(voice.live || voice.readAloud) && live && (
        <Field id="live" label={t('Live voice')} hint={t('Also reads long replies aloud.')}>
          <select id="axv-set-live" aria-describedby="axv-set-live-hint" value={live} onChange={(e) => prefs.set({ liveVoice: e.target.value })}>
            {voice.liveVoices.map((v) => <option key={v} value={v}>{voiceLabel(v)}</option>)}
          </select>
        </Field>
      )}
      {voice.live && liveModels.length > 0 && (
        <Field id="livemodel" label={t('Live voice model')} hint={t('If it can’t connect, Live voice tries the next one.')}>
          <select id="axv-set-livemodel" aria-describedby="axv-set-livemodel-hint" value={liveModels.some((m) => m.id === prefs.liveModel) ? prefs.liveModel : 'auto'} onChange={(e) => prefs.set({ liveModel: e.target.value })}>
            <option value="auto">{t('Auto')}</option>
            {liveModels.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
          </select>
        </Field>
      )}
      {voice.live && languages.length > 0 && (
        <Field id="livelang" label={t('Live voice language')} hint={t('Live voice answers in this language and keeps to it.')}>
          <select id="axv-set-livelang" aria-describedby="axv-set-livelang-hint" value={languages.some((l) => l.code === prefs.liveLanguage) ? prefs.liveLanguage : 'auto'} onChange={(e) => prefs.set({ liveLanguage: e.target.value })}>
            <option value="auto">{t('Match how I speak')}</option>
            {languages.map((l) => <option key={l.code} value={l.code}>{l.native === l.name ? l.name : `${l.name} · ${l.native}`}</option>)}
          </select>
        </Field>
      )}
      {voice.live && (
        <Switch on={prefs.liveCaptions} label={t('Captions in Live voice')} sub={t('Show what each of you says')} onToggle={() => prefs.set({ liveCaptions: !prefs.liveCaptions })} />
      )}
      {voice.live && voice.liveSearch && (
        <Switch on={prefs.liveSearch} label={t('Search the web in Live voice')} sub={t('For news and current facts')} onToggle={() => prefs.set({ liveSearch: !prefs.liveSearch })} />
      )}
      {voice.live && audioRouteAvailable() && (
        <Switch on={prefs.liveSpeaker} label={t('Start on the loudspeaker')} sub={t('Off: Live voice starts on the earpiece, like a call')} onToggle={() => prefs.set({ liveSpeaker: !prefs.liveSpeaker })} />
      )}
    </div>
  );
}

/** An on/off setting. */
function Switch({ on, label, sub, onToggle }: { on: boolean; label: string; sub: string; onToggle(): void }): ReactNode {
  return (
    <button type="button" role="switch" aria-checked={on} className="axv-switch" onClick={onToggle}>
      <span className="axv-switch-text">
        <span>{label}</span>
        <span className="axv-switch-sub">{sub}</span>
      </span>
      <span className={`axv-toggle${on ? ' is-on' : ''}`} aria-hidden />
    </button>
  );
}

/** A labelled setting; the hint describes the control, it is not part of its name. */
function Field({ id, label, hint, children }: { id: string; label: string; hint?: string; children: ReactNode }): ReactNode {
  return (
    <div className="axv-field">
      <label htmlFor={`axv-set-${id}`}>{label}</label>
      {children}
      {hint && <small id={`axv-set-${id}-hint`}>{hint}</small>}
    </div>
  );
}

/** The microphone: Automatic or a device, and a ten-second test that shows what the mic hears. */
function MicSetting(): ReactNode {
  const t = useT();
  const micId = usePrefs((s) => s.micId);
  const set = usePrefs((s) => s.set);
  const [mics, setMics] = useState<MicDevice[]>([]);
  const [test, setTest] = useState<{ level: number; label: string; heard: boolean; secs: number } | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const stopTest = useRef<() => void>(() => undefined);

  useEffect(() => {
    void listMics().then(setMics);
    const md = typeof navigator !== 'undefined' ? navigator.mediaDevices : undefined;
    const changed = () => void listMics().then(setMics);
    md?.addEventListener?.('devicechange', changed);
    return () => {
      md?.removeEventListener?.('devicechange', changed);
      stopTest.current();
    };
  }, []);

  const named = mics.some((m) => m.label);
  const choices = mics.filter((m) => m.deviceId !== 'default' && m.deviceId !== 'communications');
  const known = !micId || choices.some((m) => m.deviceId === micId);

  const runTest = async () => {
    if (test) { stopTest.current(); return; }
    setNote(null);
    // Made inside the tap, so the meter runs on every browser.
    const ctx = newAudioContext();
    let stream: MediaStream;
    try {
      stream = await openMic(micId);
    } catch (e) {
      void ctx?.close().catch(() => undefined);
      setNote(micNotice(e instanceof MicError ? e.problem : 'unsupported'));
      return;
    }
    setMics(await listMics());
    const watch = watchMic(stream, ctx);
    const label = micLabelOf(stream);
    const started = Date.now();
    const timer = window.setInterval(() => {
      const secs = Math.floor((Date.now() - started) / 1000);
      setTest({ level: watch.level(), label, heard: watch.heard(), secs });
      if (secs >= 10) stopTest.current();
    }, 80);
    stopTest.current = () => {
      window.clearInterval(timer);
      const heard = watch.heard();
      watch.stop();
      closeMic(stream);
      void ctx?.close().catch(() => undefined);
      setTest(null);
      setNote(heard ? t('“{name}” works.', { name: label || t('Your microphone') }) : silentMicNotice(label, t('Choose another one above.')));
      stopTest.current = () => undefined;
    };
  };

  return (
    <div className="axv-field">
      <label htmlFor="axv-set-mic">{t('Microphone')}</label>
      <select id="axv-set-mic" value={known ? micId : ''} onChange={(e) => { stopTest.current(); setNote(null); set({ micId: e.target.value }); }}>
        <option value="">{t('Automatic')}</option>
        {choices.map((m, i) => (
          <option key={m.deviceId} value={m.deviceId}>
            {cleanMicLabel(m.label) || t('Microphone {n}', { n: i + 1 })}{m.virtual ? ` (${t('virtual')})` : ''}
          </option>
        ))}
      </select>
      {!named && <small>{t('Test the microphone once to see each one by name.')}</small>}
      <div className="axv-mic-test">
        <button type="button" className="ax-chip" onClick={() => void runTest()} aria-pressed={!!test}>
          <MicIcon className="ax-ico-sm" /> {test ? t('Stop test') : t('Test microphone')}
        </button>
        {test && (
          <span className="axv-mic-live" role="status" aria-label={test.heard ? t('Hearing sound') : t('No sound yet')}>
            <span className="axv-mic-bar" aria-hidden><i style={{ transform: `scaleX(${Math.min(1, test.level).toFixed(3)})` }} /></span>
            <span className="axv-mic-name">{test.label || t('Microphone')}</span>
          </span>
        )}
      </div>
      {test && !test.heard && test.secs >= 2 && <small role="alert">{silentMicNotice(test.label, t('Choose another one above.'))}</small>}
      {note && !test && <small role="status">{note}</small>}
    </div>
  );
}
