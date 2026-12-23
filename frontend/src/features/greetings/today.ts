/**
 * Which greeting day it is, for everything that dresses up on one: the
 * opening screen, the effects over the app and the card on Home. A preview
 * (?wish=…) makes any day that day until the page is reloaded.
 */
import { useSyncExternalStore } from 'react';
import { occasionOn, previewOccasion, type Occasion } from './occasions';

let preview: Occasion | null = null;
let day: Occasion | null = null;
/** Counts requests to see the full greeting again (the Home card). */
let asked = 0;
/** The full greeting is open: whatever it hides rests. */
let covered = false;
const heard = new Set<() => void>();
const tell = () => heard.forEach((f) => f());
const subscribe = (f: () => void) => {
  heard.add(f);
  return () => void heard.delete(f);
};

/** Look at the calendar again: at start, at midnight, on coming back into view. */
export function lookAtToday(search = window.location.search): void {
  const now = new Date();
  preview = previewOccasion(search, now) ?? preview;
  // Automated browsers get the plain app, whatever the date; a preview asks for it by name.
  const next = preview ?? (navigator.webdriver ? null : occasionOn(now));
  if (next?.key === day?.key) return;
  day = next;
  tell();
}

/** The day is only being tried out: it opens by its address alone, and is never marked as seen. */
export const isPreview = (): boolean => preview !== null;

export function showGreeting(): void {
  asked += 1;
  tell();
}

export function coverApp(on: boolean): void {
  if (on === covered) return;
  covered = on;
  tell();
}

if (typeof window !== 'undefined') lookAtToday();

export const useToday = (): Occasion | null => useSyncExternalStore(subscribe, () => day, () => null);
export const useAsked = (): number => useSyncExternalStore(subscribe, () => asked, () => 0);
export const useCovered = (): boolean => useSyncExternalStore(subscribe, () => covered, () => false);
