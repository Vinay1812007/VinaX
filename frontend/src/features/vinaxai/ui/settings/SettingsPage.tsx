/**
 * VinaX AI — Settings (/vinaxai/settings/<section>). On a wide screen the
 * sections are a list on the left and the open one beside it; on a phone
 * /vinaxai/settings is the list and each section opens on its own page
 * with a way back. Old section names (account, privacy, connectors, …)
 * open where those settings live now; an unknown one opens General.
 */
import { useEffect, type ReactNode } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ChevronRightIcon } from '@/components/Icons';
import { useT } from '@/i18n';
import { SETTINGS_SECTIONS, settingsPath, settingsSectionOf, type SettingsSection } from '../../engine/settingsPages';
import { CapabilitiesSection } from './CapabilitiesSection';
import { DataSection, ShortcutsSection, VoicePlaceholder } from './DataSection';
import { GeneralSection } from './GeneralSection';
import { MemorySection } from './MemorySection';
import { PersonalizationSection } from './PersonalizationSection';
import '@/styles/pages/vinaxai-settings.css';

export const SECTION_TITLES: Record<SettingsSection, string> = {
  general: 'General', personalization: 'Personalization', memory: 'Memory', capabilities: 'Capabilities', voice: 'Voice', data: 'Data', shortcuts: 'Shortcuts',
};
const SECTION_HINTS: Record<SettingsSection, string> = {
  general: 'Name, reading and notifications', personalization: 'Preferences and reply style', memory: 'What VinaX AI remembers', capabilities: 'Artifacts, search, skills and connectors',
  voice: 'Dictation, read aloud and live voice', data: 'Export and delete chats', shortcuts: 'Keyboard shortcuts',
};

function Section({ id, voice }: { id: SettingsSection; voice?: ReactNode }): ReactNode {
  switch (id) {
    case 'general': return <GeneralSection />;
    case 'personalization': return <PersonalizationSection />;
    case 'memory': return <MemorySection />;
    case 'capabilities': return <CapabilitiesSection />;
    case 'voice': return voice ?? <VoicePlaceholder />;
    case 'data': return <DataSection />;
    case 'shortcuts': return <ShortcutsSection />;
  }
}

/** `voice`: the Voice section's content, when the voice redesign provides it. */
export function SettingsPage({ wide, voice }: { wide: boolean; voice?: ReactNode }): ReactNode {
  const t = useT();
  const navigate = useNavigate();
  const { section: raw } = useParams();
  const section = settingsSectionOf(raw);
  // An old or unknown name gets the address of the section it opened.
  useEffect(() => {
    if (raw !== undefined && raw !== section) navigate(settingsPath(section), { replace: true });
  }, [raw, section, navigate]);

  const nav = (
    <nav className="axs-nav" aria-label={t('Settings sections')}>
      <ul>
        {SETTINGS_SECTIONS.map((id) => (
          <li key={id}>
            <Link to={settingsPath(id)} className="axs-nav-row" aria-current={wide && id === section ? 'page' : undefined}>
              <span className="axs-nav-text">
                <span className="axs-nav-label">{t(SECTION_TITLES[id])}</span>
                {!wide && <span className="axs-row-hint">{t(SECTION_HINTS[id])}</span>}
              </span>
              {!wide && <ChevronRightIcon className="ax-ico-sm" />}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );

  // Phone, no section named: the list.
  if (!wide && raw === undefined) {
    return (
      <div className="axs ax-page">
        <div className="axs-phone">
          <h1 className="ax-page-title">{t('Settings')}</h1>
          {nav}
        </div>
      </div>
    );
  }
  // Phone, one section: its own page with a way back to the list.
  if (!wide) {
    return (
      <div className="axs ax-page">
        <div className="axs-phone">
          <Link to="/vinaxai/settings" className="axs-back"><ChevronRightIcon className="ax-ico-sm axs-flip" />{t('Settings')}</Link>
          <h1 className="ax-page-title">{t(SECTION_TITLES[section])}</h1>
          <div className="axs-body"><Section id={section} voice={voice} /></div>
        </div>
      </div>
    );
  }
  return (
    <div className="axs ax-page">
      <div className="axs-wide">
        <h1 className="ax-page-title axs-title">{t('Settings')}</h1>
        {nav}
        <section className="axs-body" aria-labelledby="axs-section-title">
          <h2 className="axs-section-title" id="axs-section-title">{t(SECTION_TITLES[section])}</h2>
          <Section id={section} voice={voice} />
        </section>
      </div>
    </div>
  );
}
