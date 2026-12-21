/**
 * VinaX AI — what a paste into the composer becomes. Files and pictures
 * on the clipboard are attached; a very long text (a log, a chapter, a
 * whole file) becomes a text attachment instead of flooding the box.
 */

/** A pasted text longer than this becomes an attachment. */
export const LONG_PASTE_CHARS = 8_000;

export const isLongPaste = (text: string): boolean => text.length > LONG_PASTE_CHARS;

/** The attachment a long paste becomes: "Pasted text.txt", then "Pasted text 2.txt"… */
export function pastedTextFile(text: string, n = 1): File {
  const name = n > 1 ? `Pasted text ${n}.txt` : 'Pasted text.txt';
  return new File([text], name, { type: 'text/plain' });
}

/** The files a paste or a drop carries (none for plain text). */
export function filesOf(data: DataTransfer | null): File[] {
  if (!data) return [];
  if (data.files && data.files.length) return [...data.files];
  const out: File[] = [];
  for (const item of data.items ? [...data.items] : []) {
    if (item.kind !== 'file') continue;
    const f = item.getAsFile();
    if (f) out.push(f);
  }
  return out;
}
