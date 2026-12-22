/**
 * QA 2026-12-21 — a signed-out visitor who taps Radio, Flow, VinaX AI or a
 * Library row used to be thrown out of the app onto the full-screen /login
 * page, with no word about what they had tapped. Those links now open the
 * same in-app sign-in sheet Play does (services/auth/gate), worded for the
 * place, and go there once the visitor has signed in. Browse pages and every
 * click by a signed-in listener pass straight through.
 */
import type { MouseEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { browsableSignedOut } from '@/components/AuthGate';
import { requireAccount } from '@/services/auth/gate';
import type { SignInReason } from '@/store/uiStore';

export function signInReasonFor(path: string): SignInReason {
  if (path.startsWith('/radio')) return 'radio';
  if (path.startsWith('/flow')) return 'flow';
  if (path.startsWith('/vinaxai')) return 'ai';
  return 'library';
}

/** onClick for a nav link: lets it navigate, or opens the sign-in sheet and cancels the click. */
export function useGuestNavClick(): (e: MouseEvent, to: string) => void {
  const navigate = useNavigate();
  return (e, to) => {
    const q = to.indexOf('?');
    const path = q < 0 ? to : to.slice(0, q);
    if (browsableSignedOut(path, q < 0 ? '' : to.slice(q))) return;
    if (!requireAccount(signInReasonFor(path), () => navigate(to))) e.preventDefault();
  };
}
