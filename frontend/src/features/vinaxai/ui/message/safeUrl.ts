/**
 * VinaX AI replies — the links a reply may carry. Model output and search
 * results are untrusted: only web (and, in the text, mail) addresses
 * survive; javascript:, data:, relative paths and the rest are dropped.
 * A tiny module of its own so the Markdown chunk and the chat share it.
 */

/** Web and mail links in a reply's text; anything else becomes ''. */
export function safeUrl(url: string): string {
  const u = url.trim();
  return /^(https?:\/\/|mailto:)/i.test(u) ? u : '';
}

/** A source's address (citations, the Sources row, Live voice): http(s) only, else ''. */
export function webUrl(url: unknown): string {
  const u = typeof url === 'string' ? url.trim() : '';
  return /^https?:\/\/[^\s]/i.test(u) ? u : '';
}
