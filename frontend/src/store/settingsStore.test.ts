// @vitest-environment jsdom
import { expect, it } from 'vitest';
import { KEYS } from '@/constants/storage-keys';
import { resolveDiscoveryMode, useSettingsStore, pickSettings } from './settingsStore';

it('migrates retired queue and Home controls while preserving listener preferences', async () => {
  localStorage.setItem('vinax.home.shown.v1', '[]');
  localStorage.setItem('vinax.aihome.recent.v1', '[]');
  localStorage.setItem(KEYS.settings, JSON.stringify({
    version: 2,
    state: { theme: 'light', accent: 'ocean', accentCustom: '#123456', dynamicTheme: true, pinnedLanguages: ['telugu'], crossfade: false, autoqueueSimilar: true, hiddenHome: ['personal'], homeOrder: ['feed'], aiDj: true, aiAssist: true, aiHomeShelves: true, djVoice: true },
  }));
  await useSettingsStore.persist.rehydrate();
  const saved = JSON.parse(localStorage.getItem(KEYS.settings) ?? '{}');
  expect(saved.version).toBe(11);
  expect(localStorage.getItem('vinax.home.shown.v1')).toBeNull();
  expect(localStorage.getItem('vinax.aihome.recent.v1')).toBeNull();
  // 1.15.1 — a record from before 1.15 keeps its theme choice.
  expect(saved.state).toMatchObject({ theme: 'light', pinnedLanguages: ['telugu'], crossfade: false });
  // 1.15 — the accent and dynamic theme are gone.
  for (const key of ['accent', 'accentCustom', 'dynamicTheme', 'autoqueueSimilar', 'hiddenHome', 'homeOrder', 'aiDj', 'aiAssist', 'aiHomeShelves', 'djVoice']) {
    expect(saved.state).not.toHaveProperty(key);
    expect(useSettingsStore.getState()).not.toHaveProperty(key);
  }
});

it('turns the old explore switch into the three-way discovery mode, and keeps the two in step', async () => {
  localStorage.setItem(KEYS.settings, JSON.stringify({ version: 3, state: { exploreMode: true } }));
  await useSettingsStore.persist.rehydrate();
  expect(useSettingsStore.getState().discoveryMode).toBe('discover');
  localStorage.setItem(KEYS.settings, JSON.stringify({ version: 3, state: { exploreMode: false } }));
  await useSettingsStore.persist.rehydrate();
  expect(useSettingsStore.getState().discoveryMode).toBe('balanced');
  useSettingsStore.getState().setDiscoveryMode('familiar');
  expect(useSettingsStore.getState()).toMatchObject({ discoveryMode: 'familiar', exploreMode: false });
  useSettingsStore.getState().setDiscoveryMode('discover');
  expect(useSettingsStore.getState().exploreMode).toBe(true);
  useSettingsStore.getState().setExploreMode(false);
  expect(useSettingsStore.getState().discoveryMode).toBe('balanced');
  expect(resolveDiscoveryMode({ exploreMode: true })).toBe('discover');
  expect(resolveDiscoveryMode({ discoveryMode: 'nonsense', exploreMode: false })).toBe('balanced');
});

it('1.28 — one look: a stored app style or Snowfall choice is dropped, and everything else in the record is kept', async () => {
  for (const template of ['paper', 'paper-moss', 'vinax', 'christmas', 'onyx', 7]) {
    localStorage.setItem(KEYS.settings, JSON.stringify({ version: 9, state: { template, snowfall: 'always', uiScale: 'lg', theme: 'light' } }));
    await useSettingsStore.persist.rehydrate();
    const s = useSettingsStore.getState() as unknown as Record<string, unknown>;
    expect(s).toMatchObject({ uiScale: 'lg', theme: 'light' });
    expect(s).not.toHaveProperty('template');
    expect(s).not.toHaveProperty('snowfall');
  }
  expect(pickSettings({ template: 'paper', snowfall: 'off', uiScale: 'sm' })).toEqual({ uiScale: 'sm' });
  useSettingsStore.getState().resetSettings();
});

it('1.15.1 — the theme is back: a 1.15 record (no theme) opens on System, and a set theme survives a reload', async () => {
  localStorage.setItem(KEYS.settings, JSON.stringify({ version: 6, state: { uiScale: 'lg' } }));
  await useSettingsStore.persist.rehydrate();
  expect(useSettingsStore.getState()).toMatchObject({ theme: 'system', uiScale: 'lg' });
  useSettingsStore.getState().setTheme('dark');
  await useSettingsStore.persist.rehydrate();
  expect(useSettingsStore.getState().theme).toBe('dark');
  // A Black or Auto choice from before 1.15 becomes Dark or System.
  localStorage.setItem(KEYS.settings, JSON.stringify({ version: 5, state: { theme: 'amoled' } }));
  await useSettingsStore.persist.rehydrate();
  expect(useSettingsStore.getState().theme).toBe('dark');
  localStorage.setItem(KEYS.settings, JSON.stringify({ version: 5, state: { theme: 'auto' } }));
  await useSettingsStore.persist.rehydrate();
  expect(useSettingsStore.getState().theme).toBe('system');
});

it('loads a record that still has the removed weekly goals, and drops them', async () => {
  localStorage.setItem(KEYS.settings, JSON.stringify({ version: 7, state: { weeklyGoalMinutes: 300, weeklyGoalArtists: 5, dailyGoalMinutes: 45, crossfade: false } }));
  await useSettingsStore.persist.rehydrate();
  const state = useSettingsStore.getState();
  expect(state).toMatchObject({ dailyGoalMinutes: 45, crossfade: false });
  expect(state).not.toHaveProperty('weeklyGoalMinutes');
  expect(state).not.toHaveProperty('weeklyGoalArtists');
  expect(pickSettings({ weeklyGoalMinutes: 300 })).toEqual({});
});

it('1.34 — the dotted player is the default: an older record moves to it once, and turning it off is kept', async () => {
  expect(useSettingsStore.getInitialState().dottedPlayer).toBe(true);
  for (const dottedPlayer of [false, true, undefined]) {
    localStorage.setItem(KEYS.settings, JSON.stringify({ version: 10, state: { uiScale: 'lg', dottedPlayer } }));
    await useSettingsStore.persist.rehydrate();
    expect(useSettingsStore.getState()).toMatchObject({ dottedPlayer: true, uiScale: 'lg' });
  }
  useSettingsStore.getState().setDottedPlayer(false);
  await useSettingsStore.persist.rehydrate();
  expect(useSettingsStore.getState().dottedPlayer).toBe(false);
  useSettingsStore.getState().resetSettings();
});
