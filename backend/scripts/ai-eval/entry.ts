/**
 * The engine pieces the VinaX AI eval (../ai-eval.mjs) drives, bundled by
 * esbuild at run time so the eval uses the same instructions, router,
 * adapters, thinking levels and tool loop as a real chat.
 */
export { buildSystemPrompt } from '../../worker/functions/_lib/ai/instructions';
export { documentBlock } from '../../worker/functions/_lib/ai/attachments';
export { artifactsOf } from '../../worker/functions/_lib/ai/artifacts';
export { memoryBlock } from '../../worker/functions/_lib/ai/memory';
export { modelLine } from '../../worker/functions/_lib/ai/instructions';
export { MODELS, LADDERS, makerOf, modelById } from '../../worker/functions/_lib/ai/models';
export { PROVIDER_NAMES, providerConfigured } from '../../worker/functions/_lib/ai/adapters';
export { runChat } from '../../worker/functions/_lib/ai/router';
export { assessTask, autoLevel, resolveLevel, specAtLevel } from '../../worker/functions/_lib/ai/thinking';
export { runToolLoop, supportsToolLoop } from '../../worker/functions/_lib/ai/connectors/toolLoop';
