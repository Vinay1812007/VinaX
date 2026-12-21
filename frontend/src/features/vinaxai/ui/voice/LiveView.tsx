/**
 * VinaX AI voice — Live voice, a spoken conversation (README.md (VinaX AI)
 * "Voice"). Full screen: one calm orb that follows the sound, the status in
 * plain words, captions of what each side says (a switch hides them), and a
 * row of controls: mute, camera, screen, photo, captions, loudspeaker or
 * earpiece (Android app), End. Model, voice, language, web search and the
 * microphone sit behind "Voice options" and can change at any time, even
 * while it connects (the session reconnects and carries on).
 *
 * The arrow at the top sends the call to the background: a slim bar above
 * the player while the person browses VinaX (LiveHost, liveCall.ts). Music
 * pauses when the call opens; VinaX AI can play, pause and skip songs, and
 * while a song plays the mic is muted so the song isn't taken for speech
 * (unmuting pauses the music). Tapping the orb cuts VinaX AI off.
 *
 * Ending saves what was said into the chat as ordinary messages (POST
 * /api/ai/live-transcript). If the page itself closes mid-call (pagehide),
 * the transcript so far goes with keepalive (keepOnLeave.ts); going to the
 * background is not closing. Loaded on demand, only when a call opens.
 */
import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  CaptionsIcon, ChevronDownIcon, MicIcon, MicOffIcon, PhotoIcon, RetryIcon, ScreenShareIcon, SettingsIcon, VideoIcon, VolumeIcon,
} from '../aiIcons';
import { useDismissOnBack } from '@/hooks/useDismissOnBack';
import { tr, useT } from '@/i18n';
import { usePlayerStore } from '@/store/playerStore';
import { isNativePlatform } from '@/services/native';
import { saveLiveTranscript, voiceNotice } from '../../engine/api';
import { sendKeepalive, transcriptKeepaliveBody } from '../../engine/keepOnLeave';
import { cleanMicLabel, listMics, micNotice, silentMicNotice, type MicDevice, type MicProblem } from '../../engine/mic';
import { holdMusic } from '../../engine/musicHold';
import { personalOf, usePrefs } from '../../engine/prefs';
import { audioRouteAvailable, type AudioRoute } from '../../engine/live/audioRoute';
import type { LiveViewProps } from '../../engine/live/liveCall';
import { voiceLabel } from '../../engine/live/liveOptions';
import { LiveSession, type LiveEndReason, type LiveState } from '../../engine/live/liveSession';
import { cameraSupported, FrameShare, photoFrame, screenShareSupported, type ShareKind } from '../../engine/live/liveVideo';
import type { SourcesInfo } from '../../engine/types';
import { webUrl } from '../message/safeUrl';

export type { LiveViewProps } from '../../engine/live/liveCall';

/** What the status line says in each state (translated when shown). */
export const STATUS: Record<LiveState, string> = {
  connecting: 'Connecting…',
  listening: 'Listening',
  speaking: 'VinaX AI is speaking',
  ended: 'Ended',
};

/** Why the call ended, in plain words; null when the person ended it. */
export function endMessage(reason: LiveEndReason, error?: string): string | null {
  if (reason === 'closed') return null;
  if (reason === 'time') return tr('Live voice stops after about ten minutes. Start again to keep talking.');
  if (reason === 'dropped') return tr('The connection dropped. Start again to keep talking.');
  if (reason === 'mic') return micNotice((error ?? 'unsupported') as MicProblem);
  return error === 'unsupported' ? tr('Live voice doesn’t work in this browser.') : voiceNotice(error ?? 'voice_unavailable');
}

/** The status line: what is happening now, most important first. */
export function statusOf(s: { ended: boolean; musicMuted: boolean; muted: boolean; searching: boolean; state: LiveState }): string {
  if (s.ended) return 'Live voice ended';
  if (s.musicMuted) return 'Muted while music plays';
  if (s.muted) return 'Muted';
  if (s.searching && s.state !== 'connecting') return 'Searching the web…';
  return STATUS[s.state];
}

export default function LiveView({ conversationId, parentMessageId, thinking, voice, model, micId, searchAllowed = false, search: searchAtStart = false, voiceInfo, context, incognito = false, onClose, minimized = false, onMinimize, onExpand }: LiveViewProps): ReactNode {
  const t = useT();
  const captionsOn = usePrefs((p) => p.liveCaptions);
  /** What the pickers show: the person's choices, applied to the session as they change. */
  const [pick, setPick] = useState(() => ({ model, voice, language: usePrefs.getState().liveLanguage }));
  const [state, setState] = useState<LiveState>('connecting');
  const [captions, setCaptions] = useState({ user: '', assistant: '' });
  const [muted, setMuted] = useState(false);
  /** Muted by the page because music is playing (unmuting pauses it). */
  const [musicMuted, setMusicMuted] = useState(false);
  const musicPlaying = usePlayerStore((p) => p.isPlaying);
  /** What VinaX AI is shown: the camera or the screen (with a preview), and a note for a photo. */
  const [share, setShare] = useState<{ kind: ShareKind; stream: MediaStream } | null>(null);
  const [shareNote, setShareNote] = useState<string | null>(null);
  const frames = useRef<FrameShare | null>(null);
  const preview = useRef<HTMLVideoElement>(null);
  const photoInput = useRef<HTMLInputElement>(null);
  const [ended, setEnded] = useState<{ message: string | null } | null>(null);
  const [saving, setSaving] = useState(false);
  const [modelName, setModelName] = useState<string | null>(null);
  const [mic, setMic] = useState<{ label: string; silent: boolean } | null>(null);
  const [mics, setMics] = useState<MicDevice[] | null>(null);
  const [micError, setMicError] = useState<string | null>(null);
  const [options, setOptions] = useState(false);
  const [search, setSearch] = useState(searchAtStart);
  const [web, setWeb] = useState<{ sources: SourcesInfo | null; searching: boolean }>({ sources: null, searching: false });
  /** Android app with the route plugin: where the voice plays. Null hides the button. */
  const [route, setRoute] = useState<AudioRoute | null>(null);
  const [routeBusy, setRouteBusy] = useState(false);
  /** An Android app built before the route plugin: it cannot switch, so say how to get the button. */
  const [oldApp] = useState(() => isNativePlatform() && !audioRouteAvailable());
  const session = useRef<LiveSession | null>(null);
  const orb = useRef<HTMLSpanElement>(null);
  const endButton = useRef<HTMLButtonElement>(null);
  const closing = useRef(false);
  /** The page closed mid-call and the transcript went with keepalive: ending later does not save it twice. */
  const left = useRef(false);

  const save = async (s: LiveSession): Promise<string | null> => {
    const turns = s.transcript.turns();
    if (!turns.length || !s.model) return null;
    setSaving(true);
    try {
      const r = await saveLiveTranscript({ conversationId, ...(conversationId && parentMessageId ? { parentMessageId } : {}), model: s.model.id, turns });
      return r.conversationId;
    } catch {
      return null;
    } finally {
      setSaving(false);
    }
  };

  const close = async () => {
    if (closing.current) return;
    closing.current = true;
    const s = session.current;
    s?.stop();
    onClose(s && !left.current ? await save(s) : null);
  };

  // Back ends the full-screen call; in the background it is left alone.
  useDismissOnBack(!minimized, () => void close());

  useEffect(() => {
    const back = document.activeElement as HTMLElement | null;
    endButton.current?.focus();
    const release = holdMusic('pause');
    const prefs = usePrefs.getState();
    const s = new LiveSession({
      thinking, voice: pick.voice, model: pick.model, micId, search: searchAtStart, speaker: prefs.liveSpeaker,
      language: pick.language, music: true, context, personal: personalOf(prefs), conversationId, incognito,
    }, {
      onState: (st) => {
        setState(st);
        if (s.model) setModelName(s.model.name);
        // The session may have started without search (a model that refused it).
        if (st === 'listening') setSearch(s.search);
      },
      onCaptions: setCaptions,
      onWeb: setWeb,
      onMic: (m) => {
        setMic(m);
        if (m.silent) void listMics().then(setMics);
      },
      onRoute: setRoute,
      onLevel: (level) => {
        orb.current?.style.setProperty('--axv-level', String(level));
      },
      onEnd: (reason, error) => {
        if (reason !== 'closed') setEnded({ message: endMessage(reason, error) });
      },
    });
    session.current = s;
    frames.current = new FrameShare((jpeg) => { s.sendFrame(jpeg); }, () => setShare(null));
    void s.start();
    // The page is closing (not going to the background): send what was said so far.
    const onPageHide = () => {
      if (closing.current || left.current || !s.model) return;
      const turns = s.transcript.turns();
      if (!turns.length) return;
      const wire = transcriptKeepaliveBody({ conversationId, ...(conversationId && parentMessageId ? { parentMessageId } : {}), model: s.model.id, turns });
      if (wire && sendKeepalive('/live-transcript', wire)) left.current = true;
    };
    window.addEventListener('pagehide', onPageHide);
    return () => {
      window.removeEventListener('pagehide', onPageHide);
      frames.current?.stop();
      s.stop();
      release();
      back?.focus?.();
    };
    // One session per opening.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const toggleMute = () => {
    const m = !muted;
    // Unmuting while music plays: the music pauses so VinaX AI hears the person, not the song.
    if (!m && musicPlaying) {
      const p = usePlayerStore.getState();
      if (p.isPlaying) p.togglePlay();
    }
    setMusicMuted(false);
    setMuted(m);
    session.current?.setMuted(m);
  };

  // Music started during the call (VinaX AI played it, or the person did): the mic is muted so the
  // song isn't taken for speech; when it stops, a mute the page made is lifted again.
  useEffect(() => {
    if (ended) return;
    if (musicPlaying && !muted) {
      setMusicMuted(true);
      setMuted(true);
      session.current?.setMuted(true);
    } else if (!musicPlaying && musicMuted) {
      setMusicMuted(false);
      setMuted(false);
      session.current?.setMuted(false);
    }
    // Only the music's state drives this.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [musicPlaying]);

  /** Show VinaX AI the camera or the screen (again to stop). */
  const toggleShare = async (kind: ShareKind) => {
    const f = frames.current;
    if (!f) return;
    setShareNote(null);
    if (share?.kind === kind) { f.stop(); setShare(null); return; }
    try {
      await f.start(kind);
      if (f.stream) setShare({ kind, stream: f.stream });
    } catch {
      setShare(null);
      setShareNote(kind === 'camera' ? t('The camera didn’t open. Check that VinaX may use it.') : t('Screen sharing didn’t start.'));
    }
  };
  const flipCamera = async () => {
    try {
      await frames.current?.flip();
      if (frames.current?.stream) setShare({ kind: 'camera', stream: frames.current.stream });
    } catch {
      setShareNote(t('The other camera didn’t open.'));
    }
  };
  /** One photo for VinaX AI to look at. */
  const sendPhoto = async (file: File | undefined) => {
    if (!file) return;
    const jpeg = await photoFrame(file);
    const sent = !!jpeg && !!session.current?.sendFrame(jpeg);
    setShareNote(sent ? t('VinaX AI can see “{name}”. Ask about it.', { name: file.name.slice(0, 40) }) : t('That photo couldn’t be sent. Try another one.'));
  };
  useEffect(() => {
    if (preview.current) preview.current.srcObject = share?.stream ?? null;
  }, [share, minimized]);
  useEffect(() => { if (ended) { frames.current?.stop(); setShare(null); } }, [ended]);

  /** Switch the model, the voice or the language: remembered, and the call reconnects with it. */
  const choose = (patch: Partial<typeof pick>) => {
    setPick((p) => ({ ...p, ...patch }));
    usePrefs.getState().set({
      ...(patch.model !== undefined ? { liveModel: patch.model } : {}),
      ...(patch.voice !== undefined ? { liveVoice: patch.voice } : {}),
      ...(patch.language !== undefined ? { liveLanguage: patch.language } : {}),
    });
    session.current?.setOptions(patch);
  };

  const models = voiceInfo?.liveModels ?? [];
  const voices = voiceInfo?.liveVoices ?? [];
  const languages = voiceInfo?.liveLanguages ?? [];

  const toggleSearch = () => {
    const on = !search;
    setSearch(on);
    usePrefs.getState().set({ liveSearch: on });
    void session.current?.setSearch(on);
  };

  const toggleSpeaker = async () => {
    const on = route !== 'speaker';
    setRouteBusy(true);
    try {
      const now = await session.current?.setSpeaker(on);
      // Remembered only when the switch took (a headset keeps its own route until switched).
      if (now === 'speaker' || now === 'earpiece') usePrefs.getState().set({ liveSpeaker: now === 'speaker' });
    } finally {
      setRouteBusy(false);
    }
  };

  const openOptions = () => {
    const open = !options;
    setOptions(open);
    if (open && mic && !mics) void listMics().then(setMics);
  };
  const switchMic = async (deviceId: string) => {
    setMicError(null);
    try {
      await session.current?.switchMic(deviceId);
      usePrefs.getState().set({ micId: deviceId });
      setMics(await listMics());
    } catch {
      setMicError(t('That microphone didn’t open. Try another one.'));
    }
  };

  const status = t(statusOf({ ended: !!ended, musicMuted, muted, searching: web.searching, state }));
  const orbState = ended ? 'ended' : muted ? 'muted' : state;
  const endLabel = saving ? t('Saving…') : ended ? t('Close') : t('End');

  if (minimized) {
    return (
      <div className="axv-mini" role="region" aria-label={t('Live voice')}>
        {/* Named by what it shows ("Live voice", the status), so the name matches the words on screen. */}
        <button type="button" className="axv-mini-open" onClick={onExpand} title={t('Open Live voice')}>
          <span ref={orb} className={`axv-orb is-mini is-${orbState}`} aria-hidden />
          <span className="axv-mini-text">
            <span className="axv-mini-title">{t('Live voice')}</span>
            <span className="axv-mini-status" role="status">{status}</span>
          </span>
        </button>
        {!ended && (
          <button type="button" className={`axv-icon-btn${muted ? ' is-on' : ''}`} onClick={toggleMute} aria-pressed={muted} aria-label={muted ? t('Unmute microphone') : t('Mute microphone')}>
            {muted ? <MicOffIcon className="ax-ico" /> : <MicIcon className="ax-ico" />}
          </button>
        )}
        <button type="button" className="axv-end is-mini" onClick={() => void close()} disabled={saving}>{endLabel}</button>
      </div>
    );
  }

  const shareFoot = share?.kind === 'camera'
    ? t('Your voice and camera are sent to the voice model to answer.')
    : share?.kind === 'screen'
      ? t('Your voice and screen are sent to the voice model to answer.')
      : t('Your voice is sent to the voice model to answer.');
  const hasPickers = models.length > 0 || voices.length > 0 || languages.length > 0;

  return (
    <div
      className="axv-live"
      role="dialog"
      aria-modal="true"
      aria-labelledby="axv-live-title"
      onKeyDown={(e) => {
        if (e.key === 'Escape') { e.stopPropagation(); void close(); }
        if (e.key === 'Tab') {
          const f = [...e.currentTarget.querySelectorAll<HTMLElement>('button:not([disabled]), select, a[href], input:not([hidden])')].filter((el) => el.offsetParent !== null || el === document.activeElement);
          const i = f.indexOf(document.activeElement as HTMLElement);
          e.preventDefault();
          f[(i + (e.shiftKey ? -1 : 1) + f.length) % f.length]?.focus();
        }
      }}
    >
      <div className="axv-live-top">
        {onMinimize && !ended ? (
          <button type="button" className="axv-icon-btn" onClick={onMinimize} aria-label={t('Keep talking while you browse')} title={t('Keep talking while you browse')}>
            <ChevronDownIcon className="ax-ico" />
          </button>
        ) : <span className="axv-top-spacer" />}
        <div className="axv-live-title">
          <h2 id="axv-live-title">{t('Live voice')}</h2>
          {modelName && <span className="axv-live-model">{modelName}</span>}
        </div>
        {!ended && (hasPickers || searchAllowed || mic) ? (
          <button type="button" className={`axv-icon-btn${options ? ' is-on' : ''}`} onClick={openOptions} aria-expanded={options} aria-controls="axv-live-options" aria-label={t('Voice options')} title={t('Voice options')}>
            <SettingsIcon className="ax-ico" />
          </button>
        ) : <span className="axv-top-spacer" />}
      </div>

      {options && !ended && (
        <div className="axv-options" id="axv-live-options">
          {models.length > 0 && (
            <label className="axv-pick">
              <span>{t('Model')}</span>
              <select value={models.some((m) => m.id === pick.model) ? pick.model : 'auto'} onChange={(e) => choose({ model: e.target.value })}>
                <option value="auto">{t('Auto')}</option>
                {models.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
              </select>
            </label>
          )}
          {voices.length > 0 && (
            <label className="axv-pick">
              <span>{t('Voice')}</span>
              <select value={voices.includes(pick.voice) ? pick.voice : voices[0]} onChange={(e) => choose({ voice: e.target.value })}>
                {voices.map((v) => <option key={v} value={v}>{voiceLabel(v)}</option>)}
              </select>
            </label>
          )}
          {languages.length > 0 && (
            <label className="axv-pick">
              <span>{t('Language')}</span>
              <select value={languages.some((l) => l.code === pick.language) ? pick.language : 'auto'} onChange={(e) => choose({ language: e.target.value })}>
                <option value="auto">{t('Match how I speak')}</option>
                {languages.map((l) => <option key={l.code} value={l.code}>{l.native === l.name ? l.name : `${l.name} · ${l.native}`}</option>)}
              </select>
            </label>
          )}
          {mic && (
            <label className="axv-pick">
              <span>{t('Microphone')}</span>
              <select value="" onChange={(e) => { if (e.target.value) void switchMic(e.target.value); }}>
                <option value="">{mic.label || t('Microphone')}</option>
                {(mics ?? []).filter((d) => d.deviceId !== 'default' && d.deviceId !== 'communications' && cleanMicLabel(d.label) !== mic.label).map((d) => (
                  <option key={d.deviceId} value={d.deviceId}>{cleanMicLabel(d.label) || t('Microphone')}{d.virtual ? ` (${t('virtual')})` : ''}</option>
                ))}
              </select>
            </label>
          )}
          {micError && <p className="axv-note" role="alert">{micError}</p>}
          {searchAllowed && (
            <button type="button" role="switch" aria-checked={search} className="axv-switch" onClick={toggleSearch} disabled={state === 'connecting'}>
              <span className="axv-switch-text">
                <span>{t('Search the web')}</span>
                <span className="axv-switch-sub">{t('For news and current facts')}</span>
              </span>
              <span className={`axv-toggle${search ? ' is-on' : ''}`} aria-hidden />
            </button>
          )}
        </div>
      )}

      <div className="axv-stage">
        <button
          type="button"
          className="axv-orb-btn"
          onClick={() => session.current?.interrupt()}
          disabled={!!ended || state !== 'speaking'}
          aria-label={t('Stop VinaX AI talking')}
        >
          <span ref={orb} className={`axv-orb is-${orbState}`} aria-hidden />
        </button>
        <p className="axv-status" role="status">{status}</p>
        {!ended && state === 'speaking' && !muted && <p className="axv-hint">{t('Tap the orb or start talking to cut in')}</p>}
        {share && (
          <div className="axv-preview">
            <video ref={preview} autoPlay muted playsInline aria-label={share.kind === 'camera' ? t('What your camera shows VinaX AI') : t('The screen you share with VinaX AI')} />
            {share.kind === 'camera' && (
              <button type="button" className="axv-icon-btn axv-flip" onClick={() => void flipCamera()} aria-label={t('Switch camera')}>
                <RetryIcon className="ax-ico" />
              </button>
            )}
          </div>
        )}
        {shareNote && <p className="axv-note" role="status">{shareNote}</p>}
        {ended?.message && <p className="axv-note" role="alert">{ended.message}</p>}
        {!ended && mic?.silent && (
          <p className="axv-note" role="alert">
            {silentMicNotice(mic.label, t('Choose another one in Voice options.'))}
          </p>
        )}
        <div className="axv-captions" hidden={!captionsOn} aria-hidden={!!ended}>
          {captions.user && <p className="axv-cap-you"><span className="sr-only">{t('You:')} </span>{captions.user}</p>}
          {captions.assistant && <p className="axv-cap-ai"><span className="sr-only">{t('VinaX AI:')} </span>{captions.assistant}</p>}
        </div>
        {web.sources && web.sources.items.length > 0 && (
          <section className="axv-sources" aria-label={t('Sources')}>
            <ol>
              {web.sources.items.map((s) => (
                <li key={s.n}>{webUrl(s.url) ? <a href={webUrl(s.url)} target="_blank" rel="noopener noreferrer nofollow">{s.title || s.site}</a> : <span>{s.title || s.site}</span>}</li>
              ))}
            </ol>
          </section>
        )}
      </div>

      <div className="axv-controls">
        {!ended && (
          <button type="button" className={`axv-ctl${muted ? ' is-on' : ''}`} onClick={toggleMute} aria-pressed={muted} aria-label={muted ? t('Unmute microphone') : t('Mute microphone')}>
            {muted ? <MicOffIcon className="ax-ico" /> : <MicIcon className="ax-ico" />}
          </button>
        )}
        {!ended && cameraSupported() && (
          <button type="button" className={`axv-ctl${share?.kind === 'camera' ? ' is-on' : ''}`} onClick={() => void toggleShare('camera')} disabled={state === 'connecting'} aria-pressed={share?.kind === 'camera'} aria-label={t('Camera')}>
            <VideoIcon className="ax-ico" />
          </button>
        )}
        {!ended && screenShareSupported() && (
          <button type="button" className={`axv-ctl${share?.kind === 'screen' ? ' is-on' : ''}`} onClick={() => void toggleShare('screen')} disabled={state === 'connecting'} aria-pressed={share?.kind === 'screen'} aria-label={t('Share screen')}>
            <ScreenShareIcon className="ax-ico" />
          </button>
        )}
        {!ended && (
          <>
            <button type="button" className="axv-ctl" onClick={() => photoInput.current?.click()} disabled={state === 'connecting'} aria-label={t('Show a photo')}>
              <PhotoIcon className="ax-ico" />
            </button>
            <input ref={photoInput} type="file" accept="image/*" hidden onChange={(e) => { void sendPhoto(e.target.files?.[0]); e.target.value = ''; }} />
          </>
        )}
        {!ended && (
          <button type="button" className={`axv-ctl${captionsOn ? ' is-on' : ''}`} onClick={() => usePrefs.getState().set({ liveCaptions: !captionsOn })} aria-pressed={captionsOn} aria-label={t('Captions')}>
            <CaptionsIcon className="ax-ico" />
          </button>
        )}
        {!ended && route && (
          <button
            type="button"
            className={`axv-ctl${route === 'speaker' ? ' is-on' : ''}`}
            onClick={() => void toggleSpeaker()}
            disabled={routeBusy}
            aria-pressed={route === 'speaker'}
            aria-label={t('Loudspeaker')}
            title={route === 'speaker' ? t('On the loudspeaker') : route === 'earpiece' ? t('On the earpiece') : t('On your headset')}
          >
            <VolumeIcon className="ax-ico" />
          </button>
        )}
        <button ref={endButton} type="button" className="axv-end" onClick={() => void close()} disabled={saving}>
          {endLabel}
        </button>
      </div>
      <p className="axv-foot">
        {shareFoot} {search && !ended ? `${t('It may search the web for what you ask.')} ` : ''}{t('What you both say is saved in this chat.')}
        {oldApp && ` ${t('Update the VinaX app to switch between the loudspeaker and the earpiece.')}`}
      </p>
    </div>
  );
}
