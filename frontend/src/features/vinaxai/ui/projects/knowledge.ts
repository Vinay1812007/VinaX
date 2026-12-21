/**
 * VinaX AI — a project's knowledge files on the way in: the same kinds a
 * chat takes (text and code, PDFs, images), checked here first (the server
 * checks again), prepared like chat attachments (an image shrunk, a PDF's
 * text read on the device) and uploaded with the project's id.
 */
import { tr } from '@/i18n';
import { AiError, PROJECT_LIMITS } from '../../engine/api';
import { fileLimits, kindOf, MAX_IMAGE_SOURCE_BYTES, removeUpload, sendPdfText, shrinkImage, uploadBlob, type UploadedFile } from '../../engine/files';

const MB = 1024 * 1024;

/** Why a file cannot be added to the project (null when it can). `count`: files it already has plus those on the way. */
export function knowledgeRefusal(file: { name: string; type: string; size: number }, count: number, maxFiles: number = PROJECT_LIMITS.files): string | null {
  const kind = kindOf(file);
  if (!kind) return tr('{name} can’t be added. Text, code, PDF and image files can.', { name: file.name });
  if (count >= maxFiles) return tr('A project holds {n} files at most. Remove one to add another.', { n: maxFiles });
  const l = fileLimits();
  if (kind === 'image' && file.size > MAX_IMAGE_SOURCE_BYTES) return tr('{name} is too large.', { name: file.name });
  if (kind === 'pdf' && file.size > l.pdfMB * MB) return tr('{name} is over {n} MB.', { name: file.name, n: l.pdfMB });
  if (kind === 'text' && file.size > l.textMB * MB) return tr('{name} is over {n} MB.', { name: file.name, n: l.textMB });
  return null;
}

/** Words for a failed upload. */
export function knowledgeError(code: string, name: string): string {
  switch (code) {
    case 'too_large': return tr('{name} is too large.', { name });
    case 'unsupported_type': return tr('{name} isn’t a file VinaX AI can read.', { name });
    case 'too_many_files': return tr('A project holds {n} files at most. Remove one to add another.', { n: PROJECT_LIMITS.files });
    case 'knowledge_full': return tr('{name} would make the project’s files too long. Remove a file or add a shorter one.', { name });
    case 'too_many_pages': return tr('{name} has more than {n} pages.', { name, n: fileLimits().pdfPages });
    case 'not_found': return tr('This project isn’t available.');
    case 'network': return tr('{name} couldn’t be sent. Check your connection.', { name });
    default: return tr('{name} couldn’t be added. Try again.', { name });
  }
}

/** Prepare and upload one file into the project's knowledge. Rejects with AiError. */
export async function uploadKnowledge(file: File, projectId: string): Promise<UploadedFile> {
  const kind = kindOf(file);
  if (kind === 'image') {
    const small = await shrinkImage(file).catch(() => { throw new AiError(415, 'unsupported_type'); });
    return uploadBlob(small, file.name.replace(/\.[^.]+$/, '') + (small.type === 'image/webp' ? '.webp' : '.jpg'), small.type, null, undefined, projectId);
  }
  if (kind === 'pdf') {
    const { readPdf } = await import('../../engine/pdf');
    const read = await readPdf(file).catch(() => null);
    if (read && read.pages > fileLimits().pdfPages) throw new AiError(413, 'too_many_pages');
    const up = await uploadBlob(file, file.name, 'application/pdf', null, undefined, projectId);
    // The PDF's text is what the project's chats read: one past the project's limit takes the file back out.
    if (read) {
      try {
        await sendPdfText(up.id, read.text, read.pages);
      } catch (e) {
        if (e instanceof AiError && e.code === 'knowledge_full') {
          await removeUpload(up.id);
          throw e;
        }
      }
    }
    return up;
  }
  return uploadBlob(file, file.name, file.type || 'text/plain', null, undefined, projectId);
}
