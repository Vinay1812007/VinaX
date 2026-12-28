import { Link } from 'react-router-dom';
import { HUB_LANGUAGES, languageLabel } from '@/constants/languages';
import '@/styles/pages/secondary.css';

/**
 * 8.4.0 — "About VinaX" at the foot of Home: what the app is, how it works and
 * how it stays free, in plain words. No stores and no data fetching, so the
 * build prerenders exactly this markup into the home page HTML
 * (scripts/seo/build.mjs) — crawlers and listeners read the same text.
 * Every claim here must be true today.
 *
 * 10.0.0 — "Free, and how it stays free" leads, as a card of four plain
 * facts, because it is the first thing a new listener wants to know; the
 * article follows.
 */
export function HomeAbout() {
  return (
    <section className="vx-section vxh-about" aria-labelledby="vx-home-about">
      <div className="vxh-free">
        <h2 id="vx-home-free" className="vxh-free-title">Free, and how it stays free</h2>
        <ul className="vxh-free-facts">
          <li>
            <strong>₹0, always</strong>
            <span>No subscriptions, no premium tier and no in-app purchases.</span>
          </li>
          <li>
            <strong>One tap to start</strong>
            <span>Sign in once, with Google or your email; your library follows you to every device.</span>
          </li>
          <li>
            <strong>No ads</strong>
            <span>None on the website, in the player, in your library or in the Android app.</span>
          </li>
          <li>
            <strong>Your taste stays yours</strong>
            <span>Your history, favourites and taste profile sync only with your own account, and are never shared with advertisers.</span>
          </li>
        </ul>
      </div>

      <div className="vx-article">
        <h2 id="vx-home-about">About VinaX Music</h2>
        <p>
          VinaX Music (also written Vinax, Vinax Music, VinaxMusic, Music Vinax or MusicVinax) is a free music app for India, at vinaxmusic.online. It plays Telugu, Hindi, Tamil, Punjabi, Kannada, Malayalam, Bengali,
          Marathi, Bhojpuri, Gujarati, Urdu and English songs: sign in with Google or your email and press play.
          It works in the browser and as an Android app with background playback and offline downloads.
        </p>

        <h2>Music in your languages</h2>
        <p>
          Every language has its own page with trending songs, new releases, top artists, albums and a short guide to
          the music: the composers, singers and traditions behind it. Mood pages go one step further, gathering
          romantic, sad, party, devotional, melody and workout songs for each language.
        </p>
        <p>
          {HUB_LANGUAGES.map((l, i) => (
            <span key={l}>
              {i > 0 && ' · '}
              <Link to={`/${l}-songs`}>{languageLabel(l)} songs</Link>
            </span>
          ))}
        </p>

        <h2>Recommendations worked out on your device</h2>
        <p>
          VinaX learns what you like from the languages you pin and the songs you finish, like and skip. That taste
          profile is worked out on your device, not on a server; a copy syncs with your account so it follows you to
          every device, and the Taste Profile page shows everything it has learned. When you tap a song, VinaX builds the next five songs from it, led by that song’s language, and
          keeps adding more as you listen. Choose Familiar, Balanced or Discover in Settings to decide how many new
          artists it brings in.
        </p>

        <h2>More than a player</h2>
        <p>
          Synced lyrics you can sing along to, Radio that plays endlessly from a song, an artist, a mood or a station,
          Listen Together rooms for sharing a queue with friends, a sleep timer, Drive mode, and weekly mixes built from
          your listening.
        </p>

        <p className="vxh-about-links">
          <Link to="/about">About</Link> · <Link to="/help">Help and FAQ</Link> · <Link to="/privacy">Privacy</Link> ·{' '}
          <Link to="/terms">Terms</Link> · <Link to="/dmca">Copyright and takedowns</Link> ·{' '}
          <Link to="/contact">Contact</Link>
        </p>
        <p className="vxh-about-links">
          Browse A to Z: <a href="/songs/">Songs</a> · <a href="/albums/">Albums and movies</a> · <a href="/artists/">Artists</a>
        </p>
      </div>
    </section>
  );
}
