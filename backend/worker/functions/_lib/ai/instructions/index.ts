/**
 * VinaX AI's instructions, assembled per model attempt (README.md (VinaX AI)
 * "Instructions"). In order:
 *
 *   1. the core (core.ts), with the date, the person's name and the true
 *      model line filled in;
 *   2. notes for the model's family, only where an eval proved the need;
 *   3. the owner's instructions (console → VinaX AI);
 *   4. tools, when connectors are on for the reply;
 *   5. the skill the reply uses;
 *   6. artifacts: the format, the artifacts already in the chat, and the 3D
 *      kit for a 3D request, for every model with room for them;
 *   7. memory (memory.ts), never in an incognito chat, and snippets of
 *      earlier chats when the message refers to one and the person turned
 *      "Reference past chats" on (recall.ts);
 *   8. the chat's project: instructions and knowledge, cut to fit;
 *   9. the person's preferences and style;
 *  10. search results with the citation rules (and the report rules for
 *      Research), only when search ran;
 *  11. careful mode at Extended or Maximum thinking.
 *
 * Nothing else: no listening history. A snapshot test keeps it from
 * drifting by accident; the eval set (backend/scripts/ai-eval) keeps it
 * honest against live models.
 */
import type { ModelSpec } from '../types';
import { ARTIFACTS_BLOCK, artifactListBlock, artifactsOffered, SCENE_3D_BLOCK, wants3d, type ArtifactRef } from './artifacts';
import {
  CITATION_RULES, earlierChatsBlock, KNOWLEDGE_SHARE, MIN_DOC_CHARS, modelNotes, ownerBlock, personalBlock, projectBlock, RESEARCH_RULES, searchResultsBlock, skillBlock, THINKING_BLOCKS, toolsBlock,
  type Personal, type ProjectPrompt, type PromptConnector, type PromptSkill, type RecallSnippet, type SearchBlock,
} from './blocks';
import { CORE, fill, type PromptVars } from './core';

export * from './artifacts';
export * from './blocks';
export * from './core';
export * from './voice';

export interface BuildOptions {
  spec: ModelSpec;
  vars: PromptVars;
  /** The page allows artifacts for this reply (the request's `artifacts`, default true). */
  artifacts: boolean;
  /** The artifacts already in the chat, newest version of each (so a revision keeps its id). */
  artifactsInChat?: readonly ArtifactRef[];
  /** The latest message's text (picks the 3D kit). */
  latestText?: string;
  search?: SearchBlock | null;
  personal?: Personal | null;
  owner?: string | null;
  project?: ProjectPrompt | null;
  memory?: string | null;
  /** Snippets of earlier chats (recall.ts), only when the message refers to one. */
  earlierChats?: readonly RecallSnippet[] | null;
  thinking?: 'fast' | 'standard' | 'extended' | 'max';
  research?: boolean;
  connectors?: readonly PromptConnector[] | null;
  skill?: PromptSkill | null;
}

/** The artifacts part for this reply: the format, the chat's artifacts, and the 3D kit when asked for. */
export function artifactsPart(o: Pick<BuildOptions, 'artifactsInChat' | 'latestText'>): string {
  const existing = o.artifactsInChat ?? [];
  const parts = [ARTIFACTS_BLOCK];
  const list = artifactListBlock(existing);
  if (list) parts.push(list);
  if (wants3d(o.latestText ?? '', existing)) parts.push(SCENE_3D_BLOCK);
  return parts.join('\n\n');
}

export function buildSystemPrompt(o: BuildOptions): string {
  const vars = o.personal?.name ? { ...o.vars, firstName: o.personal.name } : o.vars;
  const head = [fill(CORE, vars)];
  const push = (block: string | null | undefined) => { if (block) head.push(block); };
  push(modelNotes(o.spec));
  push(ownerBlock(o.owner));
  push(toolsBlock(o.connectors ?? []));
  push(skillBlock(o.skill));

  // On a small window a project's files must keep some room, so artifacts give way to them.
  const share = Math.floor(o.spec.maxContextChars * KNOWLEDGE_SHARE);
  const art = o.artifacts && artifactsOffered(o.spec) ? artifactsPart(o) : '';
  const projectNeeds = o.project?.documents.length ? MIN_DOC_CHARS + 400 : 0;
  const earlier = earlierChatsBlock(o.earlierChats);
  const withArt = head.join('\n\n').length + art.length + (o.memory?.length ?? 0) + (earlier?.length ?? 0) + 2_000;
  if (art && (!projectNeeds || share - withArt >= projectNeeds)) head.push(art);
  push(o.memory);
  push(earlier);

  const tail: string[] = [];
  const personal = personalBlock(o.personal);
  if (personal) tail.push(personal);
  if (o.search && o.search.sources.length) {
    tail.push(searchResultsBlock(o.search), CITATION_RULES);
    if (o.research) tail.push(RESEARCH_RULES);
  }
  const careful = o.thinking ? THINKING_BLOCKS[o.thinking] : undefined;
  if (careful) tail.push(careful);

  if (o.project) {
    const used = [...head, ...tail].join('\n\n').length;
    head.push(projectBlock(o.project, share - used));
  }
  return [...head, ...tail].join('\n\n');
}
