/**
 * VinaX AI — voice (phase 6): speech to text for dictation, text to speech
 * for Read aloud, and the short-lived tokens Live voice connects with.
 * Provider details were checked against the providers' docs on 2026-10-31
 * (README.md (VinaX AI), "Voice"):
 *
 *   Dictation   Groq whisper-large-v3-turbo → whisper-large-v3 → Gemini
 *               gemini-3.5-transcribe → gemini-transcribe-1 → gemini-3.8-flash (the audio reaches
 *               Gemini through its Files API, so the Worker never base64s it).
 *   Read aloud  Groq Orpheus (English, or Arabic for Arabic text; 200
 *               characters a request, WAV) → Gemini TTS (3.8 Flash, 3.8
 *               Flash-Lite, 2.5 Flash preview, 3.1 Flash preview). Text in an Indian script
 *               goes straight to Gemini TTS.
 *   Live        Gemini Live over a WebSocket from the browser, with a
 *               one-use token from POST /v1beta/auth_tokens (never the key).
 *
 * Upstream error bodies are read only to classify them. Failures rest the
 * model for a while (the same rules as chat models, ./cooldown.ts restFor).
 */
import { classifyHttp, errorText, ProviderError, asProviderError } from './errors';
import { restFor } from './cooldown';
import type { AiEnv } from './types';

const GROQ = 'https://api.groq.com/openai/v1';
const GEMINI = 'https://generativelanguage.googleapis.com';

// ---------- models and voices ----------

export const STT_GROQ_MODELS = ['whisper-large-v3-turbo', 'whisper-large-v3'] as const;
export const STT_GEMINI_MODELS = ['gemini-3.5-transcribe', 'gemini-transcribe-1', 'gemini-3.8-flash'] as const;
/** Gemini's dedicated transcription models: they take the audio alone, no prompt. */
const TRANSCRIBE_ONLY: ReadonlySet<string> = new Set(['gemini-3.5-transcribe', 'gemini-transcribe-1']);

export const TTS_ENGLISH = 'canopylabs/orpheus-v1-english';
export const TTS_ARABIC = 'canopylabs/orpheus-arabic-saudi';
// 3.1 Flash TTS preview needs a voice; geminiSpeak always sends one.
export const TTS_GEMINI_MODELS = ['gemini-3.8-flash-tts', 'gemini-3.8-flash-lite-tts', 'gemini-2.5-flash-preview-tts', 'gemini-3.1-flash-tts-preview'] as const;

/** Orpheus English voices (Groq's list); Troy is the default. */
export const READ_VOICES = ['troy', 'autumn', 'diana', 'hannah', 'austin', 'daniel'] as const;
export const DEFAULT_READ_VOICE = 'troy';
/** Arabic text is read by Orpheus Arabic's default voice. */
export const ARABIC_VOICE = 'abdullah';

/**
 * Gemini's 30 prebuilt voices, offered for Live (and for Read aloud when
 * Gemini reads). Google: native audio Live models take any TTS voice
 * (checked 2026-11-05). The first ten are the ones offered before.
 */
export const LIVE_VOICES = [
  'Kore', 'Puck', 'Charon', 'Aoede', 'Fenrir', 'Leda', 'Orus', 'Zephyr', 'Sulafat', 'Achird',
  'Callirrhoe', 'Autonoe', 'Enceladus', 'Iapetus', 'Umbriel', 'Algieba', 'Despina', 'Erinome', 'Algenib', 'Rasalgethi',
  'Laomedeia', 'Achernar', 'Alnilam', 'Schedar', 'Gacrux', 'Pulcherrima', 'Zubenelgenubi', 'Vindemiatrix', 'Sadachbia', 'Sadaltager',
] as const;
export const DEFAULT_LIVE_VOICE = 'Kore';

/**
 * Live models in Auto's order; Extended thinking puts the thinking one
 * first, and a model picked in VinaX AI settings goes before them all. The
 * owner's probe (2026-10-31) connected to each of these. ("-latest" is not
 * in Google's docs but answered the probe.) Gemini 4 Live joined on
 * 2026-12-16 from the owner's checked list, after the two fastest.
 */
export const LIVE_MODELS = [
  { id: 'gemini-3.8-live', name: 'Gemini 3.8 Live' },
  { id: 'gemini-3.1-flash-live-preview', name: 'Gemini 3.1 Flash Live' },
  { id: 'gemini-4-live', name: 'Gemini 4 Live' },
  { id: 'gemini-2.5-flash-native-audio-latest', name: 'Gemini 2.5 Flash Native Audio' },
  { id: 'gemini-2.5-flash-native-audio-preview-12-2025', name: 'Gemini 2.5 Flash Native Audio (Dec 2025)' },
  { id: 'gemini-2.5-flash-native-audio-preview-09-2025', name: 'Gemini 2.5 Flash Native Audio (Sep 2025)' },
] as const;
export const LIVE_THINKING_MODEL = { id: 'gemini-3.8-live-extended-thinking', name: 'Gemini 3.8 Live (Extended thinking)' } as const;
/**
 * The Live models that can search the web on VinaX's Gemini key. A live test
 * on 2026-11-03 found Gemini 3.8 Live and 3.1 Flash Live close the socket
 * with "You exceeded your current quota" as soon as the search tool is in
 * the setup (search is not in their free allowance), while 2.5 Flash Native
 * Audio searched and named its sources. With search on, these go first.
 */
export const LIVE_SEARCH_MODELS: readonly string[] = [
  'gemini-2.5-flash-native-audio-latest',
  'gemini-2.5-flash-native-audio-preview-12-2025',
  'gemini-2.5-flash-native-audio-preview-09-2025',
];
/** Every Live model, as offered in VinaX AI settings. */
export const ALL_LIVE_MODELS: ReadonlyArray<{ id: string; name: string }> = [...LIVE_MODELS, LIVE_THINKING_MODEL];

/** Live replies are saved with model id `gemini-live:<id>`; their label under the reply. */
export const LIVE_ID_PREFIX = 'gemini-live:';
export function liveLabel(modelId: string): { name: string; provider: string } | null {
  if (!modelId.startsWith(LIVE_ID_PREFIX)) return null;
  const id = modelId.slice(LIVE_ID_PREFIX.length);
  const m = ALL_LIVE_MODELS.find((x) => x.id === id);
  return m ? { name: m.name, provider: 'Google Gemini' } : null;
}

export const LIVE_WS_URL = 'wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContentConstrained';

/** Characters Orpheus takes in one request. */
export const ORPHEUS_MAX_CHARS = 200;
/** Characters per Gemini TTS request (about 40 s of speech: the first audio comes quickly). */
export const GEMINI_TTS_CHARS = 600;
/** A Read aloud at most this long starts on Orpheus; longer ones use one Gemini voice throughout. */
export const ORPHEUS_REPLY_MAX = 800;

const groqKey = (env: AiEnv): string | null => env.GROQ_API_KEY?.trim() || null;
const geminiKey = (env: AiEnv): string | null => env.GEMINI_API_KEY?.trim() || null;

export interface VoiceAvailability {
  dictation: boolean;
  readAloud: boolean;
  live: boolean;
}

export const voiceAvailability = (env: AiEnv): VoiceAvailability => ({
  dictation: !!groqKey(env) || !!geminiKey(env),
  readAloud: !!groqKey(env) || !!geminiKey(env),
  live: !!geminiKey(env),
});

// ---------- rests ----------

const rests = new Map<string, number>();

export function voiceResting(model: string, now = Date.now()): boolean {
  const until = rests.get(model) ?? 0;
  return until > now;
}

export function noteVoiceFailure(model: string, err: ProviderError, now = Date.now()): void {
  const rest = restFor(err, now);
  if (!rest) return;
  if ((rests.get(model) ?? 0) < rest.until) rests.set(model, rest.until);
}

/** Voice models resting now, for the owner's Health card. */
export function voiceRestSnapshot(now = Date.now()): Array<{ model: string; until: string }> {
  return [...rests].filter(([, until]) => until > now).map(([model, until]) => ({ model, until: new Date(until).toISOString() }));
}

/** Test seam. */
export function _resetVoiceRests(): void {
  rests.clear();
}

// ---------- text for speech ----------

/** Arabic text gets the Arabic voice. */
export function isMostlyArabic(text: string): boolean {
  const letters = text.match(/\p{L}/gu)?.length ?? 0;
  const arabic = text.match(/\p{Script=Arabic}/gu)?.length ?? 0;
  return letters > 0 && arabic / letters > 0.5;
}

/**
 * The Indian scripts Orpheus English cannot read: Devanagari (Hindi,
 * Marathi…), Bengali, Gurmukhi, Gujarati, Oriya, Tamil, Telugu, Kannada and
 * Malayalam. Vowel signs are marks, not letters, so both are counted; the
 * scripts' own digits and dandas are not (English with Devanagari numbers
 * stays English).
 */
const INDIC = /(?=[\p{L}\p{M}])[\p{Script=Devanagari}\p{Script=Bengali}\p{Script=Gurmukhi}\p{Script=Gujarati}\p{Script=Oriya}\p{Script=Tamil}\p{Script=Telugu}\p{Script=Kannada}\p{Script=Malayalam}]/gu;

/** Text mostly in an Indian script, read by Gemini TTS (multilingual) whatever its length. */
export function isMostlyIndic(text: string): boolean {
  const letters = text.match(/[\p{L}\p{M}]/gu)?.length ?? 0;
  const indic = text.match(INDIC)?.length ?? 0;
  return letters > 0 && indic / letters > 0.5;
}

/**
 * Split text into pieces of at most `max` characters, at sentence ends when
 * it can, then at commas, then at spaces (a word longer than `max` is cut).
 */
export function splitSpeech(text: string, max: number): string[] {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (!clean) return [];
  const sentences = clean.match(/[^.!?…。؟]+(?:[.!?…。؟]+["'”’)]*|$)\s*/g) ?? [clean];
  const units: string[] = [];
  for (const s of sentences.map((x) => x.trim()).filter(Boolean)) {
    if (s.length <= max) { units.push(s); continue; }
    // Too long: break at commas or semicolons, then at spaces.
    let rest = s;
    while (rest.length > max) {
      const window = rest.slice(0, max + 1);
      let at = Math.max(window.lastIndexOf(', '), window.lastIndexOf('; '), window.lastIndexOf('، '));
      if (at < max / 3) at = window.lastIndexOf(' ');
      if (at < max / 3) at = max - 1;
      units.push(rest.slice(0, at + 1).trim());
      rest = rest.slice(at + 1).trim();
    }
    if (rest) units.push(rest);
  }
  const out: string[] = [];
  for (const u of units) {
    const last = out[out.length - 1];
    if (last && last.length + 1 + u.length <= max) out[out.length - 1] = `${last} ${u}`;
    else out.push(u);
  }
  return out;
}

// ---------- speech (text to speech) ----------

export type SpeechAudio =
  /** A whole audio file (Orpheus: WAV). */
  | { kind: 'file'; bytes: Uint8Array; mime: string }
  /** Base64 audio as Gemini sent it (WAV, or raw 16-bit PCM when `mime` says L16). */
  | { kind: 'base64'; data: string; mime: string };

const TTS_TIMEOUT_MS = 25_000;

/** One piece of speech from Orpheus (≤ ORPHEUS_MAX_CHARS). */
export async function orpheusSpeak(env: AiEnv, model: string, voice: string, text: string, signal?: AbortSignal): Promise<SpeechAudio> {
  const key = groqKey(env);
  if (!key) throw new ProviderError('not_configured');
  const timeout = AbortSignal.timeout(TTS_TIMEOUT_MS);
  const sig = signal ? AbortSignal.any([signal, timeout]) : timeout;
  try {
    const res = await fetch(`${GROQ}/audio/speech`, {
      method: 'POST',
      headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' },
      body: JSON.stringify({ model, input: text, voice, response_format: 'wav' }),
      signal: sig,
    });
    if (!res.ok) throw classifyHttp(res.status, res.headers, await errorText(res));
    const bytes = new Uint8Array(await res.arrayBuffer());
    if (!bytes.length) throw new ProviderError('empty');
    return { kind: 'file', bytes, mime: 'audio/wav' };
  } catch (e) {
    throw asProviderError(e, sig);
  }
}

/**
 * Pull `inlineData` out of a Gemini reply without parsing the whole JSON
 * (the audio is megabytes of base64; string searches cost far less CPU).
 */
export function inlineAudio(body: string): { data: string; mime: string } | null {
  const key = body.search(/"data"\s*:\s*"/);
  if (key < 0) return null;
  const start = body.indexOf('"', body.indexOf(':', key)) + 1;
  const end = body.indexOf('"', start);
  if (start <= 0 || end <= start) return null;
  const mime = /"mimeType"\s*:\s*"([^"]{1,100})"/.exec(body)?.[1] ?? 'audio/wav';
  return { data: body.slice(start, end), mime };
}

/** One piece of speech from a Gemini TTS model. */
export async function geminiSpeak(env: AiEnv, model: string, voice: string, text: string, signal?: AbortSignal): Promise<SpeechAudio> {
  const key = geminiKey(env);
  if (!key) throw new ProviderError('not_configured');
  // Google's guide now names the voice `voiceConfig.voice`; older models take
  // `prebuiltVoiceConfig.voiceName`. A 400 on the first shape tries the second.
  const shapes = [{ voice }, { prebuiltVoiceConfig: { voiceName: voice } }];
  let last: ProviderError = new ProviderError('upstream');
  for (const voiceConfig of shapes) {
    const timeout = AbortSignal.timeout(TTS_TIMEOUT_MS);
    const sig = signal ? AbortSignal.any([signal, timeout]) : timeout;
    try {
      const res = await fetch(`${GEMINI}/v1beta/models/${model}:generateContent`, {
        method: 'POST',
        headers: { 'x-goog-api-key': key, 'content-type': 'application/json' },
        body: JSON.stringify({
          contents: [{ role: 'user', parts: [{ text }] }],
          generationConfig: { responseModalities: ['AUDIO'], speechConfig: { voiceConfig } },
        }),
        signal: sig,
      });
      if (!res.ok) {
        last = classifyHttp(res.status, res.headers, await errorText(res));
        if (last.kind === 'bad_request') continue;
        throw last;
      }
      const audio = inlineAudio(await res.text());
      if (!audio || !audio.data) throw new ProviderError('empty');
      return { kind: 'base64', data: audio.data, mime: audio.mime };
    } catch (e) {
      throw asProviderError(e, sig);
    }
  }
  throw last;
}

/** The Read aloud plan: which engine reads, with which voice, in which pieces. */
export interface SpeechPlan {
  engine: 'orpheus' | 'gemini';
  model: string;
  voice: string;
  pieces: string[];
}

/** The Gemini TTS models that may read now, in order. */
export const geminiTtsModels = (env: AiEnv, now = Date.now()): string[] => (geminiKey(env) ? TTS_GEMINI_MODELS.filter((m) => !voiceResting(m, now)) : []);

/**
 * Choose who reads. Orpheus (the brief's voice) reads short replies; a long
 * one is read by one Gemini voice from start to end, because Orpheus takes
 * 200 characters a request and its free allowance is a few requests a
 * minute: switching voices half-way through a reply sounds broken. Text in
 * an Indian script always goes to Gemini (Orpheus reads only English and
 * Arabic); with no Gemini model free there is no plan (the route answers
 * language_unavailable, see isMostlyIndic).
 */
export function planSpeech(env: AiEnv, text: string, voices: { read: string; live: string }, now = Date.now()): SpeechPlan | null {
  const gemini = geminiTtsModels(env, now);
  if (isMostlyIndic(text)) {
    return gemini.length ? { engine: 'gemini', model: gemini[0], voice: voices.live, pieces: splitSpeech(text, GEMINI_TTS_CHARS) } : null;
  }
  const arabic = isMostlyArabic(text);
  const orpheus = arabic ? TTS_ARABIC : TTS_ENGLISH;
  const orpheusOk = !!groqKey(env) && !voiceResting(orpheus, now);
  if (orpheusOk && (text.length <= ORPHEUS_REPLY_MAX || !gemini.length)) {
    return { engine: 'orpheus', model: orpheus, voice: arabic ? ARABIC_VOICE : voices.read, pieces: splitSpeech(text, ORPHEUS_MAX_CHARS) };
  }
  if (gemini.length) return { engine: 'gemini', model: gemini[0], voice: voices.live, pieces: splitSpeech(text, GEMINI_TTS_CHARS) };
  return null;
}

// ---------- dictation (speech to text) ----------

const STT_TIMEOUT_MS = 30_000;

/** The file name Groq reads the format from. */
export function clipName(mime: string): string {
  if (mime.includes('webm')) return 'clip.webm';
  if (mime.includes('ogg') || mime.includes('opus')) return 'clip.ogg';
  if (mime.includes('mp4') || mime.includes('m4a') || mime.includes('aac')) return 'clip.m4a';
  if (mime.includes('mpeg') || mime.includes('mp3')) return 'clip.mp3';
  if (mime.includes('wav')) return 'clip.wav';
  if (mime.includes('flac')) return 'clip.flac';
  return 'clip.webm';
}

export const AUDIO_TYPES = ['audio/webm', 'audio/ogg', 'audio/mp4', 'audio/m4a', 'audio/x-m4a', 'audio/aac', 'audio/mpeg', 'audio/mp3', 'audio/wav', 'audio/x-wav', 'audio/wave', 'audio/flac', 'video/webm'] as const;
/** Groq's free-tier file cap. */
export const MAX_CLIP_BYTES = 25 * 1024 * 1024;
/** Gemini reads clips up to this size (the fallback uploads the clip first). */
export const MAX_GEMINI_CLIP_BYTES = 20 * 1024 * 1024;

export async function groqTranscribe(env: AiEnv, model: string, clip: Uint8Array, mime: string): Promise<string> {
  const key = groqKey(env);
  if (!key) throw new ProviderError('not_configured');
  const form = new FormData();
  form.append('file', new Blob([clip as Uint8Array<ArrayBuffer>], { type: mime }), clipName(mime));
  form.append('model', model);
  form.append('response_format', 'json');
  form.append('temperature', '0');
  const sig = AbortSignal.timeout(STT_TIMEOUT_MS);
  try {
    const res = await fetch(`${GROQ}/audio/transcriptions`, { method: 'POST', headers: { authorization: `Bearer ${key}` }, body: form, signal: sig });
    if (!res.ok) throw classifyHttp(res.status, res.headers, await errorText(res));
    const j = (await res.json().catch(() => null)) as { text?: unknown } | null;
    if (!j || typeof j.text !== 'string') throw new ProviderError('upstream');
    return j.text.trim();
  } catch (e) {
    throw asProviderError(e, sig);
  }
}

/** Upload a clip to Gemini's Files API (two requests, no base64); the file's uri. */
async function geminiUpload(key: string, clip: Uint8Array, mime: string): Promise<string> {
  const start = await fetch(`${GEMINI}/upload/v1beta/files`, {
    method: 'POST',
    headers: {
      'x-goog-api-key': key,
      'X-Goog-Upload-Protocol': 'resumable',
      'X-Goog-Upload-Command': 'start',
      'X-Goog-Upload-Header-Content-Length': String(clip.length),
      'X-Goog-Upload-Header-Content-Type': mime,
      'content-type': 'application/json',
    },
    body: JSON.stringify({ file: { display_name: 'dictation' } }),
    signal: AbortSignal.timeout(15_000),
  });
  const url = start.headers.get('x-goog-upload-url');
  if (!start.ok || !url) throw classifyHttp(start.status, start.headers, await errorText(start));
  await start.body?.cancel().catch(() => undefined);
  const done = await fetch(url, {
    method: 'POST',
    headers: { 'content-length': String(clip.length), 'X-Goog-Upload-Offset': '0', 'X-Goog-Upload-Command': 'upload, finalize' },
    body: clip as Uint8Array<ArrayBuffer>,
    signal: AbortSignal.timeout(STT_TIMEOUT_MS),
  });
  if (!done.ok) throw classifyHttp(done.status, done.headers, await errorText(done));
  const j = (await done.json().catch(() => null)) as { file?: { uri?: unknown } } | null;
  const uri = j?.file?.uri;
  if (typeof uri !== 'string' || !uri) throw new ProviderError('upstream');
  return uri;
}

/** The text of a Gemini generateContent reply. */
function replyText(j: unknown): string {
  const parts = (j as { candidates?: Array<{ content?: { parts?: Array<{ text?: unknown; thought?: unknown }> } }> } | null)?.candidates?.[0]?.content?.parts ?? [];
  return parts.filter((p) => typeof p.text === 'string' && p.thought !== true).map((p) => p.text as string).join('').trim();
}

const TRANSCRIBE_PROMPT = 'Write down exactly what is said in this audio, in the language it is spoken in. Reply with the words only: no labels, timestamps or notes. If nobody speaks, reply with nothing.';

/** Gemini's turn at a clip: the dedicated transcription model, then Flash with a prompt. One upload serves both. */
export async function geminiTranscribe(env: AiEnv, clip: Uint8Array, mime: string, models: readonly string[]): Promise<{ text: string; model: string }> {
  const key = geminiKey(env);
  if (!key) throw new ProviderError('not_configured');
  let uri: string;
  try {
    uri = await geminiUpload(key, clip, mime);
  } catch (e) {
    throw asProviderError(e);
  }
  let last: ProviderError = new ProviderError('upstream');
  for (const model of models) {
    const sig = AbortSignal.timeout(STT_TIMEOUT_MS);
    try {
      const parts: unknown[] = [{ fileData: { mimeType: mime, fileUri: uri } }];
      if (!TRANSCRIBE_ONLY.has(model)) parts.push({ text: TRANSCRIBE_PROMPT });
      const res = await fetch(`${GEMINI}/v1beta/models/${model}:generateContent`, {
        method: 'POST',
        headers: { 'x-goog-api-key': key, 'content-type': 'application/json' },
        body: JSON.stringify({ contents: [{ role: 'user', parts }] }),
        signal: sig,
      });
      if (!res.ok) throw classifyHttp(res.status, res.headers, await errorText(res));
      const text = replyText(await res.json().catch(() => null));
      // An empty transcript from a dedicated model is a known hiccup: ask the next one.
      if (!text && TRANSCRIBE_ONLY.has(model)) { last = new ProviderError('empty'); continue; }
      return { text, model };
    } catch (e) {
      last = asProviderError(e, sig);
      noteVoiceFailure(model, last);
    }
  }
  throw last;
}

// ---------- Live (ephemeral tokens) ----------

export interface LiveSetup {
  model: string;
  generationConfig: {
    responseModalities: ['AUDIO'];
    speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: string } } };
    thinkingConfig?: { thinkingBudget: number } | { thinkingLevel: string };
  };
  systemInstruction: { parts: Array<{ text: string }> };
  /** `languageCodes`: hints for Google's speech-to-text (the captions), else it guesses the language. */
  inputAudioTranscription: { languageCodes?: string[] };
  outputAudioTranscription: Record<string, never>;
  contextWindowCompression: { slidingWindow: Record<string, never> };
  /** When the listener has finished speaking (Live API voice activity detection). */
  realtimeInputConfig?: { automaticActivityDetection: { endOfSpeechSensitivity: 'END_SENSITIVITY_HIGH'; silenceDurationMs: number } };
  /** Web search: the model's own search tool (Live API `tools`, checked 2026-11-02); music: LIVE_MUSIC_TOOLS. */
  tools?: Array<{ googleSearch: Record<string, never> } | { functionDeclarations: readonly LiveFunction[] }>;
}

/**
 * How long a pause ends the listener's turn. Google's default is about
 * 800 ms and its guide recommends 500–800 ms (checked 2026-11-05); the low
 * end makes replies start sooner without cutting people off mid-sentence.
 */
export const LIVE_SILENCE_MS = 500;

/**
 * The quickest thinking each Live model takes (Google's Live guide,
 * 2026-11-05): 3.1 Flash Live takes `minimal`; 2.5 Flash Live takes a token
 * budget (0 = answer straight away); 3.8 Live must not be sent one, and
 * the Extended thinking model is picked to think, so it keeps its default.
 */
export function quickThinking(model: string): { thinkingBudget: number } | { thinkingLevel: string } | null {
  if (model === 'gemini-3.1-flash-live-preview') return { thinkingLevel: 'minimal' };
  if (model.startsWith('gemini-2.5-flash-native-audio')) return { thinkingBudget: 0 };
  return null;
}

export interface LiveFunction {
  name: string;
  description: string;
  parameters?: { type: 'object'; properties: Record<string, { type: 'string'; description: string }>; required: string[] };
}

/**
 * Music control in Live voice: Gemini calls these and the page runs them in
 * VinaX's own player (frontend live/musicTools.ts), then sends the result
 * back as a toolResponse. Names and arguments are kept in step there.
 */
export const LIVE_MUSIC_TOOLS: readonly LiveFunction[] = [
  {
    name: 'play_music',
    description: 'Find music in VinaX and play the best match now: a song, artist, album, mood or genre. Returns what started playing, or that nothing was found.',
    parameters: { type: 'object', properties: { query: { type: 'string', description: 'What to play, in a few words, e.g. "Yaman flute", "AR Rahman", "calm lo-fi", "Shape of You".' } }, required: ['query'] },
  },
  { name: 'pause_music', description: 'Pause the music that is playing.' },
  { name: 'resume_music', description: 'Resume the paused song.' },
  { name: 'next_song', description: 'Skip to the next song in the queue.' },
  { name: 'previous_song', description: 'Go back to the previous song (or the start of this one).' },
  { name: 'now_playing', description: 'Say which song is loaded, by whom, and whether it is playing.' },
];

/**
 * The first message of a Live session. `tuned` adds the speed settings
 * (quick end of turn, quick thinking); the page asks again without them
 * when a model refuses the setup (an invalid-argument close).
 */
export function liveSetup(model: string, voice: string, prompt: string, search = false, tuned = false, heard: readonly string[] = [], music = false): LiveSetup {
  const tools = [...(search ? [{ googleSearch: {} }] : []), ...(music ? [{ functionDeclarations: LIVE_MUSIC_TOOLS }] : [])];
  const thinking = tuned ? quickThinking(model) : null;
  return {
    model: `models/${model}`,
    generationConfig: {
      responseModalities: ['AUDIO'],
      speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: voice } } },
      ...(thinking ? { thinkingConfig: thinking } : {}),
    },
    systemInstruction: { parts: [{ text: prompt }] },
    // The listener's language for the captions (a lean setup leaves it out too).
    inputAudioTranscription: tuned && heard.length ? { languageCodes: [...heard] } : {},
    outputAudioTranscription: {},
    contextWindowCompression: { slidingWindow: {} },
    ...(tuned ? { realtimeInputConfig: { automaticActivityDetection: { endOfSpeechSensitivity: 'END_SENSITIVITY_HIGH' as const, silenceDurationMs: LIVE_SILENCE_MS } } } : {}),
    ...(tools.length ? { tools } : {}),
  };
}

/** How long a token may start a session, and how long it lives. */
export const LIVE_START_WINDOW_MS = 2 * 60_000;
export const LIVE_TOKEN_TTL_MS = 30 * 60_000;

/**
 * The bodies tried for POST /v1beta/auth_tokens, in order. Google's guide
 * locks a token with `liveConnectConstraints { model, config }`; its API
 * reference names `bidiGenerateContentSetup` instead. The last body is an
 * unlocked one-use token (the page still sends this setup), so a change in
 * Google's field names cannot take Live down. The probe reports which worked.
 */
export function tokenBodies(setup: LiveSetup, now = Date.now()): Array<{ shape: 'constraints' | 'setup' | 'plain'; body: Record<string, unknown> }> {
  const times = { uses: 1, expireTime: new Date(now + LIVE_TOKEN_TTL_MS).toISOString(), newSessionExpireTime: new Date(now + LIVE_START_WINDOW_MS).toISOString() };
  const config = {
    responseModalities: setup.generationConfig.responseModalities,
    speechConfig: setup.generationConfig.speechConfig,
    systemInstruction: setup.systemInstruction,
    inputAudioTranscription: setup.inputAudioTranscription,
    outputAudioTranscription: {},
    contextWindowCompression: setup.contextWindowCompression,
    ...(setup.generationConfig.thinkingConfig ? { thinkingConfig: setup.generationConfig.thinkingConfig } : {}),
    ...(setup.realtimeInputConfig ? { realtimeInputConfig: setup.realtimeInputConfig } : {}),
    // The token is locked to the search tool too, so the page can't add it.
    ...(setup.tools ? { tools: setup.tools } : {}),
  };
  return [
    { shape: 'constraints', body: { ...times, liveConnectConstraints: { model: setup.model, config } } },
    { shape: 'setup', body: { ...times, bidiGenerateContentSetup: setup } },
    { shape: 'plain', body: times },
  ];
}

/**
 * The setup the page sends on the socket. A locked token (`constraints` or
 * `setup` shape) already carries the whole config, system instruction
 * included, and the constrained endpoint applies it; so the instructions
 * (owner text, memory, the chat so far) stay on the server and the page gets
 * the rest. An unlocked (`plain`) token needs the page to send everything.
 * Old pages send whatever setup they are given, so both work for them.
 */
export function pageSetup(setup: LiveSetup, shape: string): LiveSetup | Omit<LiveSetup, 'systemInstruction'> {
  if (shape === 'plain') return setup;
  const rest: Partial<LiveSetup> = { ...setup };
  delete rest.systemInstruction;
  return rest as Omit<LiveSetup, 'systemInstruction'>;
}

/**
 * The body shape Google last accepted, tried first next time: a refused
 * shape costs a round trip before every Live session (kept per isolate).
 */
let goodShape: string | null = null;

/** Test seam. */
export function _resetTokenShape(): void {
  goodShape = null;
}

export async function mintLiveToken(env: AiEnv, setup: LiveSetup, now = Date.now()): Promise<{ token: string; shape: string; expiresAt: string }> {
  const key = geminiKey(env);
  if (!key) throw new ProviderError('not_configured');
  let last: ProviderError = new ProviderError('upstream');
  const bodies = tokenBodies(setup, now);
  const known = bodies.findIndex((b) => b.shape === goodShape);
  if (known > 0) bodies.unshift(...bodies.splice(known, 1));
  for (const { shape, body } of bodies) {
    const sig = AbortSignal.timeout(10_000);
    try {
      const res = await fetch(`${GEMINI}/v1beta/auth_tokens`, {
        method: 'POST',
        headers: { 'x-goog-api-key': key, 'content-type': 'application/json' },
        body: JSON.stringify(body),
        signal: sig,
      });
      if (!res.ok) {
        last = classifyHttp(res.status, res.headers, await errorText(res));
        // Only a refused body shape moves on to the next shape.
        if (last.kind === 'bad_request') continue;
        throw last;
      }
      const j = (await res.json().catch(() => null)) as { name?: unknown } | null;
      if (typeof j?.name !== 'string' || !j.name) throw new ProviderError('upstream');
      goodShape = shape;
      return { token: j.name, shape, expiresAt: body.expireTime as string };
    } catch (e) {
      throw asProviderError(e, sig);
    }
  }
  throw last;
}
