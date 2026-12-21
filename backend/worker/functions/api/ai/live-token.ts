/**
 * VinaX AI — POST /api/ai/live-token: a one-use, short-lived token for one
 * Live voice session. The page opens Gemini Live's WebSocket with it; the
 * Gemini key never leaves the Worker.
 *
 *   { thinking?: boolean,        // Extended thinking on: the thinking Live model first
 *     model?: "<live model id>", // picked in VinaX AI settings: tried before the rest
 *     skip?: ["<live model id>"],// models that just failed to connect (the page asks again)
 *     search?: boolean,          // web search in Live voice (only when the owner allows search)
 *     recap?: [{ role, text }],  // what was said before a reconnect (the latest 20 turns are kept)
 *     context?: [{ role, text }],// the typed chat Live voice was opened from (the latest 12 turns are kept)
 *     language?: "auto" | "<code>", // hold replies to one language (instructions/voice.ts LIVE_LANGUAGES)
 *     lean?: true,               // without the speed settings (the model refused them), and without music control
 *     music?: true,              // music control: the setup carries LIVE_MUSIC_TOOLS (the page runs them in its player)
 *     personal?: { name?, about?, instructions?, style?, styleSet? }, // VinaX AI settings → Personalisation, never
 *                                  // stored; the account's saved preferences and style fill what it leaves out
 *     conversationId?, incognito?, // whose memory applies (none in an incognito chat); a chat in a
 *                                  // project brings the project's instructions (LIVE_PROJECT_CHARS, no knowledge files)
 *     voice?: "<Gemini voice>", timezone?, locale? }
 *
 *   → 200 { token, url, setup, model: { id, name }, search, tuned, music, locked, expiresAt }
 *         `setup` is the first message the page sends on the socket; the
 *         token is locked to it where Google allows that (`locked`), and
 *         then the setup comes without its system instruction: the token
 *         carries it, so the instructions never reach the page. `search` says
 *         whether the setup carries the search tool; `tuned` whether it
 *         carries the speed settings (quick end of turn, quick thinking).
 *   → 401 signed_out · 429 rate_limited | voice_busy
 *   → 503 ai_not_configured | ai_disabled | unavailable | voice_unavailable
 */
import { CORS, accountOf, json } from '../../_lib/authShared';
import { readJsonCapped } from '../../_lib/body';
import { voiceFailure, voiceGate } from '../../_lib/ai/voiceGate';
import { aiSettings } from '../../_lib/ai/config';
import {
  ALL_LIVE_MODELS, DEFAULT_LIVE_VOICE, LIVE_MODELS, LIVE_SEARCH_MODELS, LIVE_THINKING_MODEL, LIVE_VOICES, LIVE_WS_URL, liveSetup, mintLiveToken, noteVoiceFailure, pageSetup, voiceResting,
} from '../../_lib/ai/voice';
import { chatContextBlock, firstNameOf, languageReminder, transcriptionLanguages, ownerBlock, personalBlock, projectBlock, safeLocale, safeTimezone, sanitizePersonal, voicePrompt, voiceRecapBlock } from '../../_lib/ai/instructions';
import { memoryBlock, memoryFor } from '../../_lib/ai/memory';
import { loadProjectContext } from '../../_lib/ai/projects';
import { getConversation } from '../../_lib/ai/store';
import { mergePersonal, readUserSettings } from '../../_lib/ai/userSettings';
import { asProviderError } from '../../_lib/ai/errors';
import type { AiEnv } from '../../_lib/ai/types';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const onRequestOptions = async (): Promise<Response> => new Response(null, { status: 204, headers: { ...CORS, 'access-control-allow-methods': 'POST, OPTIONS' } });

/**
 * The Live models to offer, in order, without the ones the page says failed:
 * the picked one first, then (with web search on) the models that can
 * search, then the thinking one when Extended thinking is on, then Auto's
 * order. Others stay behind as fallbacks.
 */
export function liveCandidates(thinking: boolean, skip: readonly string[], now = Date.now(), picked: unknown = null, search = false): Array<{ id: string; name: string }> {
  const first = ALL_LIVE_MODELS.find((m) => m.id === picked);
  const searchers = search ? LIVE_MODELS.filter((m) => LIVE_SEARCH_MODELS.includes(m.id)) : [];
  const all = [...(first ? [first] : []), ...searchers, ...(thinking ? [LIVE_THINKING_MODEL] : []), ...LIVE_MODELS];
  return all.filter((m, i) => all.findIndex((x) => x.id === m.id) === i && !skip.includes(m.id) && !voiceResting(m.id, now));
}

/** Characters of a project's instructions a Live setup carries (the setup is kept small). */
export const LIVE_PROJECT_CHARS = 2_000;

/**
 * The project block for Live voice: the chat's project name and its
 * instructions, cut to LIVE_PROJECT_CHARS at a word, never its knowledge
 * files (the model is told so, to point the listener to the typed chat).
 */
export function liveProjectBlock(p: { name: string; instructions?: string | null }): string {
  let instructions = (p.instructions ?? '').trim();
  if (instructions.length > LIVE_PROJECT_CHARS) {
    const cut = instructions.slice(0, LIVE_PROJECT_CHARS);
    const space = cut.lastIndexOf(' ');
    instructions = `${space > LIVE_PROJECT_CHARS * 0.8 ? cut.slice(0, space) : cut} […]`;
  }
  return [
    projectBlock({ name: p.name, instructions, documents: [], notes: [] }, 0),
    "The project's files are not part of a Live voice call. If the user asks about them, say they can ask in the typed chat.",
  ].join('\n');
}

/** The Live call's project block, or null (no chat, no project, or the database did not answer). */
async function liveProject(env: AiEnv, sub: string, conversationId: string | null): Promise<string | null> {
  if (!conversationId) return null;
  const conv = await getConversation(env, sub, conversationId);
  if (!conv.ok || !conv.value?.project_id) return null;
  const ctx = await loadProjectContext(env, sub, conv.value.project_id, { files: false });
  return ctx ? liveProjectBlock(ctx.project) : null;
}

export const onRequestPost = async (ctx: { request: Request; env: AiEnv }): Promise<Response> => {
  const { request, env } = ctx;
  const gate = await voiceGate(request, env, 'ai-live-token', 'live');
  if (!gate.ok) return gate.res;
  const read = await readJsonCapped<Record<string, unknown> | null>(request, 32 * 1024);
  if (!read.ok) return json({ error: 'bad_request' }, 400);
  const body = read.value && typeof read.value === 'object' ? read.value : {};
  const skip = Array.isArray(body.skip) ? body.skip.filter((s): s is string => typeof s === 'string').slice(0, 10) : [];
  const voice = (LIVE_VOICES as readonly string[]).includes(body.voice as string) ? (body.voice as string) : DEFAULT_LIVE_VOICE;
  const settings = await aiSettings(env);
  // The owner's search switch covers Live voice too.
  const search = body.search === true && settings.search;
  const candidates = liveCandidates(body.thinking === true, skip, Date.now(), body.model, search);
  if (!candidates.length) return voiceFailure([]);
  const tuned = body.lean !== true;
  // A lean setup is the fallback for a model that refused the setup: the music tools go too.
  const music = body.music === true && tuned;
  const heard = transcriptionLanguages(body.language, safeLocale(body.locale));
  const conversationId = typeof body.conversationId === 'string' && UUID.test(body.conversationId) ? body.conversationId : null;
  const [account, memory, project, saved] = await Promise.all([
    accountOf(env, gate.sub),
    memoryFor(env, gate.sub, conversationId, body.incognito === true).catch(() => null),
    liveProject(env, gate.sub, conversationId).catch(() => null),
    // The account's saved preferences and style (schema 33); a failed read goes without them.
    readUserSettings(env, gate.sub).then((r) => (r.ok ? r.value : null)).catch(() => null),
  ]);
  const personal = mergePersonal(sanitizePersonal(body.personal), saved);
  const accountName = firstNameOf(account.ok ? account.value?.name : null);
  // What the model is told besides the spoken prompt: the owner's
  // instructions, the chat's project, the listener's preferences, memory,
  // then the typed chat and the call so far.
  const extra = [
    ownerBlock(settings.instructions),
    project,
    personalBlock(personal),
    memory ? memoryBlock(memory, '', { voice: true }) : null,
    chatContextBlock(body.context),
    voiceRecapBlock(body.recap),
    languageReminder(body.language),
  ].filter((b): b is string => !!b);

  const kinds: string[] = [];
  for (const model of candidates) {
    const spoken = voicePrompt({
      now: new Date(),
      timezone: safeTimezone(body.timezone),
      locale: safeLocale(body.locale),
      firstName: personal?.name || accountName,
      modelName: model.name,
      providerName: 'Google',
      maker: 'Google',
    }, search, body.language, music);
    const prompt = [spoken, ...extra].join('\n\n');
    const setup = liveSetup(model.id, voice, prompt, search, tuned, heard, music);
    try {
      const t = await mintLiveToken(env, setup);
      console.log(JSON.stringify({ route: 'ai-live-token', provider: 'gemini', model: model.id, shape: t.shape, search, tuned, music, ok: true }));
      // A locked token keeps the instructions on the server (voice.ts pageSetup).
      return json({ token: t.token, url: LIVE_WS_URL, setup: pageSetup(setup, t.shape), model, search, tuned, music, locked: t.shape !== 'plain', expiresAt: t.expiresAt });
    } catch (e) {
      const err = asProviderError(e);
      kinds.push(err.kind);
      noteVoiceFailure(model.id, err);
      console.log(JSON.stringify({ route: 'ai-live-token', provider: 'gemini', model: model.id, ok: false, kind: err.kind, status: err.status }));
      // A refused key or spent allowance is the same for every Live model.
      if (err.kind === 'auth' || err.kind === 'quota' || err.kind === 'not_configured') break;
    }
  }
  return voiceFailure(kinds);
};
