/**
 * The frame of /login, /signup and /forgot-password: the VinaX mark, the
 * page's form, and a footer with the legal pages and a way to browse first;
 * from 1024px a wall of drawn covers beside it (AuthArt). No app
 * navigation, no marketing copy, no ads.
 *
 * Signed in (already, or the moment a form or Google's button succeeds),
 * the page moves on to `?next=` (services/auth/next).
 */
import { useEffect, useState, type ReactNode } from 'react';
import { Link, Navigate, useSearchParams } from 'react-router-dom';
import { useAccount } from '@/components/useAccount';
import { GoogleSignIn } from '@/components/GoogleSignIn';
import { GetAppSlot } from '@/components/GetAppSlot';
import { rememberGuestBrowse } from '@/services/auth/gate';
import { authHref, safeNext, type AuthPath } from '@/services/auth/next';
import { takeResume } from '@/services/auth/resume';
import { useT } from '@/i18n';
import * as m from 'motion/react-m';
import { lift } from '@/motion/presets';
import { useReducedMotionPref } from '@/motion/useReducedMotionPref';
import { AuthArt } from './AuthArt';
import '@/styles/auth.css';

/** `next` and the email typed so far, read once from the address. */
export function useAuthQuery(): { next: string; email: string; setEmail: (v: string) => void; href: (path: AuthPath) => string } {
  const [params] = useSearchParams();
  const next = safeNext(params.get('next'));
  const [email, setEmail] = useState(() => (params.get('email') ?? '').slice(0, 254));
  return { next, email, setEmail, href: (path) => authHref(path, { next, email }) };
}

export function AuthShell({ title, lede, next, google = false, children, switcher }: { title: string; lede: string; next: string; google?: boolean; children: ReactNode; switcher: ReactNode }): ReactNode {
  const t = useT();
  const account = useAccount();
  const reduced = useReducedMotionPref();
  // Signed in: back on `next`, finish what the sign-in sheet interrupted (play, like).
  // Navigate's own effect runs first, so this lands after the page change.
  useEffect(() => {
    if (!account) return;
    const run = takeResume(next);
    if (run) setTimeout(run, 0);
  }, [account, next]);
  if (account) return <Navigate to={next} replace />;
  // VinaX AI's address sends here too, with a line about the chat.
  const forChat = /^\/vinaxai(\/|$|\?)/i.test(next);
  return (
    <>
      <GetAppSlot />
      <main className="vx-auth" aria-labelledby="vx-auth-title">
        <AuthArt />
        <div className="vx-auth-side">
        <a href="/" className="vx-auth-brand" aria-label={t('VinaX home')}>
          <img src="/icons/icon.svg?v=14" alt="" width={40} height={40} />
          <span>VinaX</span>
        </a>
        {/* 1.23 Aurora — the card slides up into place (Motion, slide only: the
            title is the page's largest paint and an axe scan reads it at once). */}
        <m.section className="vx-auth-card vx-mat-thick" variants={lift} initial={reduced ? false : 'hidden'} animate="shown">
          <h1 id="vx-auth-title" className="vx-auth-title">
            {t(title)}
          </h1>
          <p className="vx-auth-lede">{t(forChat ? 'Sign in to chat with VinaX AI, the assistant built into VinaX. Your chats are saved with your account.' : lede)}</p>
          {google && (
            <>
              <div className="vx-auth-google">
                <GoogleSignIn emailLinks={false} />
              </div>
              <span className="vx-or" aria-hidden="true">
                {t('or')}
              </span>
            </>
          )}
          {children}
        </m.section>
        <p className="vx-auth-switch">{switcher}</p>
        <footer className="vx-auth-foot">
          <p>
            {t('Free, with nothing to pay. By continuing you agree to the')} <Link to="/terms">{t('Terms')}</Link> {t('and the')} <Link to="/privacy">{t('Privacy policy')}</Link>.
          </p>
          <Link to="/discover" className="vx-auth-explore" onClick={rememberGuestBrowse}>
            {t('Explore VinaX first')} <span aria-hidden>→</span>
          </Link>
          <nav className="vx-auth-links" aria-label={t('About VinaX')}>
            <Link to="/about">{t('About')}</Link> · <Link to="/help">{t('Help')}</Link> · <Link to="/download">{t('Get the app')}</Link> · <Link to="/contact">{t('Contact')}</Link>
          </nav>
        </footer>
        </div>
      </main>
    </>
  );
}
