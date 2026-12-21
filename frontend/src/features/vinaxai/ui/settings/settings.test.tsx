// @vitest-environment jsdom
/**
 * VinaX AI settings: old section names open where those settings live now,
 * the phone list opens a section and comes back, switches are real switches,
 * a saved preference goes to the account (and stops being sent from the
 * device), imports read one memory per line, and incognito is a toggle.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { settingsPath, settingsSectionOf, SETTINGS_SECTIONS } from '../../engine/settingsPages';
import { usePrefs } from '../../engine/prefs';
import { useChatStore } from '../../engine/store';
import { SettingsPage } from './SettingsPage';
import { legacyPreferences } from './PersonalizationSection';
import { memoryLines } from './MemorySection';
import { IncognitoNote, IncognitoToggle } from './Incognito';

const api = vi.hoisted(() => ({
  settings: { preferences: '', style: 'normal', customStyles: [] as Array<{ id: string; name: string; text: string }> },
  saved: [] as unknown[],
  memory: { enabled: true, prefs: { use: true, learn: true, referenceChats: false }, items: [{ id: 'm1', text: 'Is learning the veena', origin: 'user', createdAt: '' }], max: 50 },
  prefsPut: [] as unknown[],
}));

vi.mock('../../engine/api', async (orig) => {
  const real = await orig<typeof import('../../engine/api')>();
  return {
    ...real,
    getAiSettings: vi.fn(async () => ({ ...api.settings })),
    saveAiSettings: vi.fn(async (patch: Record<string, unknown>) => { api.saved.push(patch); api.settings = { ...api.settings, ...patch } as typeof api.settings; return { ...api.settings }; }),
    getMemory: vi.fn(async () => structuredClone(api.memory)),
    setMemoryPrefs: vi.fn(async (p: Record<string, boolean>) => { api.prefsPut.push(p); return { prefs: { ...api.memory.prefs, ...p } }; }),
  };
});

function Where(): React.ReactNode {
  return <span data-testid="where">{useLocation().pathname}</span>;
}

function renderAt(path: string, wide: boolean) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/vinaxai/settings" element={<><SettingsPage wide={wide} /><Where /></>} />
          <Route path="/vinaxai/settings/:section" element={<><SettingsPage wide={wide} /><Where /></>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  api.settings = { preferences: '', style: 'normal', customStyles: [] };
  api.saved = [];
  api.prefsPut = [];
  usePrefs.getState().set({ personalAbout: '', personalInstructions: '', personalWork: '' });
});
afterEach(cleanup);

describe('settings sections', () => {
  it('old names map to the new sections; unknown names open General', () => {
    expect(SETTINGS_SECTIONS).toEqual(['general', 'personalization', 'memory', 'capabilities', 'voice', 'data', 'shortcuts']);
    expect(['account', 'personal', 'privacy', 'chats', 'connectors', 'chat', 'memory', 'nope', undefined].map(settingsSectionOf))
      .toEqual(['general', 'general', 'memory', 'data', 'capabilities', 'capabilities', 'memory', 'general', 'general']);
    expect(settingsPath('memory')).toBe('/vinaxai/settings/memory');
  });

  it('an old address moves to the section it opens', async () => {
    renderAt('/vinaxai/settings/chats', true);
    await waitFor(() => expect(screen.getByTestId('where').textContent).toBe('/vinaxai/settings/data'));
    expect(screen.getByRole('heading', { level: 2, name: 'Data' })).toBeTruthy();
  });

  it('on a phone: the list, then a section with a way back', async () => {
    renderAt('/vinaxai/settings', false);
    expect(screen.getByRole('heading', { level: 1, name: 'Settings' })).toBeTruthy();
    fireEvent.click(screen.getByRole('link', { name: /Shortcuts/ }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Shortcuts' })).toBeTruthy();
    fireEvent.click(screen.getByRole('link', { name: 'Settings' }));
    expect(await screen.findByRole('navigation', { name: 'Settings sections' })).toBeTruthy();
  });

  it('General: switches are switches and change this device\'s prefs', () => {
    usePrefs.getState().set({ largeText: false });
    renderAt('/vinaxai/settings/general', true);
    const sw = screen.getByRole('switch', { name: 'Larger text' });
    expect(sw.getAttribute('aria-checked')).toBe('false');
    fireEvent.click(sw);
    expect(usePrefs.getState().largeText).toBe(true);
    expect(sw.getAttribute('aria-checked')).toBe('true');
  });
});

describe('personalization', () => {
  it('what older versions kept on the device is offered once, and saving moves it to the account', async () => {
    usePrefs.getState().set({ personalWork: 'Education', personalAbout: 'I teach music.', personalInstructions: 'Short answers.' });
    expect(legacyPreferences(usePrefs.getState())).toBe('Work: Education.\n\nI teach music.\n\nShort answers.');
    renderAt('/vinaxai/settings/personalization', true);
    const box = await screen.findByRole('textbox', { name: 'Your preferences' });
    expect((box as HTMLTextAreaElement).value).toBe('Work: Education.\n\nI teach music.\n\nShort answers.');
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(api.saved).toEqual([{ preferences: 'Work: Education.\n\nI teach music.\n\nShort answers.' }]));
    await waitFor(() => expect(usePrefs.getState().personalAbout).toBe(''));
    expect(usePrefs.getState().personalInstructions).toBe('');
  });

  it('a custom style is created and picked', async () => {
    renderAt('/vinaxai/settings/personalization', true);
    fireEvent.click(await screen.findByRole('button', { name: 'Create a style' }));
    fireEvent.change(screen.getByRole('textbox', { name: 'Style name' }), { target: { value: 'Plain' } });
    fireEvent.change(screen.getByRole('textbox', { name: 'How should replies sound?' }), { target: { value: 'Plain words.' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save style' }));
    await waitFor(() => expect(api.saved).toEqual([{ customStyles: [{ id: '', name: 'Plain', text: 'Plain words.' }] }]));
    fireEvent.click(await screen.findByRole('radio', { name: /Concise/ }));
    await waitFor(() => expect(api.saved[1]).toEqual({ style: 'concise' }));
  });

  it('Reply language: Auto or a language, kept on this device', async () => {
    renderAt('/vinaxai/settings/personalization', true);
    const select = await screen.findByRole('combobox', { name: 'Reply language' });
    expect((select as HTMLSelectElement).value).toBe('auto');
    fireEvent.change(select, { target: { value: 'te' } });
    expect(usePrefs.getState().replyLanguage).toBe('te');
    usePrefs.getState().set({ replyLanguage: 'auto' });
  });
});

describe('memory', () => {
  it('Reference past chats is a switch that saves', async () => {
    renderAt('/vinaxai/settings/memory', true);
    const sw = await screen.findByRole('switch', { name: 'Reference past chats' });
    expect(sw.getAttribute('aria-checked')).toBe('false');
    fireEvent.click(sw);
    await waitFor(() => expect(api.prefsPut).toEqual([{ referenceChats: true }]));
    expect(screen.getByText('Is learning the veena')).toBeTruthy();
  });

  it('an import reads one memory per line, list marks dropped', () => {
    expect(memoryLines('- Likes Ilaiyaraaja\n\n2. Plays the veena\r\n• Speaks Telugu \n')).toEqual(['Likes Ilaiyaraaja', 'Plays the veena', 'Speaks Telugu']);
  });
});

describe('incognito', () => {
  it('the toggle turns a new chat incognito and says so', () => {
    useChatStore.setState({ incognito: false });
    render(<><IncognitoToggle /><IncognitoNote shape="new" /></>);
    const btn = screen.getByRole('button', { name: 'Incognito' });
    expect(btn.getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(btn);
    expect(useChatStore.getState().incognito).toBe(true);
    expect(btn.getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByRole('status').textContent).toMatch(/won’t use or change your memory/);
    fireEvent.click(btn);
    expect(useChatStore.getState().incognito).toBe(false);
  });
});
