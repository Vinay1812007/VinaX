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
  expect(saved.version).toBe(9);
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

it('1.27 — Paper is the default, survives a reload, and every older id opens in a style of today', async () => {
  useSettingsStore.getState().resetSettings();
  expect(useSettingsStore.getState().template).toBe('paper');
  useSettingsStore.getState().setTemplate('not-a-style');
  expect(useSettingsStore.getState().template).toBe('paper');
  // A record from before 11.0 has no style: the default applies.
  localStorage.setItem(KEYS.settings, JSON.stringify({ version: 4, state: { uiScale: 'lg' } }));
  await useSettingsStore.persist.rehydrate();
  expect(useSettingsStore.getState()).toMatchObject({ uiScale: 'lg', template: 'paper' });
  // A style stored by 15.0–1.13, or by 11.0–14.x, opens in the default; a damaged one is ignored.
  for (const stored of ['onyx', 'monsoon', 'pulse', 'marquee', 'constructor']) {
    localStorage.setItem(KEYS.settings, JSON.stringify({ version: 4, state: { template: stored } }));
    await useSettingsStore.persist.rehydrate();
    expect(useSettingsStore.getState().template).toBe('paper');
  }
  // A device on Aurora, the default until 1.27, moves to Paper once…
  localStorage.setItem(KEYS.settings, JSON.stringify({ version: 8, state: { template: 'vinax' } }));
  await useSettingsStore.persist.rehydrate();
  expect(useSettingsStore.getState().template).toBe('paper');
  // …and a listener who picks Aurora again afterwards keeps it.
  localStorage.setItem(KEYS.settings, JSON.stringify({ version: 9, state: { template: 'vinax' } }));
  await useSettingsStore.persist.rehydrate();
  expect(useSettingsStore.getState().template).toBe('vinax');
  // The five styles of 1.25 open in the nearest of the Paper family; Christmas is kept.
  for (const [stored, opens] of [['studio', 'paper'], ['analog', 'paper-rosewood'], ['neon', 'paper-indigo'], ['bloom', 'paper'], ['utsav', 'paper-rosewood'], ['christmas', 'christmas']]) {
    localStorage.setItem(KEYS.settings, JSON.stringify({ version: 8, state: { template: stored } }));
    await useSettingsStore.persist.rehydrate();
    expect(useSettingsStore.getState().template).toBe(opens);
  }
  expect(pickSettings({ template: 'marquee' })).toEqual({ template: 'paper' });
  expect(pickSettings({ template: 'monsoon' })).toEqual({ template: 'paper' });
  expect(pickSettings({ template: 'vinax' })).toEqual({ template: 'vinax' });
  expect(pickSettings({ template: 'neon' })).toEqual({ template: 'paper-indigo' });
  expect(pickSettings({ template: 7 })).toEqual({});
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
