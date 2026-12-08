/**
 * VinaX AI — APInex (api.apinex.bond): its free/* models are an
 * OpenAI-compatible provider with one account-wide allowance, so they are
 * paused until checked, never in a ladder, rested together on a 429, and
 * checked a few seconds apart.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { apinex } from '../functions/_lib/ai/adapters/openaiCompat';
import { PROVIDER_NAMES, providerConfigured } from '../functions/_lib/ai/adapters';
import { supportsToolLoop } from '../functions/_lib/ai/connectors/toolLoop';
import { _resetCooldowns, isCooling, noteFailure } from '../functions/_lib/ai/cooldown';
import { ProviderError } from '../functions/_lib/ai/errors';
import { isLockedModel } from '../functions/_lib/ai/claudeAccess';
import { CHECK_GAP_MS, runModelCheck } from '../functions/_lib/ai/modelCheck';
import { LADDERS, MODELS, PAUSED_MODELS, PICKER_GROUPS, modelById } from '../functions/_lib/ai/models';
import { resetSettingsMemo } from '../functions/_lib/settings';
import { DB_ENV, fakeDb } from './helpers/fakeDb';
import type { AiEnv, ChatRequest, ModelSpec } from '../functions/_lib/ai/types';
import { fixture, sseResponse } from './helpers/aiStreams';

const APINEX = MODELS.filter((s) => s.provider === 'apinex');
const LUNA = 'apinex:free/gpt-6-luna';

beforeEach(() => { _resetCooldowns(); resetSettingsMemo(); });
afterEach(() => vi.unstubAllGlobals());

describe('APInex models', () => {
  it('are the free/* chat models, in their own picker group, paused and in no ladder', () => {
    expect(APINEX.length).toBe(23);
    for (const s of APINEX) {
      expect(s.upstream, s.id).toMatch(/^free\/[a-z0-9.-]+$/);
      expect(s.group).toBe('apinex');
      expect(PAUSED_MODELS.has(s.id), s.id).toBe(true);
      for (const ladder of Object.values(LADDERS)) expect(ladder).not.toContain(s.id);
      expect(isLockedModel(s)).toBe(false);
    }
    expect(PICKER_GROUPS).toContain('apinex');
    // The ids use dots, not the model pages' dashed slugs; Jev is a /v1/decisions model, not chat.
    expect(modelById(MODELS, 'apinex:free/claude-opus-4.6')).not.toBeNull();
    expect(APINEX.some((s) => s.upstream.startsWith('free/jev'))).toBe(false);
    expect(PROVIDER_NAMES.apinex).toBe('APInex');
  });

  it('need APINEX_API_KEY, and take connectors except Drex', () => {
    expect(providerConfigured({} as AiEnv, 'apinex')).toBe(false);
    expect(providerConfigured({ APINEX_API_KEY: 'ak' } as AiEnv, 'apinex')).toBe(true);
    expect(supportsToolLoop(modelById(MODELS, LUNA)!)).toBe(true);
    expect(supportsToolLoop(modelById(MODELS, 'apinex:free/drex-v2.0')!)).toBe(false);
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
    expect(isCooling(modelById(MODELS, 'apinex:free/kimi-k3')!, now + 1)).toBe(true);
    // Other providers still rest one model at a time.
    noteFailure(modelById(MODELS, 'nvidia:nvidia/nemotron-3.5-bolt-e4b')!, new ProviderError('rate', { status: 429 }), now);
    expect(isCooling(modelById(MODELS, 'nvidia:nvidia/nemotron-3.5-lightning-30b-a3b')!, now + 1)).toBe(false);
  });

  it('are checked one at a time, at least 4.1 s apart', async () => {
    fakeDb({ settings: [] });
    const waits: number[] = [];
    const probe = vi.fn(async (_env: AiEnv, _spec: ModelSpec) => ({ ok: true, ms: 500, firstTokenMs: 400 }));
    const r = await runModelCheck({ ...DB_ENV, APINEX_API_KEY: 'ak' }, Date.now(), probe, async (ms) => { waits.push(ms); });
    expect(r).toMatchObject({ checked: 23 });
    expect(probe).toHaveBeenCalledTimes(23);
    expect(waits.length).toBe(22);
    for (const w of waits) {
      expect(w).toBeGreaterThan(CHECK_GAP_MS.apinex! - 1_000);
      expect(w).toBeLessThanOrEqual(CHECK_GAP_MS.apinex!);
    }
  });
});
