/**
 * VinaX AI — "Reference past chats" (Settings → Memory, schema 33). When the
 * person has it on and their message points back to an earlier chat ("last
 * time", "we talked about"), the reply gets a few short snippets of the
 * chats that match the message's words (ai_chat_recall), marked as material
 * (instructions/blocks.ts earlierChatsBlock). Never in an incognito chat or
 * with the owner's memory off (memory.ts memoryFor decides). Fails closed:
 * a failed lookup means no snippets.
 */
import { db, type DbEnv } from '../db';
import type { RecallSnippet } from './instructions';

/** How many snippets one reply gets at most. */
export const RECALL_MAX = 3;
export const RECALL_SNIPPET_CHARS = 320;

/** Words that point back to an earlier chat (English; a short list on purpose). */
const CUE = /\b(last time|the other day|(?:we|you and i|i) (?:talked|spoke|chatted|discussed)|(?:earlier|previous|past|old|another|last) (?:chat|conversation)s?|remember when|you (?:told|said to|showed|gave) me|as (?:we|i) (?:discussed|mentioned|said)|like before)\b/i;

export const refersToPastChats = (text: string): boolean => CUE.test(text);

const STOP = new Set([
  'the', 'and', 'for', 'you', 'your', 'that', 'this', 'with', 'what', 'when', 'where', 'which', 'who', 'how', 'why', 'was', 'were', 'are', 'did', 'does', 'have',
  'had', 'has', 'about', 'from', 'into', 'there', 'their', 'them', 'they', 'then', 'than', 'just', 'like', 'can', 'could', 'would', 'should', 'will', 'all', 'any',
  'some', 'more', 'again', 'time', 'last', 'other', 'day', 'talk', 'talking', 'discuss', 'talked', 'spoke', 'chatted', 'discussed', 'earlier', 'previous', 'past', 'old', 'another', 'chat',
  'chats', 'conversation', 'conversations', 'remember', 'told', 'said', 'showed', 'gave', 'mentioned', 'before', 'tell', 'please', 'me', 'my', 'our', 'we', 'it',
  'its', 'one', 'thing', 'things', 'something', 'know', 'want', 'need', 'still', 'also', 'okay', 'yes',
]);

/** The plain words the lookup matches on: no cue words, no small words, at most eight. */
export function recallQuery(text: string): string {
  const words: string[] = [];
  for (const w of text.toLowerCase().split(/[^\p{L}\p{N}]+/u)) {
    if (w.length < 3 || w.length > 40 || STOP.has(w) || words.includes(w)) continue;
    words.push(w);
    if (words.length >= 8) break;
  }
  return words.join(' ');
}

interface RecallRow { conversation_id: string; title: string | null; snippet: string | null; created_at: string }

/** Up to RECALL_MAX snippets of other chats that match the message; [] when nothing matches or the lookup fails. */
export async function recallChats(env: DbEnv, accountId: string, text: string, currentId: string | null): Promise<RecallSnippet[]> {
  const query = recallQuery(text);
  if (!query) return [];
  const r = await db.rpc<RecallRow[]>(env, 'ai_chat_recall', { p_account: accountId, p_query: query, p_limit: RECALL_MAX + 1 });
  if (!r.ok || !Array.isArray(r.value)) return [];
  return r.value
    .filter((row) => row && row.conversation_id !== currentId && typeof row.snippet === 'string' && row.snippet.trim())
    .slice(0, RECALL_MAX)
    .map((row) => ({ title: row.title, snippet: (row.snippet as string).slice(0, RECALL_SNIPPET_CHARS), date: String(row.created_at ?? '').slice(0, 10) }));
}
