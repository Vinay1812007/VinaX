/** Admin-only change lines never reach listeners (What's New, Help, Notifications). */
import { describe, expect, it } from 'vitest';
import { CHANGELOG_V2, forListeners, latestNotes, latestNotesFingerprint, listenerChanges, type VersionInfo } from './changelog';

describe('changelog audience', () => {
  it('leaves admin lines out and drops a release that has only admin lines', () => {
    const mixed: VersionInfo = { title: 'T', changes: [{ type: 'new', text: 'For listeners.' }, { type: 'improved', text: 'Console page.', audience: 'admin' }] };
    expect(listenerChanges(mixed.changes)).toEqual([{ type: 'new', text: 'For listeners.' }]);
    expect(forListeners(mixed)?.changes).toHaveLength(1);
    expect(forListeners({ title: 'A', changes: [{ type: 'new', text: 'Console only.', audience: 'admin' }] })).toBeNull();
    expect(forListeners(undefined)).toBeNull();
  });

  it('the What\'s New card never carries an admin line', () => {
    const notes = latestNotes();
    expect(notes.changes.length).toBeGreaterThan(0);
    expect(notes.changes.some((c) => c.audience === 'admin')).toBe(false);
    // The fingerprint names a release listeners have something in.
    const key = latestNotesFingerprint().split('#')[0];
    expect(forListeners(CHANGELOG_V2[key])).not.toBeNull();
  });
});
