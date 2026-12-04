/**
 * VinaX AI — the Settings page's sections (SettingsPage.tsx), in a module of
 * their own so the chat can open Settings without loading the page.
 */
export type SettingsPage = 'general' | 'account' | 'privacy' | 'capabilities' | 'connectors' | 'voice';
/** What callers ask to open: a page, or one of the older panel's section names. */
export type SettingsSection = SettingsPage | 'personal' | 'memory' | 'chat' | 'chats';

export const SETTINGS_PAGES: readonly SettingsPage[] = ['general', 'account', 'privacy', 'capabilities', 'connectors', 'voice'];
const OLD: Record<string, SettingsPage> = { personal: 'general', memory: 'privacy', chat: 'capabilities', chats: 'privacy' };

/** The page a section name opens (old names included); unknown names open General. */
export const settingsPageOf = (s: string | undefined | null): SettingsPage =>
  (SETTINGS_PAGES as readonly string[]).includes(s ?? '') ? (s as SettingsPage) : OLD[s ?? ''] ?? 'general';
