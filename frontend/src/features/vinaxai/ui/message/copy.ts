/** VinaX AI replies — Copy: the text on the clipboard and one short toast. */
import { tr } from '@/i18n';
import { toast } from '@/store/toastStore';

export async function copyText(text: string, done = 'Copied'): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    toast(tr(done));
    return true;
  } catch {
    toast(tr('Couldn’t copy'));
    return false;
  }
}
