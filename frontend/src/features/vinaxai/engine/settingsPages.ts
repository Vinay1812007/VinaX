/**
 * VinaX AI — the Settings page's sections (ui/settings/SettingsPage.tsx), in
 * a module of their own so the chat can open Settings without loading the
 * page. Addresses: /vinaxai/settings/<section>.
 */
export type SettingsSection = 'general' | 'personalization' | 'memory' | 'capabilities' | 'voice' | 'data' | 'shortcuts';

export const SETTINGS_SECTIONS: readonly SettingsSection[] = ['general', 'personalization', 'memory', 'capabilities', 'voice', 'data', 'shortcuts'];

/** The older panels' and pages' section names, and where each lives now (the old Privacy page was mostly memory). */
const OLD: Record<string, SettingsSection> = {
  account: 'general', personal: 'general', privacy: 'memory', chats: 'data', connectors: 'capabilities', chat: 'capabilities',
};

/** The section a name opens (old names included); unknown names open General. */
export const settingsSectionOf = (s: string | undefined | null): SettingsSection =>
  (SETTINGS_SECTIONS as readonly string[]).includes(s ?? '') ? (s as SettingsSection) : OLD[s ?? ''] ?? 'general';

/** The address of a section. */
export const settingsPath = (s: SettingsSection): string => `/vinaxai/settings/${s}`;
