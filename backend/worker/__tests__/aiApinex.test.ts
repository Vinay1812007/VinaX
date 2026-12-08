/**
 * VinaX AI — APInex (api.apinex.bond): its free/* models are an
 * OpenAI-compatible provider with one account-wide allowance, so they are
 * picked by hand only, never in a ladder, rested together on a 429, and
 * checked a few seconds apart when paused.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { apinex } from '../functions/_lib/ai/adapters/openaiCompat';
import { PROVIDER_NAMES, providerConfigured } from '../functions/_lib/ai/adapters';
import { supportsToolLoop } from '../functions/_lib/ai/connectors/toolLoop';
import { _resetCooldowns, isCooling, noteFailure } from '../functions/_lib/ai/cooldown';
import { ProviderError } from '../functions/_lib/ai/errors';
import { isLockedModel } from '../functions/_lib/ai/claudeAccess';
import { CHECK_GAP_MS, runModelCheck } from '../functions/_lib/ai/modelCheck';
import { APPROVED_MODELS, LADDERS, MODELS, PAUSED_MODELS, PICKER_GROUPS, modelById } from '../functions/_lib/ai/models';
import { firstEventMsFor } from '../functions/api/ai/chat';
import { resetSettingsMemo } from '../functions/_lib/settings';
import { DB_ENV, fakeDb } from './helpers/fakeDb';
import type { AiEnv, ChatRequest, ModelSpec } from '../functions/_lib/ai/types';
import { fixture, sseResponse } from './helpers/aiStreams';

const APINEX = MODELS.filter((s) => s.provider === 'apinex');
const LUNA = 'apinex:free/gpt-6-luna';

beforeEach(() => { _resetCooldowns(); resetSettingsMemo(); });
afterEach(() => vi.unstubAllGlobals());

const GONE = ['free/claude-opus-4.6', 'free/gemini-3.1-pro', 'free/kimi-k3', 'free/hy4', 'free/drex-v2.0', 'free/jev-1.13'];

describe('APInex models', () => {
  it('are the 11 free/* models that answered without a subscription, in their own group, approved and in no ladder', () => {
    expect(APINEX.length).toBe(11);
    for (const s of APINEX) {
      expect(s.upstream, s.id).toMatch(/^free\/[a-z0-9.-]+$/);
      expect(s.group).toBe('apinex');
      expect(APPROVED_MODELS.has(s.id), s.id).toBe(true);
      expect(PAUSED_MODELS.has(s.id), s.id).toBe(false);
      for (const ladder of Object.values(LADDERS)) expect(ladder).not.toContain(s.id);
      expect(isLockedModel(s)).toBe(false);
      // APInex sends only keep-alives until the first chunk is ready (up to 16 s live).
      expect(s.firstEventMs).toBe(30_000);
      expect(firstEventMsFor(false, s)).toBe(30_000);
    }
    expect(PICKER_GROUPS).toContain('apinex');
    // Subscription-only (402, which would rest every APInex model) and /v1/decisions models are left out.
    for (const id of GONE) expect(modelById(MODELS, `apinex:${id}`), id).toBeNull();
    // Images: only where the live check read a red square right.
    expect(APINEX.filter((s) => s.flags.vision).map((s) => s.upstream).sort()).toEqual(['free/deepseek-v4.1-flash', 'free/gemini-4-hydrogen', 'free/glm-5.3-flash', 'free/glm-5.3-flashx', 'free/gpt-6-luna', 'free/minimax-m3.1-flash', 'free/muse-spark-1.3']);
    expect(PROVIDER_NAMES.apinex).toBe('APInex');
  });

  it('need APINEX_API_KEY, and take connectors', () => {
    expect(providerConfigured({} as AiEnv, 'apinex')).toBe(false);
    expect(providerConfigured({ APINEX_API_KEY: 'ak' } as AiEnv, 'apinex')).toBe(true);
    for (const s of APINEX) expect(supportsToolLoop(s), s.id).toBe(true);
  });

  it('stream from api.apinex.bond with the bearer key', async () => {
    const calls: Array<{ url: string; init: RequestInit }> = [];
    vi.stubGlobal('fetch', vi.fn(async (url: string, init: RequestInit) => {
      calls.push({ url: String(url), init });
      return sseResponse(fixture('groq-gpt-oss.sse'), 3);
    }));
    const req: ChatRequest = {
      model: modelById(MODELS, LUNA)!, system: 'SYSTEM', messages: [{ role: 'user', text: 'hi' }], maxOutputTokens: 1024,
      reasoning: 'default', webSearch: false, signal: new AbortController().signal,
    };
    const out: string[] = [];
    for await (const ev of apinex.stream({ APINEX_API_KEY: 'ak_test' } as AiEnv, req)) if (ev.type === 'text') out.push(ev.delta);
    expect(out.join('')).toBe('Yaman is an evening raga.');
    expect(calls[0].url).toBe('https://api.apinex.bond/v1/chat/completions');
    expect((calls[0].init.headers as Record<string, string>).authorization).toBe('Bearer ak_test');
    expect(JSON.parse(String(calls[0].init.body))).toMatchObject({ model: 'free/gpt-6-luna', stream: true });
  });

  it('rest together on a 429: the allowance is the whole account’s', () => {
    const now = Date.now();
    noteFailure(modelById(MODELS, LUNA)!, new ProviderError('rate', { status: 429 }), now);
    expect(isCooling(modelById(MODELS, 'apinex:free/glm-5.3')!, now + 1)).toBe(true);
    // Other providers still rest one model at a time.
    noteFailure(modelById(MODELS, 'nvidia:nvidia/nemotron-3.5-bolt-e4b')!, new ProviderError('rate', { status: 429 }), now);
    expect(isCooling(modelById(MODELS, 'nvidia:nvidia/nemotron-3.5-lightning-30b-a3b')!, now + 1)).toBe(false);
  });

  it('are checked one at a time, at least 4.1 s apart, when paused', async () => {
    fakeDb({ settings: [] });
    const waits: number[] = [];
    const probe = vi.fn(async (_env: AiEnv, _spec: ModelSpec) => ({ ok: true, ms: 500, firstTokenMs: 400 }));
    const r = await runModelCheck({ ...DB_ENV, APINEX_API_KEY: 'ak' }, Date.now(), probe, { paused: APINEX.map((s) => s.id), wait: async (ms) => { waits.push(ms); } });
    expect(r).toMatchObject({ checked: 11 });
    expect(probe).toHaveBeenCalledTimes(11);
    expect(waits.length).toBe(10);
    for (const w of waits) {
      expect(w).toBeGreaterThan(CHECK_GAP_MS.apinex! - 1_000);
      expect(w).toBeLessThanOrEqual(CHECK_GAP_MS.apinex!);
    }
  });
});
