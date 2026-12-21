/**
 * VinaX AI — this device's chat preferences: the model picked in the
 * composer ('auto' or a registry id), the Thinking choice, whether the
 * desktop sidebar is collapsed, the voices for Read aloud and Live, the
 * Live model, language and captions, web search in Live voice, the microphone, the Personalisation
 * and Features choices in VinaX AI's settings (sent with each message, never
 * stored on the server), the reply language, the chat font and text size,
 * and the finished-reply notification.
 * Kept in localStorage under a key the boot migration does not sweep (it
 * clears the old `vinax.ai…` keys).
 */
import { create } from 'zustand';
import { deviceLanguage } from './live/liveOptions';
import { THINKING_CHOICES, type ThinkingChoice } from './types';

export const PREFS_KEY = 'vinax.vxai.prefs.v1';

export interface ChatPrefs {
  model: string;
  /** Web search: 'auto' searches when a message is about something current. */
  webSearch: 'auto' | 'on' | 'off';
  /** Thinking: Auto (judged per message), or a fixed level; also the default for new chats. */
  thinking: ThinkingChoice;
  sidebarCollapsed: boolean;
  /** Read aloud voice (Groq Orpheus id); the server checks it against its list. */
  voice: string;
  /** Live voice (a Gemini voice), also used when Gemini reads aloud. */
  liveVoice: string;
  /** Live model: 'auto' or a Live model id from GET /api/ai/models (the server checks it). */
  liveModel: string;
  /** Microphone deviceId picked in Settings; '' = automatic (a real mic, never a silent virtual one). */
  micId: string;
  /** Artifacts: whole files, pages, charts and diagrams in their own panel. */
  artifacts: boolean;
  /** Show html, svg, diagram and React artifacts as live previews inside the reply. */
  inlinePreviews: boolean;
  /** Personalisation: what VinaX AI calls the user ('' = the account's first name). */
  personalName: string;
  personalAbout: string;
  personalInstructions: string;
  /** Live voice may search the web (when the owner allows it). */
  liveSearch: boolean;
  /** Android app: Live voice plays on the loudspeaker (true) or the earpiece, like a phone call. */
  liveSpeaker: boolean;
  /** The language Live voice replies in: a code, or 'auto' (follows the user, without hopping between languages). */
  liveLanguage: string;
  /** Live voice shows what each side says. */
  liveCaptions: boolean;
  /** The language every reply is written in ('auto' = the language the listener writes in). */
  replyLanguage: string;
  /** The chat's reading face: VinaX AI's own, the device's, or a serif. */
  font: ChatFont;
  /** Larger text in replies and the composer. */
  largeText: boolean;
  /** A system notification when a reply finishes while the tab is in the background. */
  notifyDone: boolean;
  /** The connectors switched on in the + menu (built-in ids and the listener's own), sent with each message. */
  connectors: string[];
  /** Skills: VinaX AI picks a matching skill by itself (off = only a skill picked by hand or with /name). */
  skillsAuto: boolean;
  /** The built-in skills switched off in Settings → Capabilities → Skills. */
  skillsOff: string[];
  /** Settings → General: what best describes the listener's work (sent with Personalisation). */
  personalWork: string;
  /** Which defaults round the saved prefs have seen (PREFS_REV); an older one gets the new defaults once. */
  rev: number;
}

/**
 * 2 (2026-12-05): artifacts open in the side panel
 * with only a card in the chat (live previews in replies off), and replies
 * read in a serif. Applied once to saved prefs from before; a choice made
 * after that is kept.
 */
export const PREFS_REV = 2;

export type ChatFont = 'default' | 'system' | 'serif';
export const CHAT_FONTS: readonly ChatFont[] = ['default', 'system', 'serif'];

/** The built-in reply styles (the + menu and Settings › Personalization). */
export type ReplyStyle = 'normal' | 'concise' | 'explanatory' | 'formal' | 'learning';
export const REPLY_STYLES: readonly ReplyStyle[] = ['normal', 'concise', 'explanatory', 'formal', 'learning'];
export const PERSONAL_MAX = Object.freeze({ name: 40, about: 1_500, instructions: 1_500 });
/** Settings → General → "What best describes your work?" ('' = not said). */
export const WORK_CHOICES: readonly string[] = ['Student', 'Software engineering', 'Design', 'Data and analytics', 'Education', 'Research', 'Writing and content', 'Marketing and sales', 'Business and finance', 'Healthcare', 'Law', 'Music and the arts', 'Other'];

const DEFAULTS: ChatPrefs = {
  liveLanguage: deviceLanguage(), liveCaptions: true, replyLanguage: 'auto', font: 'serif', largeText: false, notifyDone: false,
  model: 'auto', webSearch: 'auto', thinking: 'auto', sidebarCollapsed: false, voice: 'troy', liveVoice: 'Kore', liveModel: 'auto', micId: '',
  artifacts: true, inlinePreviews: false, personalName: '', personalAbout: '', personalInstructions: '', liveSearch: true, liveSpeaker: true,
  connectors: [], skillsAuto: true, skillsOff: [], personalWork: '', rev: PREFS_REV,
};
const text = (v: unknown, max: number): string => (typeof v === 'string' ? v.slice(0, max) : '');
const VOICE_ID = /^[A-Za-z]{2,20}$/;
const LIVE_MODEL_ID = /^[a-z0-9][a-z0-9.-]{1,80}$/;
const LANGUAGE = /^(?:auto|[a-z]{2,3})$/;

function load(): ChatPrefs {
  try {
    const raw = JSON.parse(localStorage.getItem(PREFS_KEY) ?? 'null') as Partial<ChatPrefs> | null;
    if (!raw || typeof raw !== 'object') return DEFAULTS;
    const older = !(typeof raw.rev === 'number' && raw.rev >= PREFS_REV);
    return {
      model: typeof raw.model === 'string' && raw.model.length < 200 ? raw.model : 'auto',
      webSearch: raw.webSearch === 'on' || raw.webSearch === 'off' ? raw.webSearch : 'auto',
      // The older on/off Extended thinking switch becomes the Extended level.
      thinking: THINKING_CHOICES.includes(raw.thinking as ThinkingChoice) ? (raw.thinking as ThinkingChoice) : (raw as { extendedThinking?: unknown }).extendedThinking === true ? 'extended' : 'auto',
      sidebarCollapsed: raw.sidebarCollapsed === true,
      voice: typeof raw.voice === 'string' && VOICE_ID.test(raw.voice) ? raw.voice : DEFAULTS.voice,
      liveVoice: typeof raw.liveVoice === 'string' && VOICE_ID.test(raw.liveVoice) ? raw.liveVoice : DEFAULTS.liveVoice,
      liveModel: typeof raw.liveModel === 'string' && (raw.liveModel === 'auto' || LIVE_MODEL_ID.test(raw.liveModel)) ? raw.liveModel : 'auto',
      micId: typeof raw.micId === 'string' && raw.micId.length <= 200 ? raw.micId : '',
      artifacts: raw.artifacts !== false,
      inlinePreviews: older ? false : raw.inlinePreviews === true,
      personalName: text(raw.personalName, PERSONAL_MAX.name),
      personalAbout: text(raw.personalAbout, PERSONAL_MAX.about),
      personalInstructions: text(raw.personalInstructions, PERSONAL_MAX.instructions),
      liveSearch: raw.liveSearch !== false,
      liveSpeaker: raw.liveSpeaker !== false,
      liveLanguage: typeof raw.liveLanguage === 'string' && LANGUAGE.test(raw.liveLanguage) ? raw.liveLanguage : DEFAULTS.liveLanguage,
      liveCaptions: raw.liveCaptions !== false,
      replyLanguage: typeof raw.replyLanguage === 'string' && LANGUAGE.test(raw.replyLanguage) ? raw.replyLanguage : 'auto',
      // Before rev 2 the face had no real serif: the default face becomes the serif once; a picked one stays.
      font: CHAT_FONTS.includes(raw.font as ChatFont) && !(older && raw.font === 'default') ? (raw.font as ChatFont) : 'serif',
      largeText: raw.largeText === true,
      notifyDone: raw.notifyDone === true,
      connectors: Array.isArray(raw.connectors) ? raw.connectors.filter((c): c is string => typeof c === 'string' && c.length <= 60).slice(0, 20) : [],
      skillsAuto: raw.skillsAuto !== false,
      skillsOff: Array.isArray(raw.skillsOff) ? raw.skillsOff.filter((c): c is string => typeof c === 'string' && c.length <= 40).slice(0, 40) : [],
      personalWork: WORK_CHOICES.includes(raw.personalWork as string) ? (raw.personalWork as string) : '',
      rev: PREFS_REV,
    };
  } catch {
    return DEFAULTS;
  }
}

interface PrefsStore extends ChatPrefs {
  set(patch: Partial<ChatPrefs>): void;
}

/**
 * The Personalisation block a chat request carries from this device (name,
 * what older versions kept here, the reply language), or undefined when
 * nothing is set. The reply style is not sent from here: the account's saved
 * style applies, or the one picked for the chat (engine/store.ts).
 */
export function personalOf(p: Pick<ChatPrefs, 'personalName' | 'personalAbout' | 'personalInstructions' | 'replyLanguage'> & { personalWork?: string }): { name?: string; about?: string; instructions?: string; language?: string } | undefined {
  const name = p.personalName.trim();
  const about = [p.personalWork ? `Work: ${p.personalWork}.` : '', p.personalAbout.trim()].filter(Boolean).join(' ').slice(0, PERSONAL_MAX.about);
  const instructions = p.personalInstructions.trim();
  const language = p.replyLanguage !== 'auto' ? p.replyLanguage : '';
  if (!name && !about && !instructions && !language) return undefined;
  return { ...(name ? { name } : {}), ...(about ? { about } : {}), ...(instructions ? { instructions } : {}), ...(language ? { language } : {}) };
}

export const usePrefs = create<PrefsStore>()((set, get) => ({
  ...load(),
  set: (patch) => {
    set(patch);
    const all = get();
    const saved = Object.fromEntries((Object.keys(DEFAULTS) as Array<keyof ChatPrefs>).map((k) => [k, all[k]]));
    try { localStorage.setItem(PREFS_KEY, JSON.stringify(saved)); } catch { /* storage blocked: this session only */ }
  },
}));
