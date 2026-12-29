import { usePageTitle } from '@/hooks/usePageTitle';
import { Link } from 'react-router-dom';
import { PageHeader } from '@/components/PageHeader';
import '@/styles/pages/secondary.css';

const H = ({ children }: { children: string }) => <h2>{children}</h2>;

export default function PrivacyPage() {
  usePageTitle('Privacy');
  return (
    <div className="vx-sec">
      <PageHeader title="Privacy" subtitle="Last updated December 2026" />
      <div className="vx-doc">
        <H>Your account and what syncs</H>
        <p>
          You sign in with Google, or with your email address and a password. With Google, VinaX stores your Google
          account ID, email, name and profile photo; with email, it stores your email and the name you give, if any. VinaX keeps a copy
          of your library and playlists, listening history, taste profile, smart collections, bookmarks, Home layout and
          settings with your account, so they follow you to every device you sign in on. This copy is stored by our
          database provider and is only readable by VinaX&rsquo;s server. <strong>Downloads, searches
          and your queue are not synced</strong> — they stay on the device. Delete account (Settings → Profile)
          removes the account and its synced copy.
        </p>
        <p>
          <strong>Passwords and email codes.</strong> If you sign up with email, or add a password to a Google account,
          VinaX stores only a bcrypt hash of your password, never the password itself; nobody can read it back, including
          VinaX. To confirm an email address or set a new password, VinaX emails you a 6-digit code and stores a one-way
          hash of it (not the code) with your email address. The code stops working once it is used, after five wrong tries,
          or after 15 minutes, and is then deleted. Deleting your account deletes its password hash.
        </p>
        <p>
          To run the service, your account also records where and on what you last signed in: the approximate area
          (for example &ldquo;Uppal, Rangareddy&rdquo;), city, region and country of the connection, whether you use the web app
          or the Android app, the app version, and when you were last active.
          VinaX&rsquo;s owner can see your account details — name, email, profile photo and these sign-in facts — in the
          admin console, to support listeners and keep the service safe. What you play and search is not part of this:
          that is the anonymous usage sharing described below, which you can switch off.
        </p>
        <p>
          <strong>How the area is worked out.</strong> Our network provider reads it from the IP address of your
          connection, never from GPS, and VinaX never asks for your device&rsquo;s location. In India it includes a PIN code; VinaX looks
          up the area&rsquo;s name for that PIN code in India Post&rsquo;s public list, sending the six digits and nothing
          about you. Only the names are kept with your account or usage, not the PIN code and not coordinates. It is
          often where your internet provider is, not where you are.
        </p>
        <p>
          <strong>Sign-in history.</strong> Each time you sign in, VinaX keeps a record of it for 90 days: the time, the
          IP address of your connection, the browser or app and its version, the rough location above, and whether it
          was your first sign-in or a device your account hadn&rsquo;t used before. It is kept so that you and VinaX can
          spot a sign-in that wasn&rsquo;t you. VinaX&rsquo;s owner can see it in the admin console; it is deleted
          automatically after 90 days, and at once when you delete your account. This is the only place VinaX keeps an
          IP address. Settings &rarr; Profile &rarr; Your devices shows you your own, without the IP address.
        </p>
        <p>
          <strong>Passkeys.</strong> If you add a passkey, your fingerprint, face or screen lock never leaves your
          device. VinaX stores the passkey&rsquo;s public key, a name for the device it was made on (for example
          &ldquo;Chrome on Windows&rdquo;) and when it was last used, until you remove it or delete your account.
        </p>
        <p>
          VinaX emails your account&rsquo;s address about your account only: a welcome the first time you sign in, an
          alert each time your account signs in after that, and the 6-digit codes you ask for. The welcome and the alerts show the same details as the sign-in history.
          VinaX&rsquo;s owner may also write to you personally, for example to answer feedback you sent. These
          emails are sent through our email provider, Resend, which receives your email address, your first name and
          what the email says.
        </p>
        <p>
          <strong>If you are away for a month.</strong> When you have not opened VinaX for 30 days, it may write to you
          once, with the artist you played most and a few of their songs. You get no more until you have come back and been away
          for another month. Every such email has a &ldquo;Stop these emails&rdquo; link that works without signing in.
          VinaX sends no other promotional emails.
        </p>
        <H>What we receive — anonymous usage, on unless you switch it off</H>
        <p>
          Anonymous usage sharing is on by default: the welcome screen shows it as a ticked box you can untick, and
          Settings &rarr; Region &amp; privacy has the switch. While it is on, the app sends events like &ldquo;a song
          was played&rdquo; or &ldquo;a search found nothing&rdquo; with a random device ID, your app version, platform
          and area-level location, to VinaX&rsquo;s own database and nowhere else. <strong>No IP address is stored
          with usage</strong> (only with your sign-in history, above). No names, no emails, no exact location and no advertising identifiers. Switching it off
          stops this entirely, at once.
        </p>
        <p>
          It also marks, once a day, which parts of the app your device used (such as Flow, the Daily Puzzle or Radio), so VinaX&rsquo;s
          owner can see what is worth improving. The mark says only that a part was used, not what you did there.
        </p>
        <p>
          A song counts as played once you have heard at least 5 seconds of it, the same rule your taste profile uses,
          so flipping past a song is not counted. The same sharing sends two short reports about the songs VinaX adds to
          your queue by itself. When it adds a batch: which version of the recommender chose it, whether it came late
          (and why), how long it took, how many songs it
          added, how many were by artists you haven&rsquo;t played or by different artists, whether a queue rule had to
          be relaxed, and which test group your device is in, if any. When one of those songs stops: its place in the
          batch, how many seconds of it you heard out of its length, whether you finished it, skipped it or liked it, and
          the same test group. <strong>Neither report names the song.</strong>
        </p>
        <p>
          The &ldquo;Most played on VinaX this week&rdquo; chart on Charts and Top songs is made from the &ldquo;a song
          was played&rdquo; events above: plays shared by signed-in listeners over the last 7 days, added up for each
          song. A song appears only
          once at least 5 different accounts have played it, and the chart shows only the song, its rank and its
          artwork &mdash; never who played it or how many times.
        </p>
        <H>Session insights — only if you opt in</H>
        <p>
          A separate switch in Settings &rarr; Region &amp; privacy, off by default, turns on anonymous session
          insights: heatmaps and replays of how the app is used (taps, scrolls and which screens load), processed by
          an analytics provider so we can find confusing spots and fix them. <strong>All text on screen is masked on
          your device before anything is sent</strong> — song titles, your name and your history never
          appear in them. This provider sets its own analytics cookies, and only if you opted in; if you didn&rsquo;t,
          it never loads.
        </p>
        <H>Push notifications</H>
        <p>
          If you turn notifications on, your browser gives us a delivery address (a push endpoint) — that&rsquo;s all
          we store, and turning notifications off deletes it. You may get new releases by your top artists (at most one a day), a weekly recap and rare owner
          announcements. VinaX also tells you when a friend starts a room you may join, when someone adds songs to your shared playlist or follows
          you, and when a party you said yes to opens. Settings &rarr; Notifications has a switch for each. A record of these is kept for 30 days.
        </p>
        <H>AI</H>
        <p>
          VinaX uses no AI service. What plays next, Radio, Home&rsquo;s shelves, playlists, lyrics and your taste
          profile are worked out on your device. Voice search and Drive mode&rsquo;s voice commands use your
          device&rsquo;s own speech engine — in supporting browsers and in the Android app, speech is recognised on
          your device — and VinaX never receives or stores audio.
        </p>
        <H>Listen Together</H>
        <p>
          Rooms are ephemeral: a room code, first names, and the shared queue exist while the session lives and are
          cleaned up afterwards. To count who is in a room, your device sends a random device ID that VinaX stores on
          this device; it is not linked to your name or account.
        </p>
        <p>
          <strong>Private and public rooms.</strong> A room is private unless its host makes it public. A public room is
          listed for anyone using VinaX, with its name, its host&rsquo;s first name, the song playing and how many people are in it.
        </p>
        <p>
          <strong>Photos.</strong> A photo you send in a room&rsquo;s chat is made smaller on your device, and the details
          hidden inside it (such as where it was taken) are removed. It is kept on VinaX&rsquo;s server only for the
          people in the room and is deleted as soon as the room ends, and within about a day at the latest. You, or the host, can delete it sooner.
          Someone in the room can still save what they see.
        </p>
        <p>
          <strong>Reports.</strong> If you report a message, a photo or a person in a room, VinaX&rsquo;s owner sees the reason, the message
          or photo, the name used in the room, and the device and account behind it and behind the report, if signed in. The person you report is
          not told. A reported photo is copied and kept until the owner has looked at it, for 7 days at most; the report itself is
          deleted after 90 days. Someone who breaks the rules can be kept out of rooms for a time or for good, and that is stored for as long as it lasts.
        </p>
        <p>
          <strong>Planned parties.</strong> A party you plan is kept with its name, its time and who said they are coming, and is deleted a week
          after it was due. Anyone with its link sees your name and picture, and how many people are coming, not who.
        </p>
        <p>
          If you switch on &ldquo;Let people I follow join my room&rdquo; (Settings &rarr; Profile; off by default), the
          code of a room you host is kept with your profile while the room is live, so people you follow who follow you
          back can join it from Home or your profile. Nobody else is shown it, and it is cleared when the room ends.
        </p>
        <p>
          While you are in a room, your device also keeps a live connection to VinaX&rsquo;s database provider, so that
          a pause, a chat line or a reaction reaches everyone at once. What passes over it is what the room already
          shares: the song the host is playing and where it is, chat lines, reactions, the name you gave the room and
          the fact that you are typing. It is passed on to the room and not kept there; the connection closes when you
          leave.
        </p>
        <H>Daily Puzzle</H>
        <p>
          Your puzzle results stay on your device. If you switch on &ldquo;Compare with friends&rdquo; (off by default), each
          day&rsquo;s number of tries is sent to VinaX and shown to people you follow who follow you back and compare too. It is
          deleted after 30 days, and at once with your account.
        </p>
        <H>Ads and trackers — the honest version</H>
        <p>
          VinaX sets no tracking cookies of its own, and runs no third-party analytics unless you opt in to session
          insights above — and even then, your taste profile, history and favorites never reach a third party.
        </p>
        <p>
          <b>No ads.</b> VinaX shows no advertising anywhere: not on the website, not in the Android app and not in
          Kid mode. No advertising code is loaded and no advertising cookie is set. Nothing VinaX stores about your
          listening — history, favorites, taste profile — is ever shared with an advertiser.
        </p>
        <H>Your controls</H>
        <p>
          Settings → Your data can export your entire profile as one file, import it on a new device, or erase
          everything on this device in one tap. What is kept with your account stays until you delete the account (Settings → Profile).
        </p>
        <p className="vx-doc-end">
          The enforced technical rules behind this page live in the project&rsquo;s privacy baseline. Questions?{' '}
          <Link to="/contact">Contact us</Link>.
        </p>
      </div>
    </div>
  );
}
