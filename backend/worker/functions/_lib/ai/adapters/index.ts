/** VinaX AI — the adapter for each provider, and whether its key is set. */
import { anthropic } from './anthropic';
import { gemini } from './gemini';
import { apinex, groq, nvidia, openrouter } from './openaiCompat';
import { workersAi } from './workersAi';
import type { AiEnv, ProviderId, WireAdapter } from '../types';

export const ADAPTERS: Readonly<Record<ProviderId, WireAdapter>> = { groq, gemini, openrouter, nvidia, cloudflare: workersAi, anthropic, apinex };

export const PROVIDER_NAMES: Readonly<Record<ProviderId, string>> = {
  groq: 'Groq',
  gemini: 'Google Gemini',
  openrouter: 'OpenRouter',
  nvidia: 'NVIDIA',
  cloudflare: 'Cloudflare',
  anthropic: 'Anthropic',
  apinex: 'APInex',
};

export const PROVIDERS: readonly ProviderId[] = ['groq', 'gemini', 'openrouter', 'nvidia', 'cloudflare', 'anthropic', 'apinex'];

const set = (v: unknown): boolean => typeof v === 'string' && v.trim().length > 0;

export function providerConfigured(env: AiEnv, provider: ProviderId): boolean {
  switch (provider) {
    case 'groq': return set(env.GROQ_API_KEY);
    case 'gemini': return set(env.GEMINI_API_KEY);
    case 'openrouter': return set(env.OPENROUTER_API_KEY);
    case 'nvidia': return set(env.NVIDIA_API_KEY);
    case 'cloudflare': return !!env.AI && typeof env.AI.run === 'function';
    case 'anthropic': return set(env.ANTHROPIC_API_KEY);
    case 'apinex': return set(env.APINEX_API_KEY);
  }
}

export const anyProviderConfigured = (env: AiEnv): boolean => PROVIDERS.some((p) => providerConfigured(env, p));
