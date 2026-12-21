/**
 * VinaX AI — one chat as a Markdown file (the chat menu's "Download as
 * Markdown"): the branch on screen, each turn under its speaker, files by
 * name, web sources as links. Built on the device from the loaded thread;
 * `downloadConversationMarkdown` loads a chat that is not open first.
 */
import { tr } from '@/i18n';
import { getConversation } from '../../engine/api';
import { chatReducer, initialChat, pathTo } from '../../engine/chatState';
import type { ChatMessage } from '../../engine/types';

type Turn = Pick<ChatMessage, 'role' | 'text' | 'files' | 'model' | 'sources'>;

/** The Markdown text of a chat. `now` dates the export. */
export function chatToMarkdown(title: string | null, thread: readonly Turn[], now: Date = new Date()): string {
  const name = title?.trim() || tr('New chat');
  const out: string[] = [`# ${name}`, '', `_${tr('Exported from VinaX AI on {date}', { date: now.toISOString().slice(0, 10) })}_`];
  for (const m of thread) {
    if (m.role === 'assistant' && !m.text.trim() && !m.files?.length) continue;
    const who = m.role === 'user' ? tr('You') : m.model?.name ? `VinaX AI (${m.model.name})` : 'VinaX AI';
    out.push('', `## ${who}`, '');
    if (m.files?.length) {
      for (const f of m.files) out.push(`- ${tr('File')}: ${f.name}`);
      out.push('');
    }
    if (m.text.trim()) out.push(m.text.trim());
    const sources = m.sources?.items ?? [];
    if (sources.length) {
      out.push('', `${tr('Sources')}:`, '');
      for (const s of sources) out.push(`${s.n}. [${(s.title || s.site || s.url).replace(/[[\]]/g, '')}](${s.url})`);
    }
  }
  return `${out.join('\n').trim()}\n`;
}

/** A file name from the chat's title: lower case, dashes, at most 60 characters. */
export function markdownFileName(title: string | null): string {
  const base = (title ?? '').toLowerCase().normalize('NFKD').replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-+|-+$/g, '').slice(0, 60);
  return `${base || 'vinax-ai-chat'}.md`;
}

/** Saves the text as a file on the device. */
function save(text: string, name: string): void {
  const url = URL.createObjectURL(new Blob([text], { type: 'text/markdown;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1_000);
}

/** Download the thread on screen (the open chat). */
export function downloadChatMarkdown(title: string | null, thread: readonly Turn[]): void {
  save(chatToMarkdown(title, thread), markdownFileName(title));
}

/** Download a chat by id (one that may not be open): its saved branch. Rejects like getConversation. */
export async function downloadConversationMarkdown(id: string): Promise<void> {
  const { conversation, messages } = await getConversation(id);
  const state = chatReducer(initialChat(), { type: 'load', conversation, messages });
  downloadChatMarkdown(state.title, pathTo(state.messages, state.leafId));
}
