import { useT } from '@/i18n';
import { useSettingsStore } from '@/store/settingsStore';
import { MAKER, makerAge, ordinal, type Occasion } from './occasions';

export interface Words { title: string; name?: string; role?: string; text: string }

/** What a greeting says, in the app's language: the same on the opening screen and on Home. */
export function useWords(o: Occasion): Words {
  const t = useT();
  const english = useSettingsStore((s) => s.uiLanguage) === 'en';
  if (o.id === 'christmas') return { title: t('Merry Christmas'), text: t('Warm lights, good company and your favourite songs. Have a lovely day.') };
  if (o.id === 'new-year') return { title: t('Happy New Year'), text: t('Thank you for listening with VinaX. May {year} sound wonderful.', { year: o.year }) };
  const age = makerAge(o.year);
  return {
    title: t('Happy {nth} Birthday', { nth: english ? ordinal(age) : age }),
    name: MAKER.name,
    role: t('Admin and developer of VinaX'),
    text: t('Every song you play here runs on something Vinay built. Here’s to a wonderful year ahead.'),
  };
}
