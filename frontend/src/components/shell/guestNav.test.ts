import { describe, expect, it } from 'vitest';
import { signInReasonFor } from './guestNav';

describe('signInReasonFor (QA 2026-12-21)', () => {
  it('words the sign-in sheet for the place the visitor tapped', () => {
    expect(signInReasonFor('/radio')).toBe('radio');
    expect(signInReasonFor('/flow')).toBe('flow');
    expect(signInReasonFor('/vinaxai')).toBe('ai');
    expect(signInReasonFor('/library')).toBe('library');
    expect(signInReasonFor('/favorites')).toBe('library');
  });
});
