/**
 * VinaX AI — Settings, a page of its own the way Claude's settings are
 * (/vinaxai/settings/<section>): a list of sections on the left (a row of
 * tabs on a phone) and one section at a time on the right.
 *
 *   General       Profile (what to call you, your work, about you, how to
 *                 reply), Appearance (colour mode and chat font as cards,
 *                 larger text), Responses (style, language), Notifications,
 *                 Keyboard shortcuts
 *   Account       the signed-in account, a link to VinaX's own settings
 *   Privacy       memory, export, all chats, shared links, delete all chats,
 *                 your artifacts
 *   Capabilities  Skills (SkillsSettings.tsx), artifacts and live previews,
 *                 the default model, Thinking, Web search
 *   Connectors    the built-in connectors and the listener's own MCP servers (ConnectorsSettings.tsx)
 *   Voice         the microphone (with a test meter), the Read aloud voice,
 *                 the Live voice, its language, model and web search
 *
 * Everything here is kept on this device (prefs.ts) except the theme (the
 * app's), memory, skills and connectors (with the account). The app's own
 * Settings page stays for everything that is not VinaX AI.
 */
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from '@/store/toastStore';
import { useAccount } from '@/components/useAccount';
import { deleteConversations } from './api';
import { languageLabel, REPLY_LANGUAGES } from './languages';
import { resetChat } from './store';
import { LIST_KEY } from './Sidebar';
import { cleanMicLabel, closeMic, listMics, micLabelOf, MicError, micNotice, newAudioContext, openMic, silentMicNotice, watchMic, type MicDevice } from './mic';
import { CHAT_FONTS, PERSONAL_MAX, WORK_CHOICES, usePrefs, type ChatFont, type ReplyStyle } from './prefs';
import { voiceLabel } from './live/liveOptions';
import { SharedLinks } from './SharedLinks';
import { MemorySettings } from './MemorySettings';
import { ConnectorsSettings } from './ConnectorsSettings';
import { SkillsSettings } from './SkillsSettings';
import { ArtifactsIcon, ChatsIcon, DownloadIcon, KeyboardIcon, MicIcon, PersonIcon, PlugIcon, ShieldIcon, SlidersIcon, SparkIcon, TrashIcon } from './icons';
import { useSettingsStore } from '@/store/settingsStore';
import { THINKING_CHOICES, type PickerModel, type ThinkingChoice, type VoiceInfo } from './types';
import { THINKING_LABELS, THINKING_NOTES } from './ThinkingPicker';
import type { WebSearch } from './PlusMenu';

import { SETTINGS_PAGES, type SettingsPage } from './settingsPages';
export { settingsPageOf, type SettingsPage, type SettingsSection } from './settingsPages';

const COLOR_MODES: Array<{ value: 'light' | 'system' | 'dark'; label: string }> = [
  { value: 'light', label: 'Light' },
  { value: 'system', label: 'Auto' },
  { value: 'dark', label: 'Dark' },
];

const FONTS: Record<ChatFont, { label: string; sub: string }> = {
  default: { label: 'VinaX', sub: 'The app’s own sans' },
  system: { label: 'System', sub: 'This device’s own font' },
  serif: { label: 'Serif', sub: 'Replies in a serif, like Claude' },
};

const STYLES: Array<{ value: ReplyStyle; label: string }> = [
  { value: 'normal', label: 'Normal: VinaX AI’s usual replies' },
  { value: 'concise', label: 'Concise: shorter, to the point' },
  { value: 'explanatory', label: 'Explanatory: teaches the why, with examples' },
  { value: 'formal', label: 'Formal: clear and professional' },
  { value: 'learning', label: 'Learning: guides you to work it out' },
];

const GROUP_LABEL: Record<string, string> = {
  fast: 'Fast', balanced: 'Balanced', smart: 'Smart', vision: 'Vision', code: 'Code', claude: 'Claude', cloudflare: 'Cloudflare', apinex: 'APInex (free)', more: 'More models',
};
const SEARCH: Array<{ value: WebSearch; label: string }> = [
  { value: 'auto', label: 'Auto: when you ask about something current' },
  { value: 'on', label: 'On: search for every message' },
  { value: 'off', label: 'Off: never search' },
];
const cap = (id: string): string => id.charAt(0).toUpperCase() + id.slice(1);

interface Props {
  page: SettingsPage;
  models: PickerModel[];
  groups: string[];
  voice: VoiceInfo | undefined;
  /** Web search is offered. */
  search: boolean;
  /** Connectors are offered (the owner's switch). */
  connectors?: boolean;
  /** Open the keyboard shortcuts dialog (General → Keyboard shortcuts). */
  onShortcuts?(): void;
}

export function SettingsView({ page, models, groups, voice, search, connectors = false, onShortcuts }: Props): ReactNode {
  const navigate = useNavigate();
  const hasVoice = !!voice && (voice.dictation || voice.readAloud || voice.live);
  const nav: Array<{ id: SettingsPage; label: string; icon: (p: { className?: string }) => ReactNode }> = [
    { id: 'general', label: 'General', icon: SlidersIcon },
    { id: 'account', label: 'Account', icon: PersonIcon },
    { id: 'privacy', label: 'Privacy', icon: ShieldIcon },
    { id: 'capabilities', label: 'Capabilities', icon: SparkIcon },
    ...(connectors ? [{ id: 'connectors' as const, label: 'Connectors', icon: PlugIcon }] : []),
    ...(hasVoice ? [{ id: 'voice' as const, label: 'Voice', icon: MicIcon }] : []),
  ];
  const shown: SettingsPage = nav.some((n) => n.id === page) && SETTINGS_PAGES.includes(page) ? page : 'general';
  const main = useRef<HTMLDivElement>(null);
  useEffect(() => { main.current?.scrollTo?.({ top: 0 }); }, [shown]);
  const label = nav.find((n) => n.id === shown)?.label ?? 'General';
  return (
    <div className="vx-ai-setpage">
      <nav className="vx-ai-setpage-nav" aria-label="Settings">
        <h2 className="vx-ai-setpage-title">Settings</h2>
        <ul>
          {nav.map((n) => (
            <li key={n.id}>
              <Link to={`/vinaxai/settings/${n.id}`} replace className="vx-ai-setpage-link" aria-current={n.id === shown ? 'page' : undefined}>
                <n.icon className="w-4 h-4" /> {n.label}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
      <div className="vx-ai-setpage-main" ref={main}>
        <div className="vx-ai-setpage-col vx-ai-settings-body">
          <h2 className="vx-ai-setpage-h">{label}</h2>
          {shown === 'general' && <General onShortcuts={onShortcuts} />}
          {shown === 'account' && <AccountSection />}
          {shown === 'privacy' && <Privacy onDone={() => navigate('/vinaxai')} />}
          {shown === 'capabilities' && <Capabilities models={models} groups={groups} search={search} />}
          {shown === 'connectors' && connectors && <section aria-label="Connectors"><ConnectorsSettings /></section>}
          {shown === 'voice' && hasVoice && voice && <VoiceSection voice={voice} />}
        </div>
      </div>
    </div>
  );
}

function General({ onShortcuts }: { onShortcuts?(): void }): ReactNode {
  const prefs = usePrefs();
  const account = useAccount();
  const theme = useSettingsStore((s) => s.theme);
  const setTheme = useSettingsStore((s) => s.setTheme);
  const canNotify = typeof Notification !== 'undefined';
  const toggleNotify = async () => {
    if (prefs.notifyDone) { prefs.set({ notifyDone: false }); return; }
    if (!canNotify) { toast('This browser can’t show notifications'); return; }
    let permission = Notification.permission;
    if (permission === 'default') {
      try { permission = await Notification.requestPermission(); } catch { permission = 'denied'; }
    }
    if (permission !== 'granted') { toast('Allow notifications for VinaX in your browser first'); return; }
    prefs.set({ notifyDone: true });
  };
  const fullName = account?.user.name?.trim() || '';
  return (
    <>
      <section aria-labelledby="vx-ai-set-profile-h">
        <h3 id="vx-ai-set-profile-h">Profile</h3>
        <div className="vx-ai-setpage-two">
          <Field id="fullname" label="Full name" hint={fullName ? 'From your VinaX account.' : 'Sign in to VinaX to show your name.'}>
            <input id="vx-ai-set-fullname" type="text" value={fullName} readOnly aria-describedby="vx-ai-set-fullname-hint" />
          </Field>
          <Field id="pname" label="What should VinaX AI call you?">
            <input id="vx-ai-set-pname" type="text" autoComplete="nickname" maxLength={PERSONAL_MAX.name} value={prefs.personalName} placeholder={fullName.split(/\s+/)[0] || 'Your first name'} onChange={(e) => prefs.set({ personalName: e.target.value })} />
          </Field>
        </div>
        <Field id="work" label="What best describes your work?">
          <select id="vx-ai-set-work" value={prefs.personalWork} onChange={(e) => prefs.set({ personalWork: e.target.value })}>
            <option value="">Select your work function</option>
            {WORK_CHOICES.map((w) => <option key={w} value={w}>{w}</option>)}
          </select>
        </Field>
        <Field id="pabout" label="What should VinaX AI know about you?" hint="Your work, interests, what you’re learning. Used in every chat.">
          <textarea id="vx-ai-set-pabout" aria-describedby="vx-ai-set-pabout-hint" rows={3} maxLength={PERSONAL_MAX.about} value={prefs.personalAbout} placeholder="I’m a music student who loves Carnatic and lo-fi…" onChange={(e) => prefs.set({ personalAbout: e.target.value })} />
        </Field>
        <Field id="pinstr" label="What personal preferences should VinaX AI consider in replies?" hint="Tone, length, format, language. It still won’t break its safety rules.">
          <textarea id="vx-ai-set-pinstr" aria-describedby="vx-ai-set-pinstr-hint" rows={3} maxLength={PERSONAL_MAX.instructions} value={prefs.personalInstructions} placeholder="Be brief. Use tables for comparisons. Reply in Telugu when I write in Telugu…" onChange={(e) => prefs.set({ personalInstructions: e.target.value })} />
        </Field>
        <p className="vx-ai-settings-note">Kept on this device and sent with each message so the reply can use it. It isn’t saved with your chats.</p>
      </section>

      <section aria-labelledby="vx-ai-set-look-h">
        <h3 id="vx-ai-set-look-h">Appearance</h3>
        <div className="vx-ai-field">
          <span className="vx-ai-field-label" id="vx-ai-set-mode-l">Colour mode</span>
          <div className="vx-ai-cards" role="radiogroup" aria-labelledby="vx-ai-set-mode-l">
            {COLOR_MODES.map((m) => (
              <button key={m.value} type="button" role="radio" aria-checked={theme === m.value} className="vx-ai-card-opt" onClick={() => setTheme(m.value)}>
                <span className={`vx-ai-mode-preview is-${m.value}`} aria-hidden><i /><i /><i /></span>
                <span>{m.label}</span>
              </button>
            ))}
          </div>
          <small>The same theme as the rest of VinaX.</small>
        </div>
        <div className="vx-ai-field">
          <span className="vx-ai-field-label" id="vx-ai-set-font-l">Chat font</span>
          <div className="vx-ai-cards" role="radiogroup" aria-labelledby="vx-ai-set-font-l">
            {CHAT_FONTS.map((f) => (
              <button key={f} type="button" role="radio" aria-checked={prefs.font === f} className="vx-ai-card-opt" onClick={() => prefs.set({ font: f })}>
                <span className={`vx-ai-font-preview is-${f}`} aria-hidden>Aa</span>
                <span>{FONTS[f].label}</span>
                <span className="vx-ai-opt-sub">{FONTS[f].sub}</span>
              </button>
            ))}
          </div>
        </div>
        <Switch on={prefs.largeText} label="Larger text" sub="Bigger replies and message box" onToggle={() => prefs.set({ largeText: !prefs.largeText })} />
      </section>

      <section aria-labelledby="vx-ai-set-replies-h">
        <h3 id="vx-ai-set-replies-h">Responses</h3>
        <Field id="style" label="Reply style">
          <select id="vx-ai-set-style" value={prefs.style} onChange={(e) => prefs.set({ style: e.target.value as ReplyStyle })}>
            {STYLES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
          </select>
        </Field>
        <Field id="lang" label="Reply language" hint="Every reply is written in this language, whatever language you write in.">
          <select id="vx-ai-set-lang" aria-describedby="vx-ai-set-lang-hint" value={REPLY_LANGUAGES.some((l) => l.code === prefs.replyLanguage) ? prefs.replyLanguage : 'auto'} onChange={(e) => prefs.set({ replyLanguage: e.target.value })}>
            <option value="auto">Match the language I write in</option>
            {REPLY_LANGUAGES.map((l) => <option key={l.code} value={l.code}>{languageLabel(l)}</option>)}
          </select>
        </Field>
      </section>

      <section aria-labelledby="vx-ai-set-notify-h">
        <h3 id="vx-ai-set-notify-h">Notifications</h3>
        <Switch on={prefs.notifyDone} label="Response completions" sub="A notification when a reply finishes while the tab is in the background" onToggle={() => void toggleNotify()} />
        {onShortcuts && (
          <button type="button" className="vx-ai-chip vx-ai-settings-keys" onClick={onShortcuts}>
            <KeyboardIcon className="w-4 h-4" /> Keyboard shortcuts
          </button>
        )}
      </section>
    </>
  );
}

function AccountSection(): ReactNode {
  const account = useAccount();
  const u = account?.user;
  const initial = (u?.name || u?.email || '?').trim().charAt(0).toUpperCase();
  return (
    <section aria-label="Account">
      {u ? (
        <div className="vx-ai-account">
          {u.picture ? <img className="vx-ai-account-pic" src={u.picture} alt="" width={48} height={48} referrerPolicy="no-referrer" /> : <span className="vx-ai-account-pic" aria-hidden>{initial}</span>}
          <div className="vx-ai-account-text">
            <span className="vx-ai-account-name">{u.name || 'Your account'}</span>
            {u.email && <span className="vx-ai-account-email">{u.email}</span>}
          </div>
        </div>
      ) : <p className="vx-ai-settings-note">You’re not signed in.</p>}
      <p className="vx-ai-settings-note">VinaX AI uses your VinaX account: your chats, projects, memory, skills and connectors are kept with it.</p>
      <Link to="/settings" className="vx-ai-chip vx-ai-gallery-link">Manage your VinaX account</Link>
      <p className="vx-ai-settings-note">Sign-in, password, your profile and signing out on every device are in VinaX settings.</p>
    </section>
  );
}

function Privacy({ onDone }: { onDone(): void }): ReactNode {
  const qc = useQueryClient();
  const [askingAll, setAskingAll] = useState(false);
  const [deletingAll, setDeletingAll] = useState(false);
  // Delete all chats: a batch at a time until none are left (DELETE /api/ai/conversations { all }).
  const deleteAll = async () => {
    setDeletingAll(true);
    try {
      let total = 0;
      for (let i = 0; i < 20; i += 1) {
        const r = await deleteConversations({ all: true });
        total += r.deleted;
        if (r.deleted < 500) break;
      }
      toast(total === 1 ? 'Chat deleted' : `${total} chats deleted`);
      resetChat();
      setAskingAll(false);
      onDone();
    } catch {
      toast('Couldn’t delete your chats. Try again.');
    } finally {
      setDeletingAll(false);
      void qc.invalidateQueries({ queryKey: LIST_KEY });
    }
  };
  return (
    <>
      <section id="vx-ai-set-memory" aria-labelledby="vx-ai-set-memory-h">
        <h3 id="vx-ai-set-memory-h">Memory</h3>
        <MemorySettings />
      </section>
      <section id="vx-ai-set-chats" aria-labelledby="vx-ai-set-chats-h">
        <h3 id="vx-ai-set-chats-h">Your chats</h3>
        <button
          type="button"
          className="vx-ai-chip"
          onClick={() => {
            void import('./exportChats')
              .then((m) => m.downloadAiChats())
              .then(() => toast('VinaX AI chats downloaded'))
              .catch(() => toast('Couldn’t download your chats. Try again.'));
          }}
        >
          <DownloadIcon className="w-4 h-4" /> Export all chats
        </button>
        <p className="vx-ai-settings-note">A JSON file of every chat, with all its versions. Your chats stay with your account.</p>
        <Link to="/vinaxai/chats" className="vx-ai-chip vx-ai-gallery-link">
          <ChatsIcon className="w-4 h-4" /> All chats
        </Link>
        <p className="vx-ai-settings-note">Every chat in one list, where you can pick several and delete them together.</p>
        <Link to="/vinaxai/artifacts" className="vx-ai-chip vx-ai-gallery-link">
          <ArtifactsIcon className="w-4 h-4" /> Your artifacts
        </Link>
        <p className="vx-ai-settings-note">Every page, component, diagram, image, document and piece of code your chats made, in one place.</p>
        {askingAll ? (
          <span className="vx-ai-mem-ask" role="group" aria-label="Delete every chat?">
            <button type="button" className="vx-ai-chip" onClick={() => setAskingAll(false)} disabled={deletingAll}>Keep</button>
            <button type="button" className="vx-ai-chip is-danger" onClick={() => void deleteAll()} disabled={deletingAll}>{deletingAll ? 'Deleting…' : 'Delete all my chats'}</button>
          </span>
        ) : (
          <button type="button" className="vx-ai-chip vx-ai-settings-danger" onClick={() => setAskingAll(true)}>
            <TrashIcon className="w-4 h-4" /> Delete all chats
          </button>
        )}
        <p className="vx-ai-settings-note">Deletes every chat and its shared links. Projects, memory and your artifacts’ chats go too. This can’t be undone.</p>
        <SharedLinks onNavigate={() => undefined} />
        <p className="vx-ai-settings-note">These settings are kept on this device. <Link to="/settings">VinaX settings</Link> has everything else.</p>
      </section>
    </>
  );
}

function Capabilities({ models, groups, search }: { models: PickerModel[]; groups: string[]; search: boolean }): ReactNode {
  const prefs = usePrefs();
  const groupOrder = [...groups, ...models.map((m) => m.group).filter((g) => !groups.includes(g))].filter((g, i, a) => a.indexOf(g) === i);
  const modelOk = prefs.model === 'auto' || models.some((m) => m.id === prefs.model);
  return (
    <>
      <section id="vx-ai-set-skills" aria-labelledby="vx-ai-set-skills-h">
        <h3 id="vx-ai-set-skills-h">Skills</h3>
        <SkillsSettings />
      </section>
      <section aria-labelledby="vx-ai-set-artifacts-h">
        <h3 id="vx-ai-set-artifacts-h">Artifacts</h3>
        <Switch on={prefs.artifacts} label="Artifacts" sub="Whole files, pages, charts and diagrams open in their own panel" onToggle={() => prefs.set({ artifacts: !prefs.artifacts })} />
        <Switch on={prefs.inlinePreviews && prefs.artifacts} disabled={!prefs.artifacts} label="Live previews in replies" sub="Shows pages, charts and diagrams right in the chat" onToggle={() => prefs.set({ inlinePreviews: !prefs.inlinePreviews })} />
      </section>
      <section id="vx-ai-set-chat" aria-labelledby="vx-ai-set-chat-h">
        <h3 id="vx-ai-set-chat-h">Model and thinking</h3>
        <Field id="model" label="Model" hint="The same choice as the model menu under the message box.">
          <select id="vx-ai-set-model" aria-describedby="vx-ai-set-model-hint" value={modelOk ? prefs.model : 'auto'} onChange={(e) => prefs.set({ model: e.target.value })}>
            <option value="auto">Auto: picks the best model for each message</option>
            {groupOrder.map((g) => {
              const list = models.filter((m) => m.group === g);
              if (!list.length) return null;
              return (
                <optgroup key={g} label={GROUP_LABEL[g] ?? cap(g)}>
                  {list.map((m) => (
                    <option key={m.id} value={m.id} disabled={!m.available}>
                      {m.name} · {m.provider}{m.available ? '' : m.reason === 'busy' ? ' (busy)' : m.reason === 'locked' ? ' (locked)' : ' (unavailable)'}
                    </option>
                  ))}
                </optgroup>
              );
            })}
          </select>
        </Field>
        <Field id="thinking" label="Thinking">
          <select id="vx-ai-set-thinking" value={prefs.thinking} onChange={(e) => prefs.set({ thinking: e.target.value as ThinkingChoice })}>
            {THINKING_CHOICES.map((c) => <option key={c} value={c}>{THINKING_LABELS[c]} — {THINKING_NOTES[c]}</option>)}
          </select>
        </Field>
        {search && (
          <Field id="search" label="Web search">
            <select id="vx-ai-set-search" value={prefs.webSearch} onChange={(e) => prefs.set({ webSearch: e.target.value as WebSearch })}>
              {SEARCH.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
            </select>
          </Field>
        )}
      </section>
    </>
  );
}

function VoiceSection({ voice }: { voice: VoiceInfo }): ReactNode {
  const prefs = usePrefs();
  const read = voice.voices.includes(prefs.voice) ? prefs.voice : voice.voices[0];
  const live = voice.liveVoices.includes(prefs.liveVoice) ? prefs.liveVoice : voice.liveVoices[0];
  const liveModels = voice.liveModels ?? [];
  const liveModel = liveModels.some((m) => m.id === prefs.liveModel) ? prefs.liveModel : 'auto';
  return (
    <section id="vx-ai-set-voice" aria-label="Voice">
      {(voice.dictation || voice.live) && <MicSetting />}
      {voice.readAloud && read && (
        <Field id="read" label="Read aloud voice">
          <select id="vx-ai-set-read" value={read} onChange={(e) => prefs.set({ voice: e.target.value })}>
            {voice.voices.map((v) => <option key={v} value={v}>{cap(v)}</option>)}
          </select>
        </Field>
      )}
      {(voice.live || voice.readAloud) && live && (
        <Field id="live" label="Live voice" hint="Also reads long replies aloud.">
          <select id="vx-ai-set-live" aria-describedby="vx-ai-set-live-hint" value={live} onChange={(e) => prefs.set({ liveVoice: e.target.value })}>
            {voice.liveVoices.map((v) => <option key={v} value={v}>{voiceLabel(v)}</option>)}
          </select>
        </Field>
      )}
      {voice.live && (voice.liveLanguages?.length ?? 0) > 0 && (
        <Field id="livelang" label="Live voice language" hint="Live voice replies in this language and doesn’t switch unless you ask.">
          <select id="vx-ai-set-livelang" aria-describedby="vx-ai-set-livelang-hint" value={voice.liveLanguages!.some((l) => l.code === prefs.liveLanguage) ? prefs.liveLanguage : 'auto'} onChange={(e) => prefs.set({ liveLanguage: e.target.value })}>
            <option value="auto">Match how I speak</option>
            {voice.liveLanguages!.map((l) => <option key={l.code} value={l.code}>{l.native === l.name ? l.name : `${l.name} · ${l.native}`}</option>)}
          </select>
        </Field>
      )}
      {voice.live && liveModels.length > 0 && (
        <Field id="livemodel" label="Live voice model" hint="If it can’t connect, Live voice uses the next one.">
          <select id="vx-ai-set-livemodel" aria-describedby="vx-ai-set-livemodel-hint" value={liveModel} onChange={(e) => prefs.set({ liveModel: e.target.value })}>
            <option value="auto">Auto: the best one that’s free right now</option>
            {liveModels.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
          </select>
        </Field>
      )}
      {voice.live && voice.liveSearch && (
        <Switch on={prefs.liveSearch} label="Search the web in Live voice" sub="Looks up news and current facts while you talk" onToggle={() => prefs.set({ liveSearch: !prefs.liveSearch })} />
      )}
    </section>
  );
}

/** An on/off setting. */
function Switch({ on, label, sub, disabled, onToggle }: { on: boolean; label: string; sub: string; disabled?: boolean; onToggle(): void }): ReactNode {
  return (
    <button type="button" role="switch" aria-checked={on} disabled={disabled} className="vx-ai-setting-switch" onClick={onToggle}>
      <span className="vx-ai-menu-text">
        <span>{label}</span>
        <span className="vx-ai-opt-sub">{sub}</span>
      </span>
      <span className={`vx-ai-switch${on ? ' is-on' : ''}`} aria-hidden />
    </button>
  );
}

/** A labelled setting; the hint is the control's description, not part of its name. */
function Field({ id, label, hint, children }: { id: string; label: string; hint?: string; children: ReactNode }): ReactNode {
  return (
    <div className="vx-ai-field">
      <label htmlFor={`vx-ai-set-${id}`}>{label}</label>
      {children}
      {hint && <small id={`vx-ai-set-${id}-hint`}>{hint}</small>}
    </div>
  );
}

/** The microphone: Automatic or a device, and a test that shows what the mic hears. */
function MicSetting(): ReactNode {
  const micId = usePrefs((s) => s.micId);
  const set = usePrefs((s) => s.set);
  const [mics, setMics] = useState<MicDevice[]>([]);
  const [test, setTest] = useState<{ level: number; label: string; heard: boolean; secs: number } | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const stopTest = useRef<() => void>(() => undefined);

  useEffect(() => {
    void listMics().then(setMics);
    const md = navigator.mediaDevices;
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
      setNote(heard ? `“${label || 'Your microphone'}” works.` : silentMicNotice(label, 'Pick another one above.'));
      stopTest.current = () => undefined;
    };
  };

  return (
    <div className="vx-ai-field">
      <label htmlFor="vx-ai-mic">Microphone</label>
      <select
        id="vx-ai-mic"
        value={known ? micId : ''}
        onChange={(e) => { stopTest.current(); setNote(null); set({ micId: e.target.value }); }}
      >
        <option value="">Automatic (skips silent virtual devices)</option>
        {choices.map((m, i) => (
          <option key={m.deviceId} value={m.deviceId}>
            {cleanMicLabel(m.label) || `Microphone ${i + 1}`}{m.virtual ? ' (virtual)' : ''}
          </option>
        ))}
      </select>
      {!named && <small>Test the mic once to see your microphones by name.</small>}
      <div className="vx-ai-mic-test">
        <button type="button" className="vx-ai-chip" onClick={() => void runTest()} aria-pressed={!!test}>
          <MicIcon className="w-4 h-4" /> {test ? 'Stop test' : 'Test microphone'}
        </button>
        {test && (
          <span className="vx-ai-mic-live" role="status" aria-label={test.heard ? 'Hearing sound' : 'No sound yet'}>
            <span className="vx-ai-mic-bar" aria-hidden><i style={{ width: `${Math.round(test.level * 100)}%` }} /></span>
            <span className="vx-ai-mic-name">{test.label || 'Microphone'}</span>
          </span>
        )}
      </div>
      {test && !test.heard && test.secs >= 2 && <small role="alert">{silentMicNotice(test.label, 'Pick another one above.')}</small>}
      {note && !test && <small role="status">{note}</small>}
    </div>
  );
}
