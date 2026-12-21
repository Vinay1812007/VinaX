/**
 * VinaX AI — the model registry and Auto's ladders, as data.
 *
 * Nothing outside this file may name a model id. The owner can switch a
 * model off or reorder the picker without a deploy through the `vinax-ai`
 * setting (`models: { "<registry id>": { enabled, order } }`), applied by
 * `applyOverrides`.
 *
 * Rebuilt 2026-12-03 against the providers' live lists that day (NVIDIA
 * `/v1/models`, OpenRouter `/api/v1/models`, `wrangler ai models list`):
 * every id here was listed by its provider. Models a provider no longer
 * lists are gone (NVIDIA DeepSeek V4.1 Flash and Gemma 4 31B; OpenRouter
 * LFM 2.5, Dots 3 and North Mini Code; Workers AI Nemotron 3 120B, Qwen 3
 * 30B and GLM 5.3 Flash). Models newly listed join as PAUSED candidates:
 * the daily `ai-model-check` job tests each one and a model that answers
 * within 12 s is offered in the menu (hand-picked only) until a check fails;
 * move an id into APPROVED_MODELS to make it permanent and eligible for a
 * ladder. Groq's and Gemini's lists need a key and were not re-read; the
 * Gemini chat models below are the owner's own checked list of 2026-12-16.
 * APInex's free/* models were checked against its /v1/models list and called
 * from the VM on 2026-12-08: the 11 that answer without a subscription.
 *
 * `flags.tools`: the model takes OpenAI-style function calling (or
 * Anthropic tools) and the connectors' tool loop (connectors/) can drive it;
 * Workers AI and Gemini are not wired into that loop, so theirs stays off.
 *
 * This module only uses type imports, so the probe script can import it with
 * plain Node (type stripping) and no build step.
 */
import type { ModelFlags, ModelGroup, ModelSpec, ProviderId } from './types';

// Artifacts are on for every model with room for them (instructions/artifacts.ts `artifactsOffered`); a specialist turns them off.
const FLAGS: ModelFlags = { vision: false, pdf: false, grounding: false, reasoning: false, artifacts: true, systemRole: true, tools: false, thinkFormat: 'none' };

function m(
  provider: ProviderId,
  upstream: string,
  name: string,
  group: ModelGroup | null,
  rest: Partial<Omit<ModelSpec, 'id' | 'provider' | 'upstream' | 'name' | 'group' | 'flags'>> & { flags?: Partial<ModelFlags> } = {},
): ModelSpec {
  const { flags, ...other } = rest;
  return {
    id: `${provider}:${upstream}`,
    provider,
    upstream,
    name,
    group,
    tier: 'full',
    description: '',
    maxContextChars: 60_000,
    maxOutput: 8_192,
    ...other,
    flags: { ...FLAGS, ...flags },
  };
}

// Groq's free tier counts tokens per minute, so its threads are kept short;
// a long thread goes to the long ladder (Gemini) instead.
const GROQ_CTX = 30_000;
const GEMINI_CTX = 600_000;
const NVIDIA_CTX = 100_000;
const OPENROUTER_CTX = 100_000;
const CF_CTX = 60_000;
/**
 * APInex lists 1M tokens for most free/* models, but its free tier is one
 * account-wide allowance (15 requests a minute, a daily token quota shared
 * by every user of VinaX AI), so threads are kept to NVIDIA's size.
 */
const APINEX_CTX = 100_000;
/**
 * APInex sends nothing (keep-alive comments only) until the whole first chunk
 * is ready: 4.6-16.1 s to the first word under an 8K-token prompt on
 * 2026-12-08, so a picked APInex model is given 30 s to start.
 */
const APINEX_FIRST_EVENT_MS = 30_000;
/**
 * Answer room for the big NVIDIA and OpenRouter models (they take 64K or more):
 * a whole page or app fits, and a longer one is carried on by the page's
 * automatic Continue. Groq stays at 8,192 (its free tier counts tokens per
 * minute); much more per reply risks the free plan's CPU limit when the
 * Worker reads the finished reply to save it.
 */
const LONG_OUT = 16_384;

const geminiThink = { thinkingConfig: { includeThoughts: true } };
// Gemini 3 thinks at its highest level unless told otherwise (14 s for two
// sentences on 3.6 Flash, 2026-11-12): low by default, high for Extended
// thinking. A model that refuses a level is asked again without it (adapter).
const gemini3Think = { thinkingConfig: { includeThoughts: true, thinkingLevel: 'low' } };
const geminiThinkHigh = { thinkingConfig: { includeThoughts: true, thinkingLevel: 'high' } };
const gemini = (upstream: string, name: string, group: ModelGroup | null, tier: 'fast' | 'full' = 'full', description = '', extra: Partial<Omit<ModelSpec, 'flags'>> & { grounding?: boolean; flags?: Partial<ModelFlags> } = {}): ModelSpec => {
  const { grounding, flags, ...rest } = extra;
  return m('gemini', upstream, name, group, {
    tier,
    description,
    maxContextChars: GEMINI_CTX,
    maxOutput: tier === 'fast' ? 16_384 : 32_768,
    params: /^gemini-3/.test(upstream) ? gemini3Think : geminiThink,
    highParams: geminiThinkHigh,
    ...rest,
    // Function calling (connectors/toolLoop.ts) on the Gemini chat models; not Gemma or the robotics model.
    flags: { vision: true, pdf: true, reasoning: true, artifacts: true, thinkFormat: 'parts', grounding: grounding === true, tools: /^gemini-/.test(upstream) && !/robotics/.test(upstream), ...flags },
  });
};

/**
 * Approved but paused: offered nowhere and in no ladder until the daily
 * check (modelCheck.ts) sees it answer. On 2026-12-04 every model was probed
 * twice from the console: GLM 5.3 Flash (NVIDIA) timed out and both Gemma 4
 * 26Bs answered 503 / 429 both times, so they are paused again; models that
 * failed both times and were already paused were removed for good (Kimi
 * K3.1 Pro, Gemini 3.8 Flash, MiniMax M3.1 Flash, Particle 1, the Gemma 4
 * 31Bs, Gemma 3 12B, and on Workers AI DeepSeek V4.1 Flash, Inkling 2 Small,
 * Clairic, Clairic Flash and Clef Omni; Kimi K3.1 Pro and MiniMax M3.1 Flash
 * came back on NVIDIA on 2026-12-16, approved by the owner). Also here: models NVIDIA started
 * listing, untested until the daily check runs. Move an id into
 * APPROVED_MODELS once it answers reliably.
 */
export const PAUSED_MODELS: ReadonlySet<string> = new Set([
  // Approved until the 2026-12-04 live check, when each failed twice (503; 429)
  'openrouter:google/gemma-4-26b-a4b-it:free',
  // Newly listed by NVIDIA, added 2026-12-04, waiting for the daily check
  'nvidia:google/gemma-3-4b-it',
  'nvidia:nvidia/cosmos-reason2-8b',
]);

/**
 * The owner's approved free models, as registry ids: nothing else may be
 * offered in the picker, put in a ladder or called for a chat (config.ts
 * filters every registry through `isApproved`). Never Kimi K2.6, GLM 5.3 or
 * DeepSeek V4 Pro on Workers AI (paid billing). Voice models (voice.ts) and
 * UTILITY_MODELS are not chat models and are not on this list.
 */
export const APPROVED_MODELS: ReadonlySet<string> = new Set([
  // NVIDIA (free, about 40 requests a minute per model)
  'nvidia:nvidia/nemotron-3.5-lightning-30b-a3b',
  'nvidia:nvidia/nemotron-3.5-super-vl-120b-a12b',
  'nvidia:nvidia/nemotron-3.5-bolt-e4b',
  // The owner's list of NVIDIA models that answer, 2026-12-16 (all on NVIDIA's /v1/models that
  // day). Mistral Large 4 left NVIDIA's list and answers "gone", so it was removed.
  'nvidia:z-ai/glm-5.3-flash',
  'nvidia:moonshotai/kimi-k3.1-pro',
  'nvidia:minimaxai/minimax-m3.1-flash',
  'nvidia:thinkingmachines/inkling-2-small',
  'nvidia:thinkingmachines/inkling-2-mini',
  'nvidia:poolside/laguna-xs-2.1',
  'nvidia:nvidia/riva-translate-4b-instruct-v2',
  // Paused until they answered twice in the 2026-12-04 live check
  'nvidia:stepfun-ai/step-5-preview',
  'nvidia:nvidia/nemotron-3-ultra-550b-a55b',
  'nvidia:nvidia/nemotron-3-nano-omni-30b-a3b-reasoning',
  'gemini:gemini-3.6-flash',
  'openrouter:recursive/flint-v1.1:free',
  'openrouter:baidu/ernie-5.5-flash-preview:free',
  'openrouter:liquid/lfm-3-1.7b:free',
  'cloudflare:@cf/mistralai/mistral-small-3.1-24b-instruct',
  'cloudflare:@cf/meta/llama-3.3-70b-instruct-fp8-fast',
  // Cloudflare Workers AI (10,000 neurons a day for the account): picked by hand only, never in a ladder
  'cloudflare:@cf/openai/gpt-oss-120b',
  'cloudflare:@cf/qwen/qwen3.8-27b',
  'cloudflare:@cf/google/gemma-4-26b-a4b-it',
  'cloudflare:@cf/meta/llama-4-scout-17b-16e-instruct',
  'cloudflare:@cf/openai/gpt-oss-20b',
  'cloudflare:@cf/zai-org/glm-4.7-flash',
  // Groq (30 a minute, 1,000 a day, 200K tokens a day per model)
  'groq:openai/gpt-oss-120b',
  // Google Gemini (free tier)
  'gemini:gemini-3.1-flash-lite',
  // The owner's list of Gemini chat models that answer, 2026-12-16 (time to answer in brackets).
  // Picked by hand only, never in a ladder: the free tier allows few requests a day per model.
  'gemini:gemini-3-flash-preview', // 1.8 s
  'gemini:gemini-3.5-flash-lite', // 2.8 s
  'gemini:gemini-4-hydrogen', // 2.5 s, sometimes overloaded
  'gemini:gemma-4-26b-a4b-it', // 2.4 s
  'gemini:gemini-robotics-er-2-preview', // 2.5 s
  'gemini:gemini-flash-lite-latest', // 5.6 s
  'gemini:gemini-3.1-flash-lite-preview', // 7.3 s
  'gemini:gemini-3.8-flash', // 20 s
  'gemini:gemini-3.5-flash', // 21 s, timed out once
  'gemini:gemini-3.7-flash', // 23 s, timed out once
  // OpenRouter (:free models rotate; one OpenRouter stops listing leaves the picker, see config.ts)
  'openrouter:nvidia/nemotron-3.5-super-vl:free',
  'openrouter:nvidia/nemotron-3.5-lightning:free',
  'openrouter:nvidia/nemotron-3-ultra-550b-a55b:free',
  'openrouter:nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free',
  // Anthropic Claude (paid, the owner's key): picked by hand only, never in a ladder, and only
  // for the accounts in claudeAccess.ts; everyone else sees them locked in the picker. Every
  // current Claude model except Fable (the owner's choice, 2026-12-05; Mythos is for verified
  // organisations only). Claude 3.5 Haiku and Claude 3 Haiku are retired.
  'anthropic:claude-opus-5-5',
  'anthropic:claude-sonnet-5-5',
  'anthropic:claude-haiku-5-5',
  'anthropic:claude-opus-5',
  'anthropic:claude-sonnet-5',
  'anthropic:claude-opus-4-8',
  'anthropic:claude-opus-4-7',
  'anthropic:claude-opus-4-6',
  'anthropic:claude-sonnet-4-6',
  'anthropic:claude-haiku-4-5',
  // APInex free/* models (one account-wide allowance, 15 a minute): picked by hand only, never
  // in a ladder. Each answered from the VM on 2026-12-08 (first word 4.6-16.1 s under an 8K-token
  // prompt) and made a tool call. APInex's other free/* ids answered 402 "subscription only".
  'apinex:free/gpt-6-luna',
  'apinex:free/gemini-4-hydrogen',
  'apinex:free/deepseek-v4.1-flash',
  'apinex:free/deepseek-v4-flash-0731',
  'apinex:free/deepseek-v4-pro-0813',
  'apinex:free/glm-5.3',
  'apinex:free/glm-5.3-flash',
  'apinex:free/glm-5.3-flashx',
  'apinex:free/qwen-3.8-max',
  'apinex:free/minimax-m3.1-flash',
  'apinex:free/muse-spark-1.3',
]);

export const isApproved = (id: string): boolean => APPROVED_MODELS.has(id);

/**
 * Claude (Anthropic Messages API, adapters/anthropic.ts). Adaptive thinking,
 * shown as a summary; how hard it thinks is `output_config.effort`, which
 * thinking.ts sets per level (Standard = medium). Each thread is capped at
 * 340,000 characters (about 85K tokens, with the system prompt under 100K):
 * Haiku 5.5 costs five times as much per token past 100K tokens, and the
 * owner pays per token. 65,536 tokens of answer and thinking per reply
 * (adaptive thinking counts against it); a longer page carries on with the
 * page's Continue.
 */
const CLAUDE_CTX = 340_000;
const claudeThink = { thinking: { type: 'adaptive', display: 'summarized' }, output_config: { effort: 'medium' } };
/**
 * Opus 5.5, Opus 5 and Sonnet 5.5: a request their safety classifier declines is answered on
 * the same stream by the model Anthropic picks for that case (server-side fallback beta;
 * adapters/anthropic.ts adds the header). Haiku has no server-side fallback.
 */
const claudeFallback = { ...claudeThink, fallbacks: 'default' };
/** Opus 4.6 and Sonnet 4.6: adaptive thinking must be asked for, and a summary is already their default. */
const claude46 = { thinking: { type: 'adaptive' }, output_config: { effort: 'medium' } };
const claude = (upstream: string, name: string, description: string, extra: Partial<Omit<ModelSpec, 'flags'>> = {}): ModelSpec =>
  m('anthropic', upstream, name, 'claude', {
    description,
    maxContextChars: CLAUDE_CTX,
    maxOutput: 65_536,
    params: claudeThink,
    offParams: { output_config: { effort: 'low' } },
    ...extra,
    flags: { vision: true, reasoning: true, artifacts: true, tools: true, thinkFormat: 'field' },
  });

// Gemma on the Gemini API takes no system instruction and no thinking
// config, and its free tier counts few tokens a minute: a short history.
const gemmaOnGemini = (upstream: string, name: string, description: string): ModelSpec => m('gemini', upstream, name, 'more', {
  description, maxContextChars: GROQ_CTX, maxOutput: 8_192, flags: { systemRole: false },
});

const nvidia = (upstream: string, name: string, group: ModelGroup, description: string, extra: Partial<Omit<ModelSpec, 'flags'>> & { flags?: Partial<ModelFlags> } = {}): ModelSpec => {
  const { flags, ...rest } = extra;
  return m('nvidia', upstream, name, group, { description, maxContextChars: NVIDIA_CTX, maxOutput: LONG_OUT, ...rest, flags: { reasoning: true, artifacts: true, tools: true, thinkFormat: 'field', ...flags } });
};
const openrouter = (upstream: string, name: string, group: ModelGroup, description: string, extra: Partial<Omit<ModelSpec, 'flags'>> & { flags?: Partial<ModelFlags> } = {}): ModelSpec => {
  const { flags, ...rest } = extra;
  return m('openrouter', upstream, name, group, { description, maxContextChars: OPENROUTER_CTX, maxOutput: LONG_OUT, ...rest, flags: { reasoning: true, artifacts: true, tools: true, thinkFormat: 'field', ...flags } });
};
const cf = (upstream: string, name: string, group: ModelGroup, description: string, extra: Partial<Omit<ModelSpec, 'flags'>> & { flags?: Partial<ModelFlags> } = {}): ModelSpec => {
  const { flags, ...rest } = extra;
  return m('cloudflare', upstream, name, group, { description, maxContextChars: CF_CTX, maxOutput: 8_192, ...rest, flags: { reasoning: true, artifacts: true, thinkFormat: 'field', ...flags } });
};

/**
 * APInex (https://apinex.bond): one OpenAI-compatible API in front of many
 * vendors' models; its `free/*` ids cost nothing within the account's daily
 * allowance. The model pages say nothing about thinking, so none is assumed:
 * a `reasoning_content` field or <think> tags are still shown as thinking.
 */
const apinex = (upstream: string, name: string, description: string, extra: Partial<Omit<ModelSpec, 'flags'>> & { flags?: Partial<ModelFlags> } = {}): ModelSpec => {
  const { flags, ...rest } = extra;
  return m('apinex', upstream, name, 'apinex', { description, maxContextChars: APINEX_CTX, maxOutput: LONG_OUT, firstEventMs: APINEX_FIRST_EVENT_MS, ...rest, flags: { artifacts: true, tools: true, ...flags } });
};

/** Exactly the approved and paused models (a test checks both ways), in picker order within each group. */
export const MODELS: readonly ModelSpec[] = [
  // ---- Fast
  nvidia('nvidia/nemotron-3.5-bolt-e4b', 'Nemotron 3.5 Bolt', 'fast', 'Quickest replies for everyday questions', { tier: 'fast', maxOutput: 4_096, flags: { thinkFormat: 'tags' } }),
  // Titles and memory notes ask with reasoning off: the least thinking this model allows.
  gemini('gemini-3.1-flash-lite', 'Gemini 3.1 Flash Lite', 'fast', 'fast', 'Light and quick, sees images', { offParams: { thinkingConfig: { thinkingLevel: 'minimal' } } }),
  gemini('gemini-3-flash-preview', 'Gemini 3 Flash', 'fast', 'fast', 'The quickest Gemini, sees images'),
  gemini('gemini-3.5-flash-lite', 'Gemini 3.5 Flash Lite', 'fast', 'fast', 'Light and quick, sees images', { offParams: { thinkingConfig: { thinkingLevel: 'minimal' } } }),
  // "-latest" follows Google's newest Flash Lite; it is a Gemini 3 model, so it gets the low thinking level too.
  gemini('gemini-flash-lite-latest', 'Gemini Flash Lite (latest)', 'fast', 'fast', 'Google’s newest Flash Lite', { params: gemini3Think, offParams: { thinkingConfig: { thinkingLevel: 'minimal' } } }),
  gemini('gemini-3.1-flash-lite-preview', 'Gemini 3.1 Flash Lite Preview', 'fast', 'fast', 'The preview build of 3.1 Flash Lite', { offParams: { thinkingConfig: { thinkingLevel: 'minimal' } } }),
  openrouter('liquid/lfm-3-1.7b:free', 'LFM 3 1.7B', 'fast', 'Tiny and quick, from Liquid AI', { tier: 'fast', maxContextChars: 30_000, maxOutput: 4_096 }),
  // ---- Balanced
  m('groq', 'openai/gpt-oss-120b', 'GPT-OSS 120B', 'balanced', {
    description: 'Quick and capable, great with code and tools', maxContextChars: GROQ_CTX,
    params: { include_reasoning: true, reasoning_effort: 'medium' }, highParams: { reasoning_effort: 'high' },
    flags: { reasoning: true, artifacts: true, tools: true, thinkFormat: 'field' },
  }),
  nvidia('z-ai/glm-5.3-flash', 'GLM 5.3 Flash', 'balanced', 'Quick model from Z.ai, good at looking things up'),
  // MiniMax's M models write their thinking inline in <think> tags.
  nvidia('minimaxai/minimax-m3.1-flash', 'MiniMax M3.1 Flash', 'balanced', 'MiniMax’s quick model, good with code and tools', { flags: { thinkFormat: 'tags' } }),
  nvidia('nvidia/nemotron-3.5-lightning-30b-a3b', 'Nemotron 3.5 Lightning', 'balanced', 'Thinks things through before answering', { flags: { thinkFormat: 'tags' } }),
  openrouter('nvidia/nemotron-3.5-lightning:free', 'Nemotron 3.5 Lightning (OpenRouter)', 'balanced', 'The same model through OpenRouter'),
  openrouter('baidu/ernie-5.5-flash-preview:free', 'ERNIE 5.5 Flash', 'balanced', 'Baidu’s quick model with a very long memory', { maxContextChars: 400_000 }),
  openrouter('recursive/flint-v1.1:free', 'Flint 1.1', 'balanced', 'A new general model from Recursive'),
  cf('@cf/openai/gpt-oss-120b', 'GPT-OSS 120B (Cloudflare)', 'balanced', 'GPT-OSS 120B with a longer memory'),
  // ---- Smart (Gemini 3.6 Flash allows about 20 messages a day: picked by hand only)
  nvidia('moonshotai/kimi-k3.1-pro', 'Kimi K3.1 Pro', 'smart', 'Moonshot’s biggest Kimi, strong at long work and code'),
  nvidia('stepfun-ai/step-5-preview', 'Step 5 Preview', 'smart', 'StepFun’s newest model, in preview'),
  nvidia('nvidia/nemotron-3-ultra-550b-a55b', 'Nemotron 3 Ultra 550B', 'smart', 'NVIDIA’s biggest, careful and thorough'),
  gemini('gemini-3.6-flash', 'Gemini 3.6 Flash', 'smart', 'full', 'Careful answers, images and long documents'),
  gemini('gemini-4-hydrogen', 'Gemini 4 Hydrogen', 'smart', 'full', 'Google’s Gemini 4, quick; busy at times'),
  gemini('gemini-3.8-flash', 'Gemini 3.8 Flash', 'smart', 'full', 'Thinks carefully first (about 20 s)'),
  gemini('gemini-3.7-flash', 'Gemini 3.7 Flash', 'smart', 'full', 'Thinks carefully first (about 20 s)'),
  gemini('gemini-3.5-flash', 'Gemini 3.5 Flash', 'smart', 'full', 'Thinks carefully first (about 20 s)'),
  openrouter('nvidia/nemotron-3-ultra-550b-a55b:free', 'Nemotron 3 Ultra 550B (OpenRouter)', 'smart', 'Big and careful, through OpenRouter'),
  cf('@cf/zai-org/glm-4.7-flash', 'GLM 4.7 Flash', 'smart', 'Reasons step by step (slower)'),
  // ---- Vision
  gemini('gemini-robotics-er-2-preview', 'Gemini Robotics-ER 2', 'vision', 'full', 'Google’s robotics model: finds and points at things in pictures'),
  nvidia('nvidia/nemotron-3.5-super-vl-120b-a12b', 'Nemotron 3.5 Super VL', 'vision', 'Reads images and screenshots', { flags: { vision: true, artifacts: true, thinkFormat: 'tags' } }),
  openrouter('nvidia/nemotron-3.5-super-vl:free', 'Nemotron 3.5 Super VL (OpenRouter)', 'vision', 'The same model through OpenRouter', { flags: { vision: true } }),
  openrouter('nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free', 'Nemotron 3 Nano Omni (OpenRouter)', 'vision', 'Small model that sees images and reasons', { flags: { vision: true } }),
  nvidia('nvidia/nemotron-3-nano-omni-30b-a3b-reasoning', 'Nemotron 3 Nano Omni', 'vision', 'The same small vision model, straight from NVIDIA', { flags: { vision: true } }),
  nvidia('nvidia/cosmos-reason2-8b', 'Cosmos Reason 2 8B', 'vision', 'NVIDIA’s small model that reasons about images', { maxOutput: 4_096, flags: { vision: true, tools: false } }),
  // ---- Code
  nvidia('poolside/laguna-xs-2.1', 'Laguna XS 2.1', 'code', 'Poolside’s small coding model', { maxOutput: 8_192, flags: { reasoning: false, thinkFormat: 'none' } }),
  cf('@cf/openai/gpt-oss-20b', 'GPT-OSS 20B (Cloudflare)', 'code', 'Light reasoning for everyday code'),
  // ---- More models (never in a ladder)
  nvidia('google/gemma-3-4b-it', 'Gemma 3 4B', 'more', 'Google’s small open model, quick', { maxOutput: 4_096, flags: { reasoning: false, tools: false, thinkFormat: 'none' } }),
  nvidia('thinkingmachines/inkling-2-small', 'Inkling 2 Small', 'more', 'Thinking Machines’ small model with a huge memory'),
  nvidia('thinkingmachines/inkling-2-mini', 'Inkling 2 Mini', 'more', 'The smallest Inkling, quick'),
  // A translation model: it translates what it is given, so no tools and no thinking.
  nvidia('nvidia/riva-translate-4b-instruct-v2', 'Riva Translate 4B', 'more', 'NVIDIA’s translator: send text and the language you want', { maxOutput: 4_096, flags: { reasoning: false, tools: false, artifacts: false, thinkFormat: 'none' } }),
  gemmaOnGemini('gemma-4-26b-a4b-it', 'Gemma 4 26B (Google AI)', 'Smaller Gemma 4 straight from Google'),
  openrouter('google/gemma-4-26b-a4b-it:free', 'Gemma 4 26B (OpenRouter)', 'more', 'Gemma 4 26B through OpenRouter', { maxOutput: 8_192, flags: { reasoning: false, thinkFormat: 'none' } }),
  // ---- Claude (Anthropic; picked by hand only, locked to the accounts in claudeAccess.ts). Every current model but Fable.
  // Thinking can't be switched off on Opus 5.5 and Sonnet 5.5: their lowest level is low effort (offParams).
  claude('claude-opus-5-5', 'Claude Opus 5.5', 'Anthropic’s most capable Opus: hard reasoning, maths, long documents and big code', { params: claudeFallback }),
  claude('claude-sonnet-5-5', 'Claude Sonnet 5.5', 'Fast and very capable: everyday code, writing and analysis', { params: claudeFallback }),
  claude('claude-haiku-5-5', 'Claude Haiku 5.5', 'Anthropic’s quick Claude: sees images, thinks when it helps, uses tools well'),
  claude('claude-opus-5', 'Claude Opus 5', 'The previous Opus: careful and thorough', { params: claudeFallback }),
  claude('claude-sonnet-5', 'Claude Sonnet 5', 'The previous Sonnet: quick and capable'),
  claude('claude-opus-4-8', 'Claude Opus 4.8', 'An earlier Opus, strong at long coding work'),
  claude('claude-opus-4-7', 'Claude Opus 4.7', 'An earlier Opus'),
  claude('claude-opus-4-6', 'Claude Opus 4.6', 'An earlier Opus', { params: claude46 }),
  claude('claude-sonnet-4-6', 'Claude Sonnet 4.6', 'An earlier Sonnet', { params: claude46 }),
  // The previous Haiku: 200K context, 64K output, thinking by token budget (thinking.ts), no effort.
  claude('claude-haiku-4-5', 'Claude Haiku 4.5', 'The previous Haiku: quick, sees images', { params: {}, offParams: {}, maxOutput: 32_768 }),
  // ---- Cloudflare Workers AI (picked by hand only)
  cf('@cf/qwen/qwen3.8-27b', 'Qwen 3.8 27B', 'cloudflare', 'Alibaba’s Qwen, thinks first'),
  cf('@cf/meta/llama-4-scout-17b-16e-instruct', 'Llama 4 Scout', 'cloudflare', 'Meta’s Llama 4, quick and capable', { maxOutput: 4_096, flags: { reasoning: false, thinkFormat: 'none' } }),
  cf('@cf/google/gemma-4-26b-a4b-it', 'Gemma 4 26B', 'cloudflare', 'Google’s open model, thinks first (slower)', { maxOutput: 4_096 }),
  cf('@cf/mistralai/mistral-small-3.1-24b-instruct', 'Mistral Small 3.1', 'cloudflare', 'Mistral’s small model on the edge network', { flags: { reasoning: false, thinkFormat: 'none' } }),
  cf('@cf/meta/llama-3.3-70b-instruct-fp8-fast', 'Llama 3.3 70B Fast', 'cloudflare', 'Meta’s Llama 3.3, quick on the edge network', { maxContextChars: 20_000, maxOutput: 4_096, flags: { reasoning: false, thinkFormat: 'none' } }),
  // ---- APInex (free/* models; picked by hand only, never in a ladder)
  apinex('free/gpt-6-luna', 'GPT-6 Luna', 'OpenAI’s GPT-6 Luna, free through APInex', { flags: { vision: true } }),
  apinex('free/gemini-4-hydrogen', 'Gemini 4 Hydrogen (APInex)', 'Google’s Gemini 4 Hydrogen', { flags: { vision: true } }),
  apinex('free/deepseek-v4.1-flash', 'DeepSeek V4.1 Flash', 'DeepSeek’s quick model, sees images', { flags: { vision: true } }),
  apinex('free/deepseek-v4-flash-0731', 'DeepSeek V4 Flash', 'DeepSeek V4 Flash (0731), text only'),
  apinex('free/deepseek-v4-pro-0813', 'DeepSeek V4 Pro', 'DeepSeek’s bigger V4 (0813), text only'),
  apinex('free/glm-5.3', 'GLM 5.3', 'Z.ai’s GLM 5.3, text only'),
  apinex('free/glm-5.3-flash', 'GLM 5.3 Flash (APInex)', 'Z.ai’s quick GLM, sees images', { flags: { vision: true } }),
  apinex('free/glm-5.3-flashx', 'GLM 5.3 FlashX', 'Z.ai’s quickest GLM', { flags: { vision: true } }),
  apinex('free/qwen-3.8-max', 'Qwen 3.8 Max', 'Alibaba’s biggest Qwen (text only)'),
  apinex('free/minimax-m3.1-flash', 'MiniMax M3.1 Flash (APInex)', 'MiniMax’s quick M3.1', { flags: { vision: true } }),
  apinex('free/muse-spark-1.3', 'Muse Spark 1.3', 'Muse Spark 1.3, sees images', { flags: { vision: true } }),
];

/**
 * Models from the providers' lists that cannot hold a conversation: safety
 * and prompt guards, embeddings, document parsers, personal-data finders,
 * Gemini's attributed question answering, its live speech-to-text and speech
 * translation (audio in only), its text-only Live model, its scorers
 * ("decision") and its Antigravity agents (Interactions API: they take
 * `agent` and `environment: { type: 'remote' }` instead of `model`). Never in the picker or a ladder; the console lists
 * them so the owner can see they are known. Voice models live in ./voice.ts.
 */
export type UtilityKind = 'guard' | 'embedding' | 'parse' | 'aqa' | 'pii' | 'transcribe' | 'translate' | 'live' | 'agent' | 'decision';

export interface UtilityModel {
  id: string;
  provider: ProviderId;
  upstream: string;
  name: string;
  kind: UtilityKind;
}

const u = (provider: ProviderId, upstream: string, name: string, kind: UtilityKind): UtilityModel => ({ id: `${provider}:${upstream}`, provider, upstream, name, kind });

export const UTILITY_MODELS: readonly UtilityModel[] = [
  u('nvidia', 'nvidia/llama-3.1-nemotron-safety-guard-8b-v3', 'Nemotron Safety Guard 8B v3', 'guard'),
  u('nvidia', 'nvidia/nemotron-3.5-content-safety', 'Nemotron 3.5 Content Safety', 'guard'),
  u('groq', 'meta-llama/llama-prompt-guard-2-22m', 'Llama Prompt Guard 2 22M', 'guard'),
  u('groq', 'meta-llama/llama-prompt-guard-2-86m', 'Llama Prompt Guard 2 86M', 'guard'),
  u('groq', 'openai/gpt-oss-safeguard-20b', 'GPT-OSS Safeguard 20B', 'guard'),
  u('cloudflare', '@cf/meta/llama-guard-3-8b', 'Llama Guard 3 8B', 'guard'),
  u('gemini', 'gemini-embedding-001', 'Gemini Embedding 001', 'embedding'),
  u('gemini', 'gemini-embedding-2', 'Gemini Embedding 2', 'embedding'),
  u('gemini', 'gemini-embedding-2-preview', 'Gemini Embedding 2 Preview', 'embedding'),
  u('nvidia', 'nvidia/nemotron-3.5-embed-1b', 'Nemotron 3.5 Embed 1B', 'embedding'),
  u('nvidia', 'nvidia/nemotron-3.5-embed-8b', 'Nemotron 3.5 Embed 8B', 'embedding'),
  u('nvidia', 'nvidia/nv-embedqa-mistral-7b-v2', 'NV EmbedQA Mistral 7B v2', 'embedding'),
  u('nvidia', 'nvidia/nemotron-parse-2.0', 'Nemotron Parse 2.0', 'parse'),
  u('nvidia', 'fastino/gliner2-pii', 'GLiNER2 PII', 'pii'),
  u('gemini', 'aqa', 'Gemini AQA', 'aqa'),
  u('gemini', 'gemini-decision-1', 'Gemini Decision 1', 'decision'),
  u('gemini', 'gemini-decision-2', 'Gemini Decision 2', 'decision'),
  u('gemini', 'gemini-3.5-transcribe-live', 'Gemini 3.5 Transcribe Live', 'transcribe'),
  u('gemini', 'gemini-transcribe-live-1', 'Gemini Transcribe Live 1', 'transcribe'),
  u('gemini', 'gemini-3.5-live-translate-preview', 'Gemini 3.5 Live Translate', 'translate'),
  u('gemini', 'gemini-4-live-translate', 'Gemini 4 Live Translate', 'translate'),
  u('gemini', 'gemini-robotics-er-2-streaming-preview', 'Gemini Robotics-ER 2 Streaming', 'live'),
  u('gemini', 'antigravity-preview-latest', 'Antigravity (latest)', 'agent'),
  u('gemini', 'antigravity-preview-05-2026', 'Antigravity (May 2026)', 'agent'),
  u('gemini', 'antigravity-preview-09-2026', 'Antigravity (Sep 2026)', 'agent'),
];

export type LadderName = 'vision' | 'long' | 'deep' | 'code' | 'visual' | 'fast' | 'default' | 'title' | 'grounded' | 'backstage' | 'tools';

/**
 * Auto's ladders, best first (README.md (VinaX AI) "Auto"). Only approved
 * models; never Workers AI (its daily pool is shared by the whole account)
 * and never the two Gemini Flash models (about 20 messages a day each).
 */
export const LADDERS: Readonly<Record<LadderName, readonly string[]>> = {
  vision: ['nvidia:nvidia/nemotron-3.5-super-vl-120b-a12b', 'openrouter:nvidia/nemotron-3.5-super-vl:free', 'gemini:gemini-3.1-flash-lite'],
  long: ['gemini:gemini-3.1-flash-lite', 'openrouter:nvidia/nemotron-3-ultra-550b-a55b:free', 'nvidia:moonshotai/kimi-k3.1-pro'],
  deep: ['groq:openai/gpt-oss-120b', 'openrouter:nvidia/nemotron-3-ultra-550b-a55b:free', 'gemini:gemini-3.1-flash-lite', 'nvidia:nvidia/nemotron-3.5-lightning-30b-a3b', 'nvidia:moonshotai/kimi-k3.1-pro'],
  code: ['groq:openai/gpt-oss-120b', 'openrouter:nvidia/nemotron-3-ultra-550b-a55b:free', 'nvidia:nvidia/nemotron-3.5-lightning-30b-a3b', 'nvidia:nvidia/nemotron-3.5-bolt-e4b'],
  /**
   * Visuals to build (a 3-D scene, an animation, a diagram, a page, a game; router.ts VISUAL_CUES):
   * a whole file of code, so the strongest code writers with room for a long answer, and never
   * the small fast models (Bolt's 4,096-token answer cuts a page off half-way).
   */
  visual: ['groq:openai/gpt-oss-120b', 'openrouter:nvidia/nemotron-3-ultra-550b-a55b:free', 'nvidia:nvidia/nemotron-3.5-lightning-30b-a3b', 'nvidia:moonshotai/kimi-k3.1-pro'],
  fast: ['nvidia:nvidia/nemotron-3.5-bolt-e4b', 'groq:openai/gpt-oss-120b', 'gemini:gemini-3.1-flash-lite'],
  /**
   * First word in about a second (live, 2026-11-12, "explain in two sentences",
   * the server's own 0.5-1 s included): GPT-OSS 120B on Groq ~0.9 s when its
   * per-minute allowance lasts (busy often: a 429 costs ~0.4 s and rests it),
   * then Nemotron 3.5 Bolt 0.9 s (no thinking, NVIDIA's generous limits),
   * Gemini 3.1 Flash Lite ~2 s, Nemotron 3 Ultra 2.7 s. Nemotron 3.5
   * Lightning thinks 8-10 s first, so it is near the end; Kimi K3.1 Pro (added
   * 2026-12-16 in Mistral Large 4's place, its speed not measured) is last. A hard question still goes to the models that can think
   * longer first (thinking.ts preferLevel).
   */
  default: ['groq:openai/gpt-oss-120b', 'nvidia:nvidia/nemotron-3.5-bolt-e4b', 'gemini:gemini-3.1-flash-lite', 'openrouter:nvidia/nemotron-3-ultra-550b-a55b:free', 'nvidia:nvidia/nemotron-3.5-lightning-30b-a3b', 'nvidia:moonshotai/kimi-k3.1-pro'],
  title: ['gemini:gemini-3.1-flash-lite', 'nvidia:nvidia/nemotron-3.5-bolt-e4b'],
  /**
   * Short backstage JSON tasks (VinaX AI's memory learning, after the title
   * ladder): the quickest models first, because each answer has a deadline.
   */
  backstage: ['nvidia:nvidia/nemotron-3.5-bolt-e4b', 'gemini:gemini-3.1-flash-lite'],
  /**
   * Replies that use connectors (tool calls): models that take function
   * calling, the ones best at it first. GPT-OSS 120B on Groq, then NVIDIA's
   * Lightning and Bolt, then Nemotron 3 Ultra through OpenRouter.
   */
  tools: ['groq:openai/gpt-oss-120b', 'nvidia:nvidia/nemotron-3.5-lightning-30b-a3b', 'nvidia:nvidia/nemotron-3.5-bolt-e4b', 'openrouter:nvidia/nemotron-3-ultra-550b-a55b:free', 'nvidia:moonshotai/kimi-k3.1-pro'],
  /** Put first in Auto's ladder when a reply searches the web: free Google Search grounding (none work now; see search.ts). */
  grounded: [],
};

/** The picker's groups, in order. */
export const PICKER_GROUPS: readonly ModelGroup[] = ['fast', 'balanced', 'smart', 'vision', 'code', 'claude', 'more', 'cloudflare', 'apinex'];

export interface ModelOverride {
  enabled?: boolean;
  order?: number;
}

/**
 * The registry after the owner's overrides: switched-off models are dropped
 * (from the picker and from every ladder), and `order` reorders a model
 * within its picker group. Unknown ids and bad values are ignored.
 */
export function applyOverrides(models: readonly ModelSpec[], overrides: unknown): ModelSpec[] {
  const o = overrides && typeof overrides === 'object' && !Array.isArray(overrides) ? (overrides as Record<string, unknown>) : {};
  const get = (id: string): ModelOverride => {
    const v = o[id];
    return v && typeof v === 'object' && !Array.isArray(v) ? (v as ModelOverride) : {};
  };
  const kept = models.filter((spec) => get(spec.id).enabled !== false);
  const orderOf = (spec: ModelSpec, i: number): number => {
    const n = get(spec.id).order;
    return typeof n === 'number' && Number.isFinite(n) ? n : i;
  };
  // Sort inside each group, then put each group's models back into the
  // places that group held, so groups keep their positions.
  const byGroup = new Map<string, ModelSpec[]>();
  for (const spec of kept) byGroup.set(String(spec.group), [...(byGroup.get(String(spec.group)) ?? []), spec]);
  for (const [g, list] of byGroup) {
    byGroup.set(g, list.map((spec, i) => ({ spec, key: orderOf(spec, i), i })).sort((a, b) => a.key - b.key || a.i - b.i).map((x) => x.spec));
  }
  const next = new Map<string, number>();
  return kept.map((spec) => {
    const g = String(spec.group);
    const i = next.get(g) ?? 0;
    next.set(g, i + 1);
    return byGroup.get(g)![i];
  });
}

export function modelById(models: readonly ModelSpec[], id: unknown): ModelSpec | null {
  return typeof id === 'string' ? models.find((spec) => spec.id === id) ?? null : null;
}

/** The ladder's models that are in `models` (enabled), in ladder order. */
export function ladderModels(models: readonly ModelSpec[], name: LadderName): ModelSpec[] {
  return LADDERS[name].map((id) => modelById(models, id)).filter((spec): spec is ModelSpec => !!spec);
}

/**
 * Who made a model, for VinaX AI's answer to "which model are you?"
 * (instructions/core.ts): the company behind the weights, which is not
 * always the provider that serves them (GPT-OSS 120B is OpenAI's model on
 * Groq's servers). Null when nobody has confirmed it: APInex's free/* ids
 * are labels whose upstream model is not published, so VinaX AI names the
 * label and the service and says no more.
 */
const MAKERS: ReadonlyArray<[RegExp, string]> = [
  [/^claude-/, 'Anthropic'],
  [/gpt-oss|^openai\/|@cf\/openai\//, 'OpenAI'],
  [/^gemini|gemma|^google\/|@cf\/google\//, 'Google'],
  [/nemotron|cosmos|riva|^nvidia\//, 'NVIDIA'],
  [/^moonshotai\//, 'Moonshot AI'],
  [/glm|^z-ai\/|zai-org/, 'Zhipu AI'],
  [/minimax/, 'MiniMax'],
  [/ernie|^baidu\//, 'Baidu'],
  [/^liquid\//, 'Liquid AI'],
  [/^recursive\//, 'Recursive'],
  [/^stepfun-ai\//, 'StepFun'],
  [/^poolside\//, 'Poolside'],
  [/^thinkingmachines\//, 'Thinking Machines Lab'],
  [/llama|@cf\/meta\//, 'Meta'],
  [/mistral/, 'Mistral AI'],
  [/qwen/, 'Alibaba'],
];

export function makerOf(spec: Pick<ModelSpec, 'provider' | 'upstream'>): string | null {
  if (spec.provider === 'apinex') return null;
  const found = MAKERS.find(([re]) => re.test(spec.upstream));
  return found ? found[1] : null;
}
