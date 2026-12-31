/** Per-version highlights — shown once after each update. Keep newest first. */

export interface ChangeEntry {
  type: 'new' | 'improved' | 'fixed';
  text: string;
  /**
   * 'admin' — a change only admins meet: the admin console, admin-only tools
   * and alerts. The app's What's New sheet, Help and Notifications leave these
   * lines out; the console lists them (Health → App Versions, from
   * /changelog.json). Absent means listeners.
   */
  audience?: 'admin';
}

export interface VersionInfo {
  title?: string;
  changes: ChangeEntry[];
  /** A guided tour (features/tutorials) the What's New sheet offers with this card. */
  tour?: string;
}

/**
 * VinaX V2 — the release line that starts at 1.0.0 (newest first). The
 * auto-release script prepends a card here on every merge, and the What's New
 * sheet, Help and the notifications read the top of it.
 */
export const CHANGELOG_V2: Record<string, VersionInfo> = {
  '1.47.2': {
    title: 'Fewer failed songs and searches',
    changes: [
      { type: 'fixed', text: 'Songs and searches no longer fail when the connection to the catalogue drops for a moment: VinaX asks again by itself.' },
      { type: 'improved', text: 'The server log now says why a catalogue request failed, one line a minute for each reason, never with the search or an address.', audience: 'admin' },
      { type: 'improved', text: 'The server keeps catalogue answers in its own memory; Redis and its setup script are gone from the server and the code.', audience: 'admin' },
    ],
  },
  '1.47.1': {
    title: 'Quicker answers, and a server that rides out trouble',
    changes: [
      { type: 'improved', text: 'Following someone, your profile switches and shared playlists now change the moment you press, and change back if it did not save.' },
      { type: 'improved', text: 'Profiles, shared playlists and party pages show the shape of the page while they load.' },
      { type: 'fixed', text: 'A failed follow no longer says "Unfollowed".' },
      { type: 'improved', text: 'Catalogue answers are kept in a shared cache, account emails and plays wait in a queue while a service is down, and a circuit breaker stops requests piling up on a database that does not answer.', audience: 'admin' },
      { type: 'improved', text: 'Two holes in how typed text was put into database filters are closed (a backslash, and * as a wildcard in an email address).', audience: 'admin' },
    ],
  },
  '1.47.0': {
    title: 'Vibe the new year with VinaX: Listen Together, ready for your 2027 party',
    changes: [
      { type: 'new', text: 'No music speaker? Don’t worry. VinaX now opens on Listen Together for the New Year: create a room, share the QR with your friends, and every phone plays the same song at the same second.' },
      { type: 'improved', text: 'Listen Together has its own button on the player, beside Shuffle. Tap it to start a room with the song that is playing, or to join a friend’s.' },
      { type: 'fixed', text: 'Big parties stay in step: many phones on one Wi-Fi no longer drop out of the room or fall behind.' },
      { type: 'improved', text: 'Closed the app by mistake? Listen Together offers your open room back, so you can carry on as the host.' },
    ],
  },
  '1.46.1': {
    title: 'A new VinaX icon for 2027',
    changes: [
      { type: 'new', text: 'VinaX has a new icon for 2027: the same logo, with a curved 2027 under it.' },
      { type: 'improved', text: 'The Android app icon now wears the VinaX orange and pink, and fits round, square and every other icon shape.' },
      { type: 'improved', text: 'On Android 13 and newer, the icon can follow your phone\'s theme colours.' },
    ],
  },
  '1.46.0': {
    title: 'A brand new VinaX Recap 2026, played with your own songs',
    changes: [
      { type: 'new', text: 'VinaX Recap has a brand new design: poster colours, giant letters that move with the music, and a new picture on every screen.' },
      { type: 'improved', text: 'Your own songs now play behind your Recap, a different one as the story goes on. Tap the speaker to turn them off.' },
      { type: 'improved', text: 'Guess your number one song before it is revealed.' },
      { type: 'improved', text: 'See your top five artists race through the year, month by month.' },
    ],
  },
  '1.45.0': {
    title: 'What plays next now hears how lively a song is',
    changes: [
      { type: 'improved', text: 'Autoplay listens to the start of the songs it may play next, so a calm evening stays calm and a party keeps going.' },
      { type: 'improved', text: 'Far fewer sudden jumps from a slow song to a dance song.' },
      { type: 'improved', text: 'It happens on your device, uses little data, and stays off with Data saver.' },
    ],
  },
  '1.44.0': {
    title: 'What plays next stays with the music you chose',
    changes: [
      { type: 'improved', text: 'What plays next stays in the languages you are listening to.' },
      { type: 'fixed', text: 'One devotional song no longer turns a whole queue of love songs devotional.' },
      { type: 'improved', text: 'Songs from the same film or by the same singer are spread further apart.' },
      { type: 'fixed', text: 'The next songs no longer include strangers whose song only sounds like your artist\'s name.' },
    ],
  },
  '1.43.1': {
    title: 'Backup restore: the right path of the server\'s env file',
    changes: [
      { type: 'improved', text: 'Backup restore: the right path of the server\'s env file.' },
    ],
  },
  '1.43.0': {
    title: 'Plan a party, sign in with a passkey, and playlists with covers and folders',
    changes: [
      { type: 'improved', text: 'Plan a Listen Together party and share its link. Everyone who says yes is told when it opens. Messages, photos and people in a room can be reported.' },
      { type: 'improved', text: 'Sign in with a passkey in your browser. Settings shows where your account is signed in, signs out everywhere else, and has switches for notifications about friends.' },
      { type: 'improved', text: 'Give playlists a cover and put them in folders. Save the queue as a playlist, and select several Liked songs at once.' },
      { type: 'fixed', text: 'Daily Puzzle: play earlier days and compare scores with friends. The lyrics page has a Wrong lyrics button. Android Auto and the widget do more.' },
      { type: 'improved', text: 'Room Reports shows what people reported, with remove and ban.', audience: 'admin' },
      { type: 'improved', text: 'Feature switches can turn a part of the app off, or on for a share of devices first. Feature Use shows what people open.', audience: 'admin' },
      { type: 'improved', text: 'Email Results shows delivered, bounced and spam. Users can save filters.', audience: 'admin' },
      { type: 'improved', text: 'The server\'s own files are copied every day, with an alert when that fails.', audience: 'admin' },
    ],
  },
  '1.42.0': {
    title: 'Listen Together parties, brighter disco lights and a screen that stays on',
    changes: [
      { type: 'improved', text: 'Listen Together rooms can be private or public. Public rooms are listed for everyone; a private one needs the code or link.' },
      { type: 'improved', text: 'Send photos in a room\'s chat. They are deleted when the room ends. Fireworks, confetti, a countdown and room lights show on every screen.' },
      { type: 'new', text: 'Disco lights have four new scenes and a mix that changes with the beat. Karaoke, Disco lights and Drive Mode keep the screen on.' },
      { type: 'improved', text: 'Location is now shown by area, such as Uppal, Rangareddy, worked out from your connection. It is approximate. The Privacy page explains it.' },
      { type: 'improved', text: 'The console has the app\'s look, in dark and light.', audience: 'admin' },
      { type: 'improved', text: 'Users, Live and sign-ins show the area of each person, not only the city.', audience: 'admin' },
      { type: 'improved', text: 'People away for a month get one email with songs by their favourite artist. Switch, numbers and a test are in Rules & Setup.', audience: 'admin' },
    ],
  },
  '1.41.0': {
    title: 'Find songs by year, film, composer and actor',
    changes: [
      { type: 'new', text: 'New song lists by year, decade and film year, such as Telugu Songs 2017 and 80s Hindi Songs. Find them in Discover.' },
      { type: 'new', text: 'New pages for composers, lyricists and actors, with their songs in one place.' },
      { type: 'improved', text: 'The About page says who founded VinaX Music.' },
      { type: 'improved', text: 'Saved bot choices on the Google Search page are live within a minute.', audience: 'admin' },
      { type: 'fixed', text: 'The Google button on the console\'s sign-in page no longer sits in a white box, and the page fits small phones.', audience: 'admin' },
    ],
  },
  '1.40.0': {
    title: 'VinaX AI is gone: VinaX is only about music now',
    changes: [
      { type: 'improved', text: 'VinaX AI, the chat assistant, has been removed, with its Live voice, projects, shared chats and scheduled tasks. Old links open Home.' },
      { type: 'improved', text: 'Picks by VinaX AI has been removed too. Home, Radio and what plays next are worked out on your device, and nothing is sent to an AI service.' },
      { type: 'improved', text: 'The tab bar on phones now has four places: Home, Search, Flow and Library.' },
      { type: 'fixed', text: 'The console no longer has the AI Assistant page, the VinaX AI settings or AI testers; Features & AI is now called Features.', audience: 'admin' },
      { type: 'improved', text: 'Chats already stored are not deleted by this update. Run backend/supabase/remove-vinaxai.sql by hand once this version is live on both servers.', audience: 'admin' },
    ],
  },
  '1.39.0': {
    title: '3D greetings for Christmas, New Year and the maker\'s birthday',
    changes: [
      { type: 'new', text: 'On 25 December and 1 January a new 3D greeting opens, and the app is dressed all day with snow, or fireworks and gold.' },
      { type: 'new', text: 'On 18 January a new greeting celebrates VinaX\'s maker turning 20, with a cake, candles and balloons.' },
      { type: 'improved', text: 'Settings › Appearance › Festival effects turns the greetings and effects off.' },
      { type: 'fixed', text: 'Fixed missing numbers and bullets in lists in VinaX AI replies and documents.' },
    ],
  },
  '1.38.1': {
    title: 'Smoother pages, clearer controls and more room for song names',
    changes: [
      { type: 'new', text: 'Pages hold still while they load: Radio, Search, Trending, Top Playlists, New Releases, and the language and mood pages.' },
      { type: 'improved', text: 'On phones the mini player gives the song\'s name more room and has a Next button. Swipe right for the previous song.' },
      { type: 'improved', text: 'Karaoke and Drive mode stay dark in light mode, and Karaoke shows which vocal level is on.' },
      { type: 'improved', text: 'Lyrics are easier to read, sliders always show their handle, and small text and small buttons are bigger.' },
    ],
  },
  '1.38.0': {
    title: 'Daily Puzzle, and downloads that keep whole playlists and albums',
    changes: [
      { type: 'new', text: 'Daily Puzzle: guess today’s song from its first seconds, then share your result. A new song every day in Telugu, Hindi, Tamil, Kannada and Malayalam.' },
      { type: 'new', text: 'Download a whole album, playlist or Liked songs with one tap. Songs you add later are saved too.' },
      { type: 'improved', text: 'Downloads carry on after you close the app, and wait by themselves when there is no connection.' },
      { type: 'improved', text: 'Offline, the player goes from one saved song to the next, and the covers are there too.' },
    ],
  },
  '1.37.3': {
    title: 'Songs that would not play now play from another copy',
    changes: [
      { type: 'improved', text: 'Songs whose audio file has gone missing now play from another copy of the same recording instead of being skipped.' },
      { type: 'improved', text: 'Downloads of those songs work the same way.' },
      { type: 'fixed', text: 'App Errors lists a streaming failure once, and only when the song could not be played at all; crash reports now say which part of the app they came from.', audience: 'admin' },
    ],
  },
  '1.37.2': {
    title: 'Fixes from the full QA run: a real Page not found, sign-in without leaving the app,…',
    changes: [
      { type: 'fixed', text: 'A mistyped or old link now shows Page not found instead of the sign-in page.' },
      { type: 'fixed', text: 'Signed out, Radio, Flow, VinaX AI and Your Library ask you to sign in right where you are.' },
      { type: 'fixed', text: 'Home, Moods, Charts and Search no longer jump around while they load.' },
      { type: 'fixed', text: 'Keyboard focus shows again on Ideas & bugs, the language button, chips and song cards.' },
    ],
  },
  '1.37.1': {
    title: 'Listen Together: Vibe cam taken out for now',
    changes: [
      { type: 'fixed', text: 'The Vibe cam is no longer in Listen Together while it is reworked.' },
      { type: 'improved', text: 'Rooms, chat, the shared queue and listening in step work as before.' },
    ],
  },
  '1.37.0': {
    title: 'Listen Together: Vibe cam — see each other while you listen',
    changes: [
      { type: 'improved', text: 'Listen Together has a Vibe cam: turn your camera on and everyone in the room sees you vibing.' },
      { type: 'improved', text: 'It is camera only, never the microphone, so all anyone hears is the music.' },
      { type: 'improved', text: 'Flip between front and back camera, and see who is watching you.' },
      { type: 'improved', text: 'Your camera turns off by itself when you leave the room page or the app.' },
    ],
  },
  '1.36.1': {
    title: 'VinaX AI: an easier model picker, a way back to VinaX Music, better 3D scenes',
    changes: [
      { type: 'improved', text: 'VinaX AI\'s sidebar has a VinaX Music button that takes you back to the music app.' },
      { type: 'improved', text: 'Picking a model is easier: search by name, models grouped under headings, and thinking levels right in the picker.' },
      { type: 'improved', text: '3D scenes are now written in plain three.js, so they look better and fail less; older 3D scenes still open.' },
      { type: 'improved', text: 'While VinaX AI writes code beside the chat, the code view follows the newest line until you scroll up.' },
    ],
  },
  '1.36.0': {
    title: 'VinaX AI, rebuilt: a new look, clearer answers and work you can open beside the chat',
    changes: [
      { type: 'new', text: 'VinaX AI has a new look on phone and desktop, with chats, projects, artifacts and tasks in one sidebar.' },
      { type: 'improved', text: 'Replies answer first, in the language you write in; pages, documents, tables and slides open in a side panel with every version.' },
      { type: 'improved', text: 'Download documents, tables and slides as Word, Excel or PowerPoint, and run Python or JavaScript right in the panel.' },
      { type: 'improved', text: 'Your preferences and reply style follow your account, and your music keeps playing while you chat.' },
      { type: 'improved', text: 'VinaX AI settings gain scheduled tasks (vinax-ai.tasks, off by default) and a per-person limit on the searches the model runs itself (limits.toolSearchesPerDay).', audience: 'admin' },
    ],
  },
  '1.35.12': {
    title: 'Faster Users pages and a What\'s new window in the admin console',
    changes: [
      { type: 'new', text: 'The admin console shows a What\'s new window once per release with the changes only admins see, like the app shows its own.', audience: 'admin' },
      { type: 'new', text: 'Users, Top Listeners, At Risk and the outreach lists load in under a second: they add up each device\'s daily summary instead of reading every event again.', audience: 'admin' },
      { type: 'fixed', text: 'The main database keeps only the last 3 days of raw activity (was 8), so it no longer runs out of memory.', audience: 'admin' },
    ],
  },
  '1.35.11': {
    title: 'The VinaX logo animation plays again when the app opens',
    changes: [
      { type: 'improved', text: 'The VinaX neon logo plays again when you open VinaX, on the website and in the Android app, and stays until your first screen is ready.' },
      { type: 'fixed', text: 'Opening VinaX no longer flashes a page of text before your first screen appears.' },
      { type: 'improved', text: 'A release-note line counts as admin-only when it starts with Admin: or Console:, sits under an Admin heading, or names the admin console or dashboard.', audience: 'admin' },
    ],
  },
  '1.35.10': {
    title: 'What\'s New shows only your changes; admin changes go to the console',
    changes: [
      { type: 'new', text: 'What\'s New, Help and Notifications in the app now leave out lines that only admins meet, and a release with only admin changes shows no card.', audience: 'admin' },
      { type: 'new', text: 'Health > App Versions has a "What\'s new in the console" card with the admin-only release notes.', audience: 'admin' },
    ],
  },
  '1.35.9': {
    title: 'Artist radio plays again, pages never get stuck, a bolder Recap',
    changes: [
      { type: 'improved', text: 'Artist stations on the Radio page (Sid Sriram, Allu Arjun, Mahesh Babu and others) play again; before, they failed with an error.' },
      { type: 'fixed', text: 'Going from page to page can no longer leave the old page stuck over the new one, on phones and computers.' },
      { type: 'new', text: 'VinaX Recap has a new look: a bold colour on every screen, your song of the year, your top albums, and Save as playlist.' },
      { type: 'improved', text: 'On computers, Now Playing sits higher on the screen and shows Up next under the player.' },
    ],
  },
  '1.35.8': {
    title: 'Sound comes back after a call with sound settings on',
    changes: [
      { type: 'improved', text: 'After a phone call the song is heard again by itself, also with the equaliser, loudness or other sound settings on (before, the notification said playing but there was no sound until you opened the app).' },
    ],
  },
  '1.35.7': {
    title: 'Songs come back after calls, track your reports, a simpler Home',
    changes: [
      { type: 'new', text: 'Songs start again by themselves after a phone or WhatsApp call, even when the phone holds on to the call for a while (needs the new Android app).' },
      { type: 'fixed', text: 'Ideas & bugs has a My reports tab: see whether each idea or bug you sent was received, seen by the team or done, and read the team\'s reply.' },
      { type: 'improved', text: 'Home shows all its shelves straight away: no "More trending", "Show more for you" or Customise Home to open.' },
      { type: 'fixed', text: 'Now Playing, lyrics and scrolling Home respond faster on phones, and a song you hid no longer comes back as Song of the day.' },
    ],
  },
  '1.35.6': {
    title: 'Search suggestions like JioSaavn',
    changes: [
      { type: 'improved', text: 'As you type, search now shows the top result first, like JioSaavn: the film\'s album for "pushpa 2", the singer for "arijit".' },
      { type: 'improved', text: 'Songs, albums, artists and playlists follow in the order that best fits what you typed.' },
      { type: 'improved', text: 'Playlists now appear in the suggestions, and a tap opens them.' },
    ],
  },
  '1.35.5': {
    title: 'Songs play again by themselves after a phone call',
    changes: [
      { type: 'improved', text: 'Android app: after a phone or WhatsApp call ends, your song now carries on playing by itself, without opening the app.' },
      { type: 'improved', text: 'Play from the notification, lock screen or headphones keeps trying for a few seconds if the phone is still busy with the call.' },
    ],
  },
  '1.35.4': {
    title: 'More models to choose from in VinaX AI',
    changes: [
      { type: 'new', text: '12 new Gemini models to pick in VinaX AI, from the quick Gemini 3 Flash to Gemini 4 Hydrogen.' },
      { type: 'new', text: 'New NVIDIA models: Kimi K3.1 Pro, MiniMax M3.1 Flash, GLM 5.3 Flash, Inkling 2 and more.' },
      { type: 'improved', text: 'Gemini 4 Live joins Live voice.' },
      { type: 'improved', text: 'Read aloud and dictation have one more Gemini model to fall back on.' },
    ],
  },
  '1.35.3': {
    title: 'Picks by VinaX AI now finds new songs for you',
    changes: [
      { type: 'new', text: 'Picks by VinaX AI works again: new songs from your taste show on Home within seconds.' },
    ],
  },
  '1.35.2': {
    title: 'Labels on the player\'s buttons, the next songs on the player, and faster Picks',
    changes: [
      { type: 'improved', text: 'Every button on the full-screen player now has a label under it.' },
      { type: 'improved', text: 'The full-screen player shows the next three songs, with a link to the whole queue.' },
      { type: 'improved', text: 'Picks by VinaX AI answers faster and keeps the picks a slow answer had already written.' },
    ],
  },
  '1.35.1': {
    title: 'Security fixes for the Android app and links',
    changes: [
      { type: 'fixed', text: 'The Android app has a security fix that keeps other websites\' content from posing as VinaX.' },
      { type: 'fixed', text: 'Links in notifications, announcements and shared messages can only open VinaX pages, never another site.' },
    ],
  },
  '1.35.0': {
    title: 'Better search, more new songs, and fixed notifications',
    changes: [
      { type: 'fixed', text: 'Search finds the song you mean, even with spelling slips or split words, and puts the original above covers.' },
      { type: 'new', text: 'The queue plays more songs you have never heard. You can also turn on Picks by VinaX AI for new songs from your taste.' },
      { type: 'fixed', text: 'Flow has a play button and a timeline you can drag, and its controls fit every screen.' },
      { type: 'fixed', text: 'Notifications stay off when you turn them off, and tapping one no longer stops your music.' },
    ],
  },
  '1.34.0': {
    title: 'The Dotted player is now the full-screen player',
    changes: [
      { type: 'improved', text: 'The full-screen player now opens as the Dotted player: your song\'s cover drawn in dots, with a line of dots that dances and lets you seek.' },
      { type: 'improved', text: 'Swipe the Dotted player left or right to change songs.' },
      { type: 'improved', text: 'Prefer the large cover, its video clips and double-tap? Turn off Dotted player in Player tools or Settings, and it stays off.' },
      { type: 'improved', text: 'The help page explains the Dotted player in every app language.' },
    ],
  },
  '1.33.1': {
    title: 'The admin dashboard is easier to find your way around',
    changes: [
      { type: 'improved', text: 'The admin dashboard has one short menu with everything in view. Pages that belong together are tabs on the same screen.', audience: 'admin' },
      { type: 'improved', text: 'The admin dashboard opens with what needs attention and quick actions, then today\'s numbers.', audience: 'admin' },
      { type: 'improved', text: 'Finding people is simpler for admins: search first, filters behind one button, and Last active beside the name.', audience: 'admin' },
      { type: 'improved', text: 'The admin dashboard fits phones better, and feedback can be answered straight from its card.', audience: 'admin' },
    ],
  },
  '1.33.0': {
    title: 'A player drawn in dots, and emails in VinaX green',
    changes: [
      { type: 'new', text: 'New look for the full-screen player: the Dotted player draws the cover in dots, with a line of dots that dances and lets you seek. Turn it on in Player tools or Settings.' },
      { type: 'improved', text: 'Emails from VinaX now use the same emerald green as the app.' },
      { type: 'improved', text: 'Admins who are Owners can write an email to people they choose from the admin dashboard (Notifications, Send Email).', audience: 'admin' },
      { type: 'improved', text: 'The Privacy page now says that VinaX\'s owner may write to you personally, for example to answer feedback. There are still no marketing emails.' },
    ],
  },
  '1.32.0': {
    title: 'A new VinaX: your library beside the music, and a player bar that stays',
    changes: [
      { type: 'improved', text: 'On computers, VinaX now has a sidebar with Your Library, a Now playing panel on the right and a player bar along the bottom that stays while you browse.' },
      { type: 'improved', text: 'Your Library in the sidebar can be filtered and searched, and the sidebar folds down to icons.' },
      { type: 'improved', text: 'The queue and lyrics open from the player bar without leaving the page you are on.' },
      { type: 'new', text: 'Home, Search, Library, playlists, albums, artists, podcasts, Radio, VinaX AI, Settings and sign-in share one new look, dark or light, with VinaX\'s own emerald green.' },
    ],
  },
  '1.31.0': {
    title: 'VinaX goes simple: flat black and white, no glass',
    changes: [
      { type: 'new', text: 'A new simple look: pure black by night, white by day, and one pink from the logo for what is on.' },
      { type: 'improved', text: 'No more glass, blur or moving colours behind the pages: everything is flat, quiet and quick.' },
      { type: 'improved', text: 'One font everywhere, and the start-up screen is just the logo, with no neon animation.' },
      { type: 'improved', text: 'Settings › Appearance: Theme is System, Light or Dark; Glass effect, Background blur and the logo cursor are gone.' },
    ],
  },
  '1.30.2': {
    title: 'Liquid glass, finished: tidier styles, focus that never hides under the bars, and fixes…',
    changes: [
      { type: 'fixed', text: 'Moving through the page with the keyboard never leaves the focused item hidden under the top bar, the dock or the mini player.' },
      { type: 'fixed', text: 'With the largest display size on a small phone, Settings no longer runs off the screen.' },
      { type: 'fixed', text: 'Notices and the Listen Together pill sit above the dock and the mini player.' },
      { type: 'fixed', text: 'VinaX AI fills the whole window again.' },
    ],
  },
  '1.30.1': {
    title: 'Search, Library, album pages and Settings in liquid glass, and themes named Ink and Pearl',
    changes: [
      { type: 'improved', text: 'Search shows its top result on a large glass tile, songs on a glass panel, and artists, albums and playlists as glass tiles in mixed sizes.' },
      { type: 'improved', text: 'Your library\'s shortcuts are glass tiles too, with Liked songs up front.' },
      { type: 'improved', text: 'Album, playlist and song pages have glass buttons and their songs on a glass panel.' },
      { type: 'new', text: 'Settings › Appearance › Theme offers System, Pearl and Ink, and the new theme grows in a circle from the one you pick.' },
    ],
  },
  '1.30.0': {
    title: 'Home is a stage and glass tiles in mixed sizes, and a tile grows into its page',
    changes: [
      { type: 'improved', text: 'Your mix opens Home on a big glass stage, with its cover drifting as you scroll.' },
      { type: 'improved', text: 'Shelves on Home are grids of glass tiles in mixed sizes: one large, one wide and the rest small, in a different shape for each shelf.' },
      { type: 'improved', text: 'Play is always on a tile\'s cover, one tap away.' },
      { type: 'improved', text: 'Open a tile and its cover grows into the album, playlist, artist or song page.' },
    ],
  },
  '1.29.2': {
    title: 'Now Playing grows out of the mini player, with a waveform to scrub and a queue drawer',
    changes: [
      { type: 'improved', text: 'Now Playing opens over the page you were on: the mini player\'s glass and cover grow into it, and shrink back when you close it.' },
      { type: 'improved', text: 'A waveform you can drag to move through the song, the cover with a soft reflection, and lyrics on a glass sheet beside it.' },
      { type: 'improved', text: 'Up next slides up as a drawer: tap a song to play it, swipe it left to take it out.' },
      { type: 'improved', text: 'Drag the player down from its top to close it. Play, like and shuffle change shape when you press them.' },
    ],
  },
  '1.29.1': {
    title: 'A floating glass dock and mini player capsule on every screen, and pages that slide',
    changes: [
      { type: 'improved', text: 'Navigation is a floating glass dock at the bottom of the screen. It shrinks to icons as you scroll and opens again when you scroll back, hover or tap.' },
      { type: 'improved', text: 'The mini player is a floating glass capsule above the dock on phones, tablets and computers. It shows more controls on bigger screens.' },
      { type: 'improved', text: 'The top bar floats as glass once you scroll, with Search, the theme switch and your account. Pages have a back button.' },
      { type: 'improved', text: 'Pages slide in as you move around, and stay still with Reduce motion.' },
    ],
  },
  '1.29.0': {
    title: 'Liquid glass: Ink and Pearl, a background that follows the song, and an accent from the…',
    changes: [
      { type: 'new', text: 'A new look: floating glass over soft colours taken from the song that is playing. They drift slowly and change smoothly with each song.' },
      { type: 'improved', text: 'Two themes: Ink, a deep plum-black, and Pearl, a warm pearl white. The first visit follows your device, and your choice is saved.' },
      { type: 'improved', text: 'Play buttons and highlights take their colour from the song\'s cover, and stay easy to read in both themes. With nothing playing they are coral.' },
      { type: 'new', text: 'New title type, new icons, and springier, smoother motion everywhere.' },
    ],
  },
  '1.28.0': {
    title: 'A new look in blue glass, Flow plays videos again, and a smarter queue and shuffle',
    changes: [
      { type: 'new', text: 'A new look for the whole app: frosted, glossy glass over soft blue light, on phones, tablets and computers, in light and dark.' },
      { type: 'new', text: 'Now Playing has a new player: a dotted equaliser moves with the song, and the seek line and play button are drawn in dots.' },
      { type: 'fixed', text: 'What plays next follows your whole sitting: songs you like and finish lead the way, skips are listened to at once, and the same artist no longer keeps coming round.' },
      { type: 'improved', text: 'Shuffle mixes your whole list, keeps one artist\'s songs apart and plays songs you heard lately later; switching it off puts your list back in order.' },
    ],
  },
  '1.27.2': {
    title: 'Every screen of your VinaX Recap now moves, with its own look on phones and computers',
    changes: [
      { type: 'improved', text: 'Every Recap screen has its own animation: your minutes count up, your first song spins as a record, and your top songs count down to number one.' },
      { type: 'new', text: 'New in the Recap: a 24-hour clock that shows when you listen most, and your top hour.' },
      { type: 'improved', text: 'On a computer the Recap is now a wide stage with the words beside the picture and arrows at the sides.' },
      { type: 'improved', text: 'On a phone the Recap fills the screen, and every screen now fits when you turn the phone on its side.' },
    ],
  },
  '1.27.1': {
    title: 'Your VinaX Recap opens with the covers of your year',
    changes: [
      { type: 'new', text: 'Your Recap opens with the covers of the songs you played most: they fly in, close into a ring around the year, then open into an arc and go by one after another.' },
      { type: 'new', text: 'Scroll or drag to move through the covers yourself; a tap goes on, and Pause holds them still.' },
    ],
  },
  '1.27.0': {
    title: 'Songs picked for you, a Home that leads with your music, and a new look: Paper',
    changes: [
      { type: 'improved', text: 'Autoplay now chooses your next songs for you: it draws on artists, languages and kinds of song you finish and like, and it stops circling the same few songs.' },
      { type: 'new', text: 'Home opens with your own mix and your shelves; charts and albums follow. Your mixes change on every visit, and there is a new shelf: New from artists you play.' },
      { type: 'new', text: 'A new look, Paper: warm charcoal or cream paper, flat ruled panels, serif titles and square-cornered covers, with no glow or glass.' },
      { type: 'improved', text: 'Three more colourways in Settings › Appearance › App style: Indigo, Moss and Rosewood. Aurora and Christmas are still there.' },
    ],
  },
  '1.26.3': {
    title: 'VinaX AI: the free APInex models now show in the model menu',
    changes: [
      { type: 'improved', text: 'The APInex (free) models now show in VinaX AI\'s model menu: GPT-6 Luna, Gemini 4 Hydrogen, DeepSeek V4 Pro, DeepSeek V4.1 Flash, GLM 5.3, Qwen 3.8 Max and five more.' },
      { type: 'fixed', text: 'APInex models that need a paid APInex subscription are no longer listed.' },
    ],
  },
  '1.26.2': {
    title: 'VinaX AI: 23 free models from APInex',
    changes: [
      { type: 'new', text: 'VinaX AI can now use 23 free models from APInex, among them GPT-6 Luna, Gemini 3.1 Pro, Kimi K3, DeepSeek V4 Pro and Qwen 3.8 Max, under APInex (free) in the model menu.' },
    ],
  },
  '1.26.1': {
    title: 'VinaX Music everywhere, Songs A to Z, and a Home that lists the music',
    changes: [
      { type: 'improved', text: 'The site now goes by one name, VinaX Music, in every page title, share card and search result.' },
      { type: 'new', text: 'New Songs, Albums and Artists A to Z pages list every song, film and artist page on the site.' },
      { type: 'new', text: 'Home opens with Trending now, new releases, top films, albums and artists for visitors who are not signed in.' },
      { type: 'improved', text: 'Song pages show where you are (Home › Telugu Songs › film › song) and what is trending now.' },
    ],
  },
  '1.26.0': {
    title: 'A Christmas app style, with fairy lights and falling snow',
    changes: [
      { type: 'new', text: 'New app style: Christmas. A pine-green night (snowy white by day) with cranberry red and candle gold, in Settings › Appearance › App style.' },
      { type: 'improved', text: 'Fairy lights hang along the top of the window and twinkle in turn, and the panels get a frosted edge.' },
      { type: 'improved', text: 'Snow drifts gently over the app in the Christmas style. Settings › Appearance › Snowfall can bring it to every style or turn it off.' },
      { type: 'improved', text: 'Snow and twinkling stay still with Reduce motion, and the snow stays off with Data saver.' },
    ],
  },
  '1.25.0': {
    title: 'A new look that fits every screen, and six app styles to choose from',
    changes: [
      { type: 'improved', text: 'VinaX now arranges itself for your screen: a tab bar on phones, a labelled rail on tablets, a sidebar on computers.' },
      { type: 'improved', text: 'Pick an app style in Settings › Appearance: Aurora, Studio, Analog, Neon, Bloom or Utsav, each in light and dark.' },
      { type: 'improved', text: 'Smoother motion everywhere: sheets you can drag down, springy play and like buttons, a gliding queue and lyrics that follow the song.' },
      { type: 'improved', text: 'Bigger touch targets, clear offline messages, and pages that make room when the side panels open.' },
    ],
  },
  '1.24.1': {
    title: 'VinaX AI: every Claude model but Fable, and maths and code answered more like Claude',
    changes: [
      { type: 'improved', text: 'Claude Opus 5.5, Sonnet 5.5, Opus 5, Sonnet 5, Opus 4.8, 4.7, 4.6 and Sonnet 4.6 join Haiku 5.5 and 4.5 in VinaX AI.' },
      { type: 'improved', text: 'Maths written as \\( \\) and \\[ \\] now shows as proper formulas instead of raw text.' },
      { type: 'improved', text: 'Maths answers show each step, check the result and end with the answer in bold.' },
      { type: 'improved', text: 'Code answers are complete and runnable, with more languages coloured (R, Lua, Scala, PowerShell, LaTeX and more).' },
    ],
  },
  '1.24.0': {
    title: 'VinaX AI works like Claude: artifacts in a side panel, real 3-D scenes, serif replies…',
    changes: [
      { type: 'improved', text: 'Cloudflare models are available again in VinaX AI, along with Create image.' },
      { type: 'improved', text: 'Pages, charts and 3-D scenes open in a redesigned side panel with Preview, Code, Refresh, Full screen and Try fixing.' },
      { type: 'improved', text: '3-D scenes look finished: real lighting and shadows, glowing suns, stars, labels, controls and ready-made planets and models.' },
      { type: 'improved', text: 'Replies read in a serif like Claude\'s, with cleaner spacing, and a reply that never arrived now offers Retry.' },
    ],
  },
  '1.23.6': {
    title: 'VinaX AI gets the Aurora look: calm, clean and easier to read',
    changes: [
      { type: 'improved', text: 'VinaX AI now matches the rest of VinaX: deep black in dark mode and a clean white page in light mode, in place of the warm cream look.' },
      { type: 'improved', text: 'Replies read in the same clear type as the app, with headings and the greeting in the VinaX title font.' },
      { type: 'improved', text: 'The send button wears the VinaX gradient, and the message box glows softly in orange while you type.' },
      { type: 'improved', text: 'The model and Thinking menus open and close smoothly, and "Thinking" folds open and shut instead of jumping.' },
    ],
  },
  '1.23.5': {
    title: 'Aurora reaches sign-in: a glowing welcome and a gradient Sign in button',
    changes: [
      { type: 'improved', text: 'Sign in, Sign up and Forgot password open on the VinaX aurora, with a rounder card that slides gently into place.' },
      { type: 'improved', text: 'Fields glow softly in the VinaX orange while you type, and Sign in wears the VinaX gradient.' },
      { type: 'improved', text: 'The pages visitors see before signing in (charts, languages and more) get the same aurora, headings and gradient Sign in.' },
      { type: 'improved', text: 'auth.css: aurora window (ember/tide radials over ink-950), lit card.' },
    ],
  },
  '1.23.4': {
    title: 'Aurora reaches every other page: sheets that glide in and out, rounder pages everywhere',
    changes: [
      { type: 'improved', text: 'Sheets and dialogs now glide up from the bottom on phones and pop in on computers, and animate away when they close.' },
      { type: 'new', text: 'Album, artist, playlist and song pages, Settings, Listen Together, Radio and Podcasts have the rounder Aurora look and new type.' },
      { type: 'improved', text: 'Switches, the chosen option in Settings and the main buttons in Listen Together wear the VinaX gradient.' },
      { type: 'improved', text: 'Sheet.tsx: AnimatePresence + m.div (backdrop fade, panel = presets.sheet.' },
    ],
  },
  '1.23.3': {
    title: 'Aurora reaches Home, Search and Library: rounder cards, shelves that glide in',
    changes: [
      { type: 'improved', text: 'Home\'s shelves glide up into place as you scroll to them.' },
      { type: 'improved', text: 'Search results and your Library\'s cards arrive one after another instead of all at once.' },
      { type: 'new', text: 'Cards, rows and tiles across Home, Search, Library and Flow have rounder corners and the new type.' },
      { type: 'improved', text: 'Play buttons and the main actions on these pages wear the VinaX orange-to-pink gradient.' },
    ],
  },
  '1.23.2': {
    title: 'Aurora reaches the player: artwork that grows out of the mini player, and a smoother…',
    changes: [
      { type: 'improved', text: 'On phones, the artwork now grows out of the mini player into the full-screen player.' },
      { type: 'improved', text: 'Drag the full player down to close it: it follows your finger\'s speed, and springs back if you let go early.' },
      { type: 'improved', text: 'The full player, the queue and lyrics have rounder artwork and rows, and Play wears the VinaX gradient.' },
      { type: 'improved', text: 'The blurred background behind the player holds still, saving battery and keeping scrolling smooth.' },
    ],
  },
  '1.23.1': {
    title: 'Aurora reaches the app frame: a floating tab bar, rounder panels and a new player bar',
    changes: [
      { type: 'improved', text: 'On phones the tab bar floats as a glass capsule, and a lit pill slides to the tab you pick.' },
      { type: 'improved', text: 'The mini player is a matching capsule with a play button and progress line in the VinaX colours.' },
      { type: 'improved', text: 'Panels, the library and the Now playing panel have rounder corners and softer lit edges.' },
      { type: 'improved', text: 'Play, Sign in and your profile picture wear the VinaX orange-to-pink gradient.' },
    ],
  },
  '1.23.0': {
    title: 'A new look begins: Aurora, with new type, deeper blacks and smoother motion',
    changes: [
      { type: 'new', text: 'VinaX starts its new look, Aurora: deep OLED black lit by a soft glow in the colour of the song you are playing.' },
      { type: 'new', text: 'New type: titles in Outfit and everything you read in DM Sans, with steady-width numbers for times and counts.' },
      { type: 'improved', text: 'Light mode is redesigned as the same aurora on a clean, near-white window, replacing the meadow.' },
      { type: 'improved', text: 'Rounder cards, artwork and panels, and buttons that wear the VinaX orange-to-pink gradient.' },
    ],
  },
  '1.22.1': {
    title: 'VinaX AI Settings scrolls again',
    changes: [
      { type: 'improved', text: 'VinaX AI Settings pages scroll with the mouse wheel and touch again; long pages like Capabilities were stuck at the top.' },
    ],
  },
  '1.22.0': {
    title: 'VinaX AI gets Skills and a new Settings page, your Recap 2026, and only models that answer',
    changes: [
      { type: 'improved', text: 'Your VinaX Recap 2026 is here: your top songs, artists, languages and listening habits of the year.' },
      { type: 'new', text: 'VinaX AI skills: reports, slides, spreadsheets, code reviews and more, your own, or added from GitHub.' },
      { type: 'improved', text: 'VinaX AI settings is now a full page: General, Account, Privacy, Capabilities, Connectors and Voice.' },
      { type: 'new', text: 'VinaX AI\'s model list was tested again: models that didn\'t answer are gone, and nine that work were added.' },
    ],
  },
  '1.21.10': {
    title: 'Connectors read large answers, and a failed call says why',
    changes: [
      { type: 'improved', text: 'Tested live with DeepWiki: its read_wiki_contents on facebook/react answers with megabytes, past the 400 KB VinaX read, so the call failed as "The connector did not answer." Answers up to 6 MB are now read and the model still gets only…' },
    ],
  },
  '1.21.9': {
    title: 'VinaX AI connectors on the page, and three models approved after today\'s live check',
    changes: [
      { type: 'new', text: 'The + menu lists the connectors as switches (VinaX Music, Web, the listener\'s own MCP servers) with Manage connectors…; Settings → Connectors shows the built-in switches, each custom server with Refresh / Disable / Remove, and Add custom…' },
    ],
  },
  '1.21.8': {
    title: 'Account sync downloads your synced copy only when it has changed',
    changes: [
      { type: 'improved', text: 'Signed-in sync now downloads your library and settings only when another device has changed them.' },
    ],
  },
  '1.21.7': {
    title: 'Song pages name the right singer and keep films with a year in their name',
    changes: [
      { type: 'fixed', text: 'Song pages no longer say a music director sang a song when the catalogue has no singer credit.' },
      { type: 'improved', text: 'Song descriptions in search results name the credited singers, not the composer or lyricist.' },
      { type: 'improved', text: 'Song titles keep films whose name has a year in it, like "1942: A Love Story" or "2018".' },
      { type: 'fixed', text: 'The Top Songs page no longer links to mood pages that do not exist.' },
    ],
  },
  '1.21.6': {
    title: 'Google SEO for album, artist and mood pages, image sitemap and cleaner tags',
    changes: [
      { type: 'improved', text: 'Album pages: Album details list, FAQs (how many songs, who composed, who sang, release date) with FAQPage JSON-LD, and the track list, language and SoundtrackAlbum type in the MusicAlbum JSON-LD.' },
      { type: 'improved', text: 'Artist pages: FAQs (top songs, albums and movies, languages) with FAQPage JSON-LD; top songs, albums and a description in the MusicGroup JSON-LD.' },
      { type: 'improved', text: 'Mood pages: "Telugu Romantic Songs 2026 - Best Telugu Romantic Hits" titles in the app and the static page, a share image, and no more "no login" claim (also gone from playlist descriptions).' },
      { type: 'improved', text: 'entity-pages.xml lists each page\'s cover art (Google image sitemap).' },
    ],
  },
  '1.21.5': {
    title: 'Song titles name the singer, not a playlist-style album',
    changes: [
      { type: 'fixed', text: 'A compilation album ("World Music Day 2026", "Wedding Love Songs", "Romance Trending Now") is no longer named as a song\'s film; the title names the singer and language instead.' },
      { type: 'improved', text: 'Descriptions list at most three singers ("A, B, C and more") instead of being cut off mid-list.' },
      { type: 'improved', text: 'When a description\'s opening sentences run long, "Listen to … online." is dropped before anything is cut.' },
    ],
  },
  '1.21.4': {
    title: 'Song, album and chart pages worded for search',
    changes: [
      { type: 'improved', text: 'Song titles: "Raavana - Song by Divya Kumar | Jai Lava Kusa | VinaX".' },
      { type: 'improved', text: 'Song descriptions: "Raavana is a Telugu language song and is sung by Divya Kumar. Raavana, from the album Jai Lava Kusa, was released in the year 2017. The duration of the song is 4:18.".' },
      { type: 'improved', text: 'Song pages: the same paragraph, a Track details list (Song, Movie, Singer, Music, Lyrics, Duration), FAQs with FAQPage JSON-LD, and composer and lyricist in the JSON-LD.' },
      { type: 'improved', text: 'Album and artist descriptions use whole sentences within 160 characters; overlong names are cut to fit 70.' },
    ],
  },
  '1.21.3': {
    title: 'VinaX AI menus fit every screen, a professional Settings page, and High contrast fixed',
    changes: [
      { type: 'fixed', text: 'On a phone, VinaX AI\'s model list and Thinking levels open as a sheet from the bottom of the screen, fully visible and easy to scroll, with the page dimmed behind.' },
      { type: 'fixed', text: 'On a new chat the model and Thinking menus no longer open off the top of the screen or under the header, on phones or computers.' },
      { type: 'fixed', text: 'On a phone the Thinking button is a clear icon again instead of a squeezed sliver.' },
      { type: 'fixed', text: 'Settings is laid out like the rest of the app: the section list sits beside the page title, the section you are in is clearly marked, and each section is a clean card with one consistent button style.' },
    ],
  },
  '1.21.2': {
    title: 'Dark mode wears the VinaX logo colours',
    changes: [
      { type: 'improved', text: 'Dark mode\'s green is gone: accents, switches, progress, the chosen chip and the playing song are now the VinaX logo\'s orange.' },
      { type: 'improved', text: 'Play buttons, the big play in the full player, Start listening and the Free forever badge wear the logo\'s orange-to-pink gradient in dark mode too.' },
      { type: 'improved', text: 'Liked songs in your library and the theme previews in Settings use the logo colours.' },
    ],
  },
  '1.21.1': {
    title: 'Faster on phones, fixed for iPhone, and VinaX AI in glass',
    changes: [
      { type: 'fixed', text: 'Switching between Home, Search, Flow, Library and VinaX AI on a phone is instant now: the page shows the moment you tap, with no waiting for an animation.' },
      { type: 'fixed', text: 'The app no longer lags: the background behind the glass is now still, so scrolling and the player stay smooth on computers and phones.' },
      { type: 'fixed', text: 'iPhone: tapping a search box or any field no longer zooms the page in, and text no longer grows when the phone turns sideways.' },
      { type: 'fixed', text: 'iPhone: Home\'s top bar fits the screen again, with the language button as a globe so your profile picture is always reachable.' },
    ],
  },
  '1.21.0': {
    title: 'A new light mode: liquid glass over a meadow in the VinaX colours',
    changes: [
      { type: 'improved', text: 'Light mode is redesigned: the app floats as clear liquid glass panels over a soft, hazy meadow.' },
      { type: 'improved', text: 'The meadow wears the VinaX logo\'s orange and pink, and turns the colour of the song that is playing, fading smoothly between songs.' },
      { type: 'improved', text: 'Play buttons, Start listening and the big play in the full player wear the logo\'s orange-to-pink gradient; accents and links are the logo\'s orange.' },
      { type: 'improved', text: 'On phones the tab bar floats as a rounded glass bar with a lit pill under the current tab, and the mini player is a matching glass capsule above it.' },
    ],
  },
  '1.20.1': {
    title: 'Autoplay keeps playing, the player bar is plain black, every artist song and full credits',
    changes: [
      { type: 'fixed', text: 'Autoplay no longer stops when you have played every similar song lately: it looks further (the artist\'s songs, popular songs in your language) and never plays two versions of one song.' },
      { type: 'improved', text: 'The player bar is plain black, and pages end above it instead of being cut off under it.' },
      { type: 'improved', text: 'Artist pages show 5 popular songs, See more shows 10, and See all songs lists every song by the artist, sorted by Popular, Newest or A–Z.' },
      { type: 'improved', text: 'Credits now list Singers, Music, Lyrics and Starring, then the film, label, year and copyright, each name opening the artist.' },
    ],
  },
  '1.20.0': {
    title: 'The queue is rebuilt: Next in queue, Next from, Autoplay',
    changes: [
      { type: 'improved', text: 'The Queue page now reads Now playing, Next in queue, Next from and Autoplay, with shuffle, repeat and an Autoplay switch, plus a Recently played tab.' },
      { type: 'new', text: 'Songs you add with Add to queue play right after the current song, in the order you added them, and stay when you start another album or playlist.' },
      { type: 'new', text: 'When your album, playlist or song ends, Autoplay plays similar songs; Clear queue empties only the songs you added.' },
      { type: 'improved', text: 'Play next, Tune this queue, Build a queue, Smart Queue, Refresh up next and Keep this song are gone.' },
    ],
  },
  '1.19.2': {
    title: 'Spatial audio and Dolby Atmos in Sound, Sound in the Playback sheet, and owner alerts…',
    changes: [
      { type: 'improved', text: 'The Playback sheet on Now Playing now has the Sound settings: equalizer, balance, mono and loudness.' },
      { type: 'new', text: 'New Spatial audio switch places songs around you on headphones, shown only on devices with spatial audio.' },
      { type: 'improved', text: 'Phones with Dolby Atmos get a Dolby Atmos row that opens the phone\'s own Dolby settings.' },
      { type: 'improved', text: 'Owner alerts in the Android app open the console in the browser instead of inside the app.', audience: 'admin' },
    ],
  },
  '1.19.1': {
    title: 'The Android app keeps clear of the status bar and the gesture bar',
    changes: [
      { type: 'fixed', text: 'On Android the top bar no longer sits under the status bar, and the tab bar and mini player no longer hide under the gesture bar at the bottom.' },
      { type: 'improved', text: 'The status bar\'s icons follow the app\'s look: white over the dark look, dark over the light one.' },
    ],
  },
  '1.19.0': {
    title: 'VinaX Music: songs play to the end, Flow picks video quality, smarter queues, faster…',
    changes: [
      { type: 'improved', text: 'The app is called VinaX Music beside its mark, in the window bar and at the top of Home on a phone.' },
      { type: 'improved', text: 'Songs play to their last second: crossfade is off unless you turn it on (with it on, every song handed over five seconds early).' },
      { type: 'improved', text: 'Flow shows the video quality (540p, 1080p, 4K…) on its rail and lets you pick one; Auto chooses for your screen and your choice sticks for every video.' },
      { type: 'new', text: 'Up Next follows your Discovery setting (Familiar leans on your own music, Discover on new music), lifts new releases, and orders each stretch so the energy rises and falls instead of lurching; Shuffle keeps one artist\'s songs apart.' },
    ],
  },
  '1.18.2': {
    title: 'A theme picker with previews, a cross-fade between light and dark, and softer motion…',
    changes: [
      { type: 'new', text: 'Settings → Appearance shows the theme as three small pictures of the app (System, Light, Dark); pick one and the whole window fades to the new look instead of snapping.' },
      { type: 'improved', text: 'Shelves on Home and the browse pages bring their cards in one after another, and artwork lifts a touch under the pointer.' },
      { type: 'improved', text: 'The Lyrics card beside the player is now the song\'s colour as a gradient, readable in both looks.' },
      { type: 'improved', text: 'On a phone the mini player rises in with the first song and the chosen tab\'s icon gives a small bounce.' },
    ],
  },
  '1.18.1': {
    title: 'VinaX AI: Claude answers again after long thinking, and 3D scenes get real models,…',
    changes: [
      { type: 'improved', text: 'When Claude spends its whole reply thinking, VinaX AI now says so and asks it again straight away, instead of "didn\'t send an answer".' },
      { type: 'improved', text: '3D visuals use the latest three.js with real lighting and reflections, animated people and animals, textures and an HDR sky.' },
      { type: 'improved', text: 'Every visual now comes with on-screen labels and controls and a short "What you\'re seeing" walkthrough under it.' },
      { type: 'improved', text: 'Claude Haiku 5.5 has twice the room for long pages and apps.' },
    ],
  },
  '1.18.0': {
    title: 'VinaX AI works more like Claude: Research, a Chats page, shortcuts and more',
    changes: [
      { type: 'improved', text: 'Research in the + menu runs several web searches at once and answers with a report that cites its sources.' },
      { type: 'new', text: 'Your recent chats sit under the greeting, and the new Chats page lets you pick several chats and delete them together.' },
      { type: 'improved', text: 'Select any part of a reply and tap Ask about this; keyboard shortcuts (Cmd or Ctrl + /) and Copy as CSV on tables.' },
      { type: 'new', text: 'Settings add a reply language, a chat font, larger text, a notification when a reply finishes, and Import and Export for memory.' },
    ],
  },
  '1.17.3': {
    title: 'VinaX keeps working all day: the app now talks to its own server',
    changes: [
      { type: 'improved', text: 'No more "can\'t reach the server" late in the day: songs, search, sign-in and VinaX AI now run on VinaX\'s own server, with no daily limit.' },
      { type: 'fixed', text: 'Long VinaX AI replies no longer stop half way.' },
      { type: 'new', text: 'If the new server is ever unreachable, the app quietly switches back to the old one.' },
    ],
  },
  '1.17.2': {
    title: 'VinaX in Kannada and Malayalam, and videos open in Flow',
    changes: [
      { type: 'improved', text: 'VinaX now speaks Kannada and Malayalam too: pick them in Settings, App language.' },
      { type: 'improved', text: 'Videos open in Flow, so every music video plays in one place; old video links still work.' },
      { type: 'improved', text: 'Help, the FAQ and the guided tours are in Kannada and Malayalam as well.' },
    ],
  },
  '1.17.1': {
    title: 'VinaX in Telugu, Hindi and Tamil: the player, Search, sign-in and Help',
    changes: [
      { type: 'improved', text: 'The player, Now Playing, Search, the welcome screens and sign-in now follow your app language.' },
      { type: 'improved', text: 'Help guides, the FAQ and the guided tours are now in Telugu, Hindi and Tamil too.' },
      { type: 'new', text: 'Messages like "Added to queue" and empty pages now show in your language.' },
    ],
  },
  '1.17.0': {
    title: 'Real crossfade, offline saves on the web, cast from Android, even volume and more',
    changes: [
      { type: 'improved', text: 'Crossfade now overlaps songs for the length you pick, even with the screen off.' },
      { type: 'improved', text: 'Save songs for offline in the web app and on iPhone or iPad from the Home Screen.' },
      { type: 'improved', text: 'Cast to a TV from the Android app, and Karaoke can take the vocals out.' },
      { type: 'improved', text: 'Normalize volume levels every song to the same loudness, and VinaX links open straight in the app.' },
    ],
  },
  '1.16.2': {
    title: 'Disco lights: flash the phone\'s flashlight on the beat',
    changes: [
      { type: 'new', text: 'New flashlight button on the disco lights screen (and a switch in Adjust): your phone\'s flashlight flashes with the beat, never more than three times a second.' },
      { type: 'improved', text: 'Works in the Android app, in Chrome on Android and in Safari on recent iPhones.' },
      { type: 'improved', text: 'In the Android app the screen goes to full brightness while the lights are open, and the status and navigation bars really hide when you tap the lights; both come back when you leave.' },
    ],
  },
  '1.16.1': {
    title: 'Brighter, full-screen RGB disco lights',
    changes: [
      { type: 'improved', text: 'Wash now fills the whole screen in full-strength colour, with two more colours drifting across it, and glows brighter on the beat.' },
      { type: 'new', text: 'New RGB colours: pure red, green and blue, like an RGB light strip. Neon is now electric magenta, cyan, green and blue.' },
      { type: 'improved', text: 'Brightness goes up to 150%.' },
      { type: 'improved', text: 'Tap the lights to hide the controls and the phone\'s status and navigation bars, so the lights fill the whole screen; tap again to bring them back.' },
    ],
  },
  '1.16.0': {
    title: 'Disco lights that follow the beat #minor',
    changes: [
      { type: 'improved', text: 'Disco lights: open the ⋯ menu in the full-screen player and the screen becomes a light show that pulses on the song\'s beat, showing its tempo.' },
      { type: 'improved', text: 'Adjust the style (Party, Spotlights, Lasers, Wash), the colours (from the song\'s cover, Rainbow, Neon, Warm, Cool), brightness, beat sensitivity and motion speed.' },
      { type: 'improved', text: 'Flash on strong beats is off until you turn it on, never flashes more than three times a second, and stays off with reduced motion.' },
      { type: 'improved', text: 'On an iPhone in Safari or while casting, the lights keep a steady rhythm; Tap the beat matches it to the song.' },
    ],
  },
  '1.15.2': {
    title: 'Charts shows the top charts in your languages, the app has Light, Dark and System…',
    changes: [
      { type: 'improved', text: 'Charts opens on Top Charts: the real chart playlists (Most Searched, Most Streamed Love Songs, Trending Today and the decade charts) in a grid, for your languages or any language you pick.' },
      { type: 'improved', text: 'Under the charts, Trending Today\'s songs are ranked in order, and a tap plays from that place in the chart.' },
      { type: 'improved', text: 'The Charts lists and the Home pick that were empty now load: the catalogue only answers up to 24 items at a time, and VinaX asked for 50.' },
      { type: 'improved', text: 'Settings > Appearance > Theme brings back Light and Dark, and System follows your phone or computer; VinaX AI\'s settings have the same choice.' },
    ],
  },
  '1.15.1': {
    title: 'Owner console rebuilt as a clean pro admin: flat dark and light panels, one blue accent,…',
    changes: [
      { type: 'improved', text: 'css/theme.css is the only sheet with colours (dark in :root, light in html.light, always-dark phone-preview inks); glass.css and the aurora background are gone; Figtree from the app.' },
      { type: 'improved', text: 'console.css rewritten: 240px sidebar, 52px top bar, a page header (title, description, ctx.actions slot), dense tables, tight corners.', audience: 'admin' },
      { type: 'improved', text: 'Theme and time zone live in the profile menu; auto-refresh in a menu beside Refresh.' },
      { type: 'improved', text: 'Charts get a hover crosshair and one tooltip (arrow keys when focused); donuts show the total; dataviz palette validated per theme.' },
    ],
  },
  '1.15.0': {
    title: 'A new look for VinaX: black and green, with your library, the page and Now playing side…',
    changes: [
      { type: 'improved', text: 'VinaX is now black and green: a true-black window, dark panels, white text and one green for play, the playing song and everything that is switched on.' },
      { type: 'improved', text: 'On a computer the top bar has Home, a big search pill and Radio, Flow and VinaX AI; Your Library is its own panel on the left, with filters, a search and a Recents or A to Z sort.' },
      { type: 'improved', text: 'Wide screens show a Now playing panel on the right with the cover, a lyrics card and what plays next; the queue button opens the queue right there, and a switch hides the panel.' },
      { type: 'improved', text: 'The player bar sits under the panels with a white play button, a thin seek bar that turns green on hover, and a plus that turns into a green tick when a song is liked.' },
    ],
  },
  '1.14.7': {
    title: 'VinaX AI settings, projects, artifacts gallery and dialogs get the Claude look too',
    changes: [
      { type: 'improved', text: 'Settings has text tabs, outlined fields and quiet sentence-case section names.' },
      { type: 'improved', text: 'Projects and the Artifacts gallery use the same warm cards, with neutral previews and a dark selected filter.' },
      { type: 'improved', text: 'Dialogs and the settings sheet dim the page with a warm shade instead of a purple one.' },
      { type: 'improved', text: 'Delete buttons in confirm dialogs are red again, with readable text in light mode.' },
    ],
  },
  '1.14.6': {
    title: 'Your added songs play next, and shuffle shows the real order',
    changes: [
      { type: 'new', text: 'Songs you add to the queue now play right after the current song, in the order you added them, before the rest of the album or playlist.' },
      { type: 'improved', text: 'Shuffle now reorders the queue you see, so Up next always shows what plays next and Back goes to the song before; turning it off puts the list back in order.' },
      { type: 'new', text: 'The Queue page is split into Next in queue, Next from (the album, playlist or page you started) and Autoplay, with Clear queue for the songs you added.' },
      { type: 'improved', text: 'Playing from now names what you actually started, such as a playlist, Liked songs or a search, instead of the song\'s album.' },
    ],
  },
  '1.14.5': {
    title: 'Flow opens on new music videos every time, only in your languages',
    changes: [
      { type: 'fixed', text: 'Fixed: Flow no longer shows the same videos every time you open it; each visit starts somewhere new in your languages\' videos.' },
      { type: 'fixed', text: 'Fixed: Flow only shows videos in the languages you picked.' },
      { type: 'new', text: 'Videos you already watched in Flow come back only when there is nothing new left.' },
      { type: 'improved', text: 'When videos can\'t load, Flow says so and offers Try again, instead of saying there are no videos.' },
    ],
  },
  '1.14.4': {
    title: 'Flow plays music videos like reels, and Home and Up Next bring new songs',
    changes: [
      { type: 'improved', text: 'Flow now plays music videos, one per screen, like reels: swipe up for the next one, and it moves on by itself when a clip ends.' },
      { type: 'improved', text: 'Flow is in the sidebar on a computer and in the bottom bar on Android.' },
      { type: 'fixed', text: 'Fixed: Up Next no longer keeps coming back to the same songs; when the similar songs run out it looks further for music you haven\'t heard.' },
      { type: 'fixed', text: 'Fixed: Home\'s Trending, New releases, Popular and your Daily mix no longer show the same songs every time you open the app.' },
    ],
  },
  '1.14.3': {
    title: 'Every choice button in Settings works on a computer again, and slides to what you pick',
    changes: [
      { type: 'fixed', text: 'Fixed: on a computer, the choice buttons in Settings (Basic/All, Theme, App language, Display size, Crossfade, Audio quality, Lyrics size and the rest) did nothing when clicked.' },
      { type: 'new', text: 'Improved: the chosen option now sits on a solid accent pill that slides to your new pick, with clearer hover and press feedback.' },
    ],
  },
  '1.14.2': {
    title: 'Settings links from the profile menu land on their section, and the Admin link is gone',
    changes: [
      { type: 'improved', text: 'Picking a Settings section from the profile menu while already on Settings.' },
      { type: 'improved', text: 'On a desktop window too narrow for the label and a wide control side by.' },
      { type: 'fixed', text: 'The profile menu no longer has the Admin section or the Admin dashboard.', audience: 'admin' },
    ],
  },
  '1.14.1': {
    title: 'Listen Together shows new messages, and the chat is in the player too',
    changes: [
      { type: 'new', text: 'The Listen Together pill counts new chat messages (1, 2, 3…) until you open the chat.' },
      { type: 'improved', text: 'The player\'s Together tab shows the same count, and has the room\'s chat right there.' },
      { type: 'fixed', text: 'On the player screen the pill steps aside, so it no longer covers the chat.' },
    ],
  },
  '1.14.0': {
    title: 'Listen Together works like a jam, and tells you when a phone is out of step',
    changes: [
      { type: 'new', text: 'Everyone adds songs straight into one shared queue, with their name on each song, and can take out what they added.' },
      { type: 'improved', text: 'Guests can play, pause and skip for everyone; the host can keep playback to itself, or remove someone.' },
      { type: 'improved', text: 'A sync check on each guest\'s phone shows how far it is from the host, with Resync to snap back in step.' },
      { type: 'improved', text: 'The room says whose VinaX is out of date, and Fine-tune now reaches 2 seconds for slow speakers.' },
    ],
    tour: 'listen-together',
  },
  '1.13.28': {
    title: 'The Admin button is gone from the top bar',
    changes: [
      { type: 'fixed', text: 'Admins no longer see an Admin button in the app\'s top bar; the admin dashboard is still one click away under "Admin dashboard" in the profile menu.', audience: 'admin' },
    ],
  },
  '1.13.27': {
    title: 'An easier admin dashboard, one click from the app',
    changes: [
      { type: 'improved', text: 'The admin dashboard has eight clear sections instead of ten, and a Quick actions card for the jobs you do most.', audience: 'admin' },
      { type: 'improved', text: 'The admin dashboard now uses the VinaX colours.', audience: 'admin' },
      { type: 'improved', text: 'Admins get an Admin button in the app\'s top bar and an "Admin dashboard" link in the profile menu.', audience: 'admin' },
      { type: 'improved', text: 'Song reactions are fully removed, including the Song Reactions page.' },
    ],
  },
  '1.13.26': {
    title: 'VinaX AI makes playlists you can play',
    changes: [
      { type: 'improved', text: 'Ask VinaX AI for a playlist and it answers with a playlist card you can play or save to your library.' },
      { type: 'new', text: 'The VinaX AI sidebar shows the VinaX logo, a clear New chat button and a "Back to music" link.' },
    ],
  },
  '1.13.25': {
    title: 'A new look for VinaX and a simpler way around',
    changes: [
      { type: 'new', text: 'VinaX has one new look, in the colours of its icon: deep plum, amber and pink, in dark, light and black.' },
      { type: 'new', text: 'Home opens on the music: your languages, Jump back in, Trending now, then charts, new albums and radio.' },
      { type: 'improved', text: 'A shorter sidebar (Home, Discover, Radio, VinaX AI), a search field in the top bar, and on phones the tabs Home, Search, Library and VinaX AI.' },
      { type: 'improved', text: 'Badges, streaks, weekly goals, the quiz, the year recap and song reactions are gone.' },
    ],
  },
  '1.13.24': {
    title: 'Festival themes are gone: VinaX keeps your own look all year',
    changes: [
      { type: 'improved', text: 'The 43 festival looks are gone, along with the greeting card, the fireworks and confetti, and the festival sounds. VinaX keeps the app style, theme and accent you chose, every day of the year.' },
      { type: 'improved', text: 'The Festivals page and its countdown are gone from Explore and the menu. Old links to it open Explore.' },
      { type: 'improved', text: 'Home is the same on every date: the festival strip, the upcoming-festival card and the festival songs shelf are gone, and your recommendations do not lean toward festival music on those days.' },
      { type: 'improved', text: 'Settings › Appearance loses its six festival rows, and Help loses the Festival themes tour.' },
    ],
  },
  '1.13.23': {
    title: 'Sign-in pages match the rest of VinaX, with a clear main button',
    changes: [
      { type: 'fixed', text: 'On the sign-in, create account and new-password pages, the main button is now in your accent colour, like every other main button in the app. Before you fill in the form it\'s a softer version of it, instead of a flat grey bar that looked…' },
      { type: 'improved', text: 'Fields show the same focus ring as the rest of the app, and errors use the same red.' },
      { type: 'improved', text: 'The sign-in pages and the pages visitors see before signing in follow your theme, app style and festival look like everything else.' },
      { type: 'improved', text: 'auth.css (/login, /signup, /forgot-password):.' },
    ],
  },
  '1.13.22': {
    title: 'Tap play, sign in with your email, and the song plays',
    changes: [
      { type: 'improved', text: 'Tapped play or like before signing in, then chose "Sign in with email" or "Create an account"? Once you\'re signed in you land back on the page and the song plays (or the like is saved), the same as signing in with Google there.' },
    ],
  },
  '1.13.21': {
    title: 'Live voice fits every phone, and VinaX AI follows your theme and festivals',
    changes: [
      { type: 'improved', text: 'Live voice on a phone: the microphone, camera, screen, photo, captions and End buttons all fit on screen (on smaller phones the first and last were cut off).' },
      { type: 'improved', text: 'VinaX AI\'s menus, panels and shadows now match the rest of the app in every theme, app style and festival.' },
      { type: 'improved', text: 'The End button on the Live voice bar uses the same red as everywhere else.' },
      { type: 'improved', text: 'vinaxai.css reads the design system v2 tokens. --vx-ai-ease is now --ease-standard, --vx-ai-lift and --vx-ai-lift-sm are --elev-3 and --elev-2 (the light-theme overrides are gone; the tokens carry them), timings are --dur-*, pills are…' },
    ],
  },
  '1.13.20': {
    title: 'Festivals now repaint the whole app: every colour, the player and the VinaX mark',
    changes: [
      { type: 'improved', text: 'During a festival, all of VinaX takes on its colours: backgrounds, cards, text, the sidebar and the tab bar, in both dark and light, for all 43 festivals.' },
      { type: 'improved', text: 'Page titles shine in the festival\'s two colours, and the VinaX mark wears the day\'s emblem (a diya for Diwali, a tree for Christmas, a crescent for Eid…).' },
      { type: 'improved', text: 'The progress line in the player runs in the festival\'s colours.' },
      { type: 'improved', text: 'It\'s ready from the very first moment the app opens, without flashing the everyday colours first.' },
    ],
  },
  '1.13.19': {
    title: 'Charts opens on the music, Discover shows every tile in full, and Settings menus match',
    changes: [
      { type: 'fixed', text: 'Charts no longer starts with an empty "Public charts" box: it opens straight on the popular list, still labelled as the catalogue\'s list, not a chart.' },
      { type: 'improved', text: 'Charts rows read like the rest of the app: the song, then the artists and the film, without repeats.' },
      { type: 'new', text: 'Discover and Search: every browse tile shows its full name and description ("New Releases · Fresh albums and songs" instead of "New Relea…").' },
      { type: 'improved', text: 'Settings: the drop-down menus (Festival look, Preview a festival and others) are rounded like the other controls, with their own arrow.' },
    ],
  },
  '1.13.18': {
    title: 'Song lists say each thing once, and artists without a photo get their initials',
    changes: [
      { type: 'improved', text: 'Song lists are cleaner: the title, then the artists, then the film or album, without the same name repeated two or three times.' },
      { type: 'improved', text: '"Song (From "Film")" now shows as the song, with the film beside it.' },
      { type: 'improved', text: 'Artist pages: the line under the name reads "Singer · 9.5M listeners · 109.4M followers" instead of repeating "Artist" and a raw listener count.' },
      { type: 'improved', text: 'Artists without a photo show their initials on a colour of their own instead of a placeholder.' },
    ],
  },
  '1.13.17': {
    title: 'The player moves with your music: covers ease in, buttons spring, rows arrive in turn',
    changes: [
      { type: 'new', text: 'When the song changes, the new cover eases into Now Playing.' },
      { type: 'improved', text: 'Play and pause swap with a small spring, in Now Playing, the player bar and the mini player.' },
      { type: 'new', text: 'Switching between Up next, Lyrics, Credits and Together fades the new panel in.' },
      { type: 'new', text: 'Up next and your Queue fill in one row after another, and a song you add slides into place.' },
    ],
  },
  '1.13.16': {
    title: 'Pages glide into place, and your song\'s artwork grows into Now Playing',
    changes: [
      { type: 'improved', text: 'Moving between pages is now one smooth motion: the page you leave fades, and the next one arrives in your app style\'s own way.' },
      { type: 'improved', text: 'Tap the player and the song\'s artwork grows into Now Playing, and shrinks back when you return.' },
      { type: 'new', text: 'A new song slides into the player bar; buttons and menu items give a gentle springy press.' },
      { type: 'improved', text: 'The button for your current page and tab settles into place when you switch.' },
    ],
  },
  '1.13.15': {
    title: 'Sign in with your email and a password, not only Google',
    changes: [
      { type: 'improved', text: 'Create a VinaX account with just your email address: we email you a 6-digit code and you choose a password.' },
      { type: 'improved', text: 'Signed up with Google? Set a password in Settings › Account › Password, then sign in with your email and password too.' },
      { type: 'new', text: 'Forgot your password? Tap "Forgot password?" on the sign-in screen and we email you a code to set a new one.' },
      { type: 'improved', text: 'Sign-in alert emails now say how to change your password if a sign-in wasn\'t you.' },
    ],
  },
  '1.13.14': {
    title: 'VinaX AI has Claude Haiku 4.5 next to Claude Haiku 5.5',
    changes: [
      { type: 'improved', text: 'The Claude group in the model menu now has Claude Haiku 5.5 and Claude Haiku 4.5.' },
      { type: 'improved', text: 'Claude Haiku 4.5 thinks as hard as the Thinking menu asks: no thinking at Fast, longer thinking at Standard, Extended and Maximum.' },
      { type: 'improved', text: 'Claude stays open to the owner\'s account only.' },
    ],
  },
  '1.13.13': {
    title: 'VinaX AI no longer has Cowork',
    changes: [
      { type: 'fixed', text: 'Cowork is gone from VinaX AI: no Cowork page and no Cowork link in the sidebar.' },
      { type: 'fixed', text: 'Claude Haiku 5.5 stays in the model menu for the owner\'s account.' },
    ],
  },
  '1.13.12': {
    title: 'The console shows a paused VinaX AI model that passed its daily check as Back',
    changes: [
      { type: 'improved', text: 'Health → VinaX AI\'s "Switched on" column marks a paused model whose.' },
    ],
  },
  '1.13.11': {
    title: 'VinaX AI\'s paused models show as Paused in the console, and you can test them',
    changes: [
      { type: 'improved', text: 'The console\'s Health → VinaX AI table now marks the approved models that failed the live check as "Paused", instead of a plain "Off".', audience: 'admin' },
      { type: 'improved', text: 'Its Test button works on them, so you can see when one answers again before switching it back on.' },
    ],
  },
  '1.13.10': {
    title: 'VinaX AI starts answering in about a second',
    changes: [
      { type: 'improved', text: 'Auto now reaches a model that answers at once (Nemotron 3.5 Bolt) when the first choice is busy, instead of one that thinks for 8-10 seconds first.' },
      { type: 'new', text: 'New chats and every message start the model sooner: less waiting on the database before the reply begins.' },
      { type: 'improved', text: 'Hard questions still go to the models that think longer, with their thinking shown as it happens.' },
    ],
  },
  '1.13.9': {
    title: 'VinaX AI has Claude models in the model menu',
    changes: [
      { type: 'new', text: 'The model menu has a new Claude group: Claude Opus 5.5, Sonnet 5.5, Haiku 5.5 and Fable 5.2.' },
      { type: 'improved', text: 'Claude is open only to the owner\'s account for now; everyone else sees it locked.' },
      { type: 'improved', text: 'Claude thinks as hard as the Thinking menu asks, from Fast to Maximum, and shows its reasoning above the reply.' },
    ],
  },
  '1.13.8': {
    title: 'VinaX AI answers quickly again: Auto starts with models that work',
    changes: [
      { type: 'fixed', text: 'Auto no longer waits about 12 seconds on a model that does not answer before moving on.' },
      { type: 'improved', text: 'Models from the approved list that are not answering right now are hidden from the menu until they work again.' },
    ],
  },
  '1.13.7': {
    title: 'VinaX AI uses only the approved free models',
    changes: [
      { type: 'improved', text: 'The model menu, every Auto ladder, a picked model and the console probe.' },
    ],
  },
  '1.13.6': {
    title: 'VinaX AI no longer drops very long replies at the very end',
    changes: [
      { type: 'fixed', text: 'Long pages and apps no longer end with "The connection dropped before the reply finished" just as they finish.' },
      { type: 'fixed', text: 'A long reply that is continued, or stopped, is saved whole, including the part after Continue.' },
    ],
  },
  '1.13.5': {
    title: 'VinaX AI finishes big pages and apps instead of stopping halfway',
    changes: [
      { type: 'improved', text: 'When a reply runs out of room in the middle of a page, app or chart, VinaX AI carries on by itself (up to three times) until it is finished, so the preview works.' },
      { type: 'improved', text: 'The bigger models can write twice as much in one go, and long replies get more time.' },
      { type: 'improved', text: 'If something is still cut off, the preview panel says so and points to Continue, instead of showing a page stuck loading.' },
    ],
  },
  '1.13.4': {
    title: 'VinaX AI previews draw components written for shadcn/ui however they import it',
    changes: [
      { type: 'improved', text: 'Charts and apps that import "@shadcn/ui" or "shadcn/ui" (not only "@/components/ui/...") now preview instead of failing.' },
      { type: 'improved', text: 'Typography, Checkbox and table components are available too.' },
    ],
  },
  '1.13.3': {
    title: 'VinaX AI previews load three.js from an exact version',
    changes: [
      { type: 'improved', text: 'The runner\'s three.js address used the r128 tag, which the sandbox check (cspArtifacts.test.ts) rejects: every library must name an exact version. 0.149.0 is the same browser build with a numbered address.' },
    ],
  },
  '1.13.2': {
    title: 'VinaX AI streams replies as they are written, thinks like Claude, and uses only models…',
    changes: [
      { type: 'improved', text: 'Replies appear word by word again instead of all at once at the end, so answers start showing in a second or two.' },
      { type: 'improved', text: '"Thinking… 4s" shows the moment you send; the reasoning streams into a small box you can fold or open any time, then folds to "Thought for 12s".' },
      { type: 'improved', text: 'Only models that answered in a full check of all 146 are offered; Auto now tries quick, reliable models first (GPT-OSS 120B, Nemotron 3 Ultra, then Cloudflare and Gemini).' },
      { type: 'improved', text: 'Gemini thinks less by default, so its answers come much sooner (Extended thinking still thinks hard).' },
    ],
  },
  '1.13.1': {
    title: 'VinaX AI finishes long answers instead of cutting them off',
    changes: [
      { type: 'improved', text: 'Long answers, above all from models that think first (like Nemotron), now finish instead of stopping with "The connection dropped before the reply finished".' },
      { type: 'improved', text: 'If a reply drops before it starts answering, VinaX AI asks again by itself.' },
      { type: 'improved', text: 'When you stop a reply, or one gets cut off, the text you already saw is kept in the chat.' },
      { type: 'fixed', text: 'Sending the same question again after it went unanswered no longer adds a second copy of it.' },
    ],
  },
  '1.13.0': {
    title: 'Listen Together is instant, and guests can ask for any song',
    changes: [
      { type: 'improved', text: 'Play, pause, seek and next song now reach every phone in the room at once, not a couple of seconds later.' },
      { type: 'improved', text: 'Chat is rebuilt: your line shows as you send it, you can see who is typing, and each person\'s lines are easy to tell apart.' },
      { type: 'new', text: 'Reactions rise over the whole screen on every phone, and reacting together fills the new Room energy bar until the whole room goes off.' },
      { type: 'new', text: 'New: in a friend\'s room, tap any song anywhere in VinaX to ask the host for it. The host sees who asked and can play it now.' },
    ],
  },
  '1.12.12': {
    title: 'New guided tours for Listen Together: how to host, how to join, and what is in a room',
    changes: [
      { type: 'new', text: 'New: a one-minute tour of Listen Together. It points at the real buttons and shows how to host a room and the three ways a friend gets in: a code, the QR or an invite link.' },
      { type: 'new', text: 'New in a room: Show me around. A second tour points at the room code, reactions and skip votes, chat, adding songs and, for a guest, Fine-tune this phone. The music keeps playing.' },
      { type: 'improved', text: 'The Listen Together page offers the tour on your first visit, and the Together tab of the player links to it. Both tours are also in Help › Live tutorials.' },
      { type: 'improved', text: 'Help\'s Listen Together guide now covers the chat, skip votes, the fine-tune and saving a session as a playlist.' },
    ],
    tour: 'listen-together',
  },
  '1.12.11': {
    title: 'Listen Together is tight now: host and guest within a couple of hundredths of a second,…',
    changes: [
      { type: 'fixed', text: 'Listen Together: the two phones now stay within a couple of hundredths of a second of each other; the guest no longer sits a little ahead of or behind the host.' },
      { type: 'improved', text: 'When the host pauses, plays or seeks, the guest is back in step in about 3 seconds (it used to take up to 14).' },
      { type: 'new', text: 'New in a room you joined: Fine-tune this phone. If your phone still sounds early or late next to the host\'s (a Bluetooth speaker always does), tap Earlier or Later; it is remembered.' },
      { type: 'fixed', text: 'Fixed: on a weak connection a guest could play on for two seconds after the host had paused.' },
    ],
  },
  '1.12.10': {
    title: 'Listen Together plays in step: the guest no longer runs a little behind the host',
    changes: [
      { type: 'fixed', text: 'Listen Together: the host and the guest now stay within a few hundredths of a second of each other; the guest no longer sits up to a second behind.' },
      { type: 'fixed', text: 'Joining a room starts the song where the host is, not from the beginning with a jump a few seconds later.' },
      { type: 'fixed', text: 'When the host plays, skips or the stream stalls, guests are put right within a moment.' },
      { type: 'fixed', text: 'A guest\'s own playback speed and "resume where you left off" no longer pull it away from the host.' },
    ],
  },
  '1.12.9': {
    title: 'Listen Together works for guests again: joining a room plays the host\'s song',
    changes: [
      { type: 'fixed', text: 'Fixed: joining a Listen Together room now plays the host\'s song. Since late October a guest who joined by code, link or QR never got into the room, so only the host heard anything.' },
      { type: 'fixed', text: 'Fixed: a chat message in a room no longer makes everyone\'s music jump back a few seconds.' },
      { type: 'fixed', text: 'Fixed: a song that ends on your phone a moment before the host\'s no longer starts again from the top for a second.' },
      { type: 'improved', text: 'A song your device cannot get is said once and shown on the room page; the room carries on with the next song.' },
    ],
  },
  '1.12.8': {
    title: 'Song videos play in the artwork card, and Listen Together gets its own tab in the player…',
    changes: [
      { type: 'improved', text: 'A song\'s video now plays inside the artwork card, in the clip\'s own shape, where the cover sits. The title, seek bar and buttons stay exactly where they are for a song without a video, on phones and on computers. The full-screen view is…' },
      { type: 'improved', text: 'Listen Together has its own "Together" tab in the full-screen player, after Credits: start a room on the song that is playing, join by code, and see the room code, QR and listeners once it is live.' },
      { type: 'improved', text: 'Scan the host\'s QR from inside VinaX (Listen Together › Scan the host\'s QR) to join without typing. The camera is used only while the scanner is open.' },
      { type: 'improved', text: 'On an Android phone\'s browser, a room offers "Open in the VinaX app". The APK built from this release opens VinaX links and can use the camera for the scanner; earlier APKs go to the download page.' },
    ],
  },
  '1.12.7': {
    title: 'Android push rebuilt natively: the phone registers its own token and draws every push…',
    changes: [
      { type: 'improved', text: 'A native messaging service in the app (VinaxPushService) uploads the phone\'s push token from Java at every start and whenever it changes, with the signed-in account once the page hands over the session. No page, permission flow or usage…' },
      { type: 'improved', text: 'The same service draws a push that arrives while the app is open with the white V in orange and the colour VinaX logo (or the owner\'s picture) as its large icon; a tap opens the push\'s link inside the app. A push arriving while the app is…' },
      { type: 'improved', text: 'The "Push setup" diagnostic row is gone from Settings › Notifications.' },
      { type: 'improved', text: 'The APK built from this release carries the service; the page\'s older path stays as the fallback for earlier APKs.' },
    ],
  },
  '1.12.6': {
    title: 'Settings › Notifications shows whether your phone is registered for push, and why not',
    changes: [
      { type: 'fixed', text: 'A new "Push setup" line in the Android app says when the phone\'s push token has reached the server, or what went wrong (no token from Android, or the upload failed), with a "Register again" button. Usage reports are consent-gated, so…' },
    ],
  },
  '1.12.5': {
    title: '"For your weekday evenings" is built from your own plays, so Home\'s first paint asks the…',
    changes: [
      { type: 'improved', text: 'The moment shelf now lists the songs you play most at this time of day, from the history on your device, and only asks the catalogue for one search when those are too few. It had asked for two artists\' top songs and a search before…' },
    ],
  },
  '1.12.4': {
    title: 'Android notifications: the app registers for push before the permission is granted, and…',
    changes: [
      { type: 'improved', text: 'The console showed 0 Android devices registered for push while 4 people use the app: the app only asked Android for a push token once the notification permission was granted, so nobody\'s phone had an address and every push to the app went…' },
      { type: 'improved', text: 'A push with no picture of its own now shows the VinaX logo as its large icon, and the in-app announcement notification uses the white V small icon in the accent colour with the colour logo beside it (it drew a blank square before).' },
    ],
  },
  '1.12.3': {
    title: 'First artwork sooner: Home\'s first tiles are preloaded the moment the trending answer…',
    changes: [
      { type: 'improved', text: 'The HTML\'s early trending request now also preloads the first three tiles\' artwork on a phone (five on a wider screen), at the size the card will ask for, with the first one at high priority — before the app has mounted. With saved music…' },
    ],
  },
  '1.12.2': {
    title: 'Home paints its final look sooner: no entrance fade or stagger on the first page, the…',
    changes: [
      { type: 'improved', text: 'The first page of a visit skips the page-enter fade and the row-by-row stagger (the cold-boot flag was re-read on every render and flipped before the Home chunk arrived, so Home animated in after all). The text at the top of Home now…' },
      { type: 'improved', text: 'Signed out, the HTML fires Home\'s "Trending now" feed request while the app is still downloading, as it already did for signed-in listeners, so the first artwork starts loading about 0.3 s earlier.' },
      { type: 'improved', text: 'Shelf skeletons have the shelf\'s own header, rail padding and card text lines, so nothing moves when the songs arrive.' },
    ],
  },
  '1.12.1': {
    title: 'Ideas & bugs: the top-bar button\'s spoken name now starts with its visible words',
    changes: [
      { type: 'fixed', text: 'Screen readers say "Ideas & bugs: suggest a feature or report a bug", matching the label on screen (the accessibility scan on every page flagged the mismatch).' },
    ],
  },
  '1.12.0': {
    title: 'Live festivals, a Festivals page, listening moments, and Ideas & bugs',
    changes: [
      { type: 'new', text: 'Festivals (Explore › Festivals): today’s festival as LIVE with “Day x of y” and a clock to its end, or the next one with a live countdown; the next eight with dates; wishes to share; every one of the 43 looks as a card you can preview, pin or play.' },
      { type: 'new', text: 'On a festival’s days the sky behind the app comes alive in its colours: Diwali diyas and fireworks, Holi colour powder, Sankranti kites, Eid lanterns, Christmas snow, New Year fireworks and confetti. Confetti greets the first Home of the day; tap the festival banner for fireworks.' },
      { type: 'new', text: 'Settings › Appearance: Festival animations, Festival sounds (off until you turn them on) and Festival look — Automatic, or pin a festival to keep it.' },
      { type: 'new', text: 'Listening moments: VinaX learns what you play at each time of day on weekdays and weekends, from your history on this device. Up Next leans that way, the AI DJ knows it, Home gets “For your weekday evenings”. Settings › Recommendations › Time and day awareness switches it off.' },
      { type: 'new', text: 'Ideas & bugs: tap the VinaX mark in the top bar to suggest a feature or report a bug; your phone or computer, app version and page are filled in for you.' },
      { type: 'improved', text: 'A faster first screen: the neon sign is half as long, text no longer shifts when the font arrives, and the festival sky waits for your first tap.' },
      { type: 'improved', text: 'Account emails wear the VinaX look, and signing in from the Android app now sends them too.' },
    ],
  },
  '1.11.3': {
    title: 'Song reactions: five public reactions under every song, and a Song Reactions page in the…',
    changes: [
      { type: 'new', text: 'Under a song on its page, and in Now Playing\'s player tools under React: 🔥 fire, ❤️ love, 😢 feels, 🕺 dance, 🤩 wow, with everyone\'s counts. Tap to add yours, again to take it back, another to change it; one per song per device; the bar…' },
      { type: 'improved', text: 'Counts are public; who reacted is not: the device is kept as the same derived id usage reports use, never the raw install id, and a bare read mints no id.' },
      { type: 'improved', text: 'Owner console → Music → Song Reactions: reactions in the range with the change against the window before, people reacting, songs reacted to, most used; a share of each reaction, reactions per day, and the songs people react to with a…', audience: 'admin' },
    ],
  },
  '1.11.2': {
    title: 'App language: Settings, the song menu and section titles in Telugu, Hindi and Tamil',
    changes: [
      { type: 'new', text: 'Settings → Appearance → App language now reaches far past the sidebar: every Settings section, group and row title, the song\'s ⋯ menu, section titles across the app (Recently played, Top artists, New from your artists…) and page titles.' },
      { type: 'improved', text: 'Around 130 strings per language, in dictionaries fetched only when that language is chosen; the sidebar\'s words stay in the first load so the menu is never English for a beat; anything without a translation shows in English.' },
      { type: 'improved', text: 'Settings search finds a row by its English or translated name; the page\'s language tag follows the choice for screen readers and fonts.' },
      { type: 'improved', text: 'First-load budget re-based to 194 KB for the small play-path and loader additions of this round (measured 193.4 KB; dictionaries, guide, badges and cards stay on demand).' },
    ],
  },
  '1.11.1': {
    title: 'Lyrics light up as they\'re sung: a gold sweep with a flashing stripe',
    changes: [
      { type: 'improved', text: 'The line being sung fills in gold, in time with the song, with a bright stripe flashing along the edge.' },
      { type: 'new', text: 'Each new line starts with a quick flash.' },
      { type: 'fixed', text: 'The sweep no longer trails the singer by a fifth of a second.' },
    ],
  },
  '1.11.0': {
    title: 'Easier browsing: Home for everyone, one languages picker, podcasts in search',
    changes: [
      { type: 'improved', text: 'Home opens without signing in: Trending now first, then charts, editorial picks, radio stations, artist stations and podcasts.' },
      { type: 'improved', text: 'One "Music languages" button in the top bar changes Home, charts, radio and search together.' },
      { type: 'improved', text: 'Search finds podcasts and shows how many results there are; artist pages show listeners, followers and a verified tick.' },
      { type: 'new', text: 'New pages for New Releases, Top Playlists and Top Artists, and radio stations by language with Surprise me.' },
    ],
  },
  '1.10.13': {
    title: 'Fix the App Errors: Android push setup, downloads, and noisy reports',
    changes: [
      { type: 'fixed', text: 'Push (179 reports, 49 people): loadPlugin() resolved a promise with the.' },
      { type: 'fixed', text: 'Downloads ("no audio variants", ~30 groups): songs from saved lists carry no.' },
      { type: 'fixed', text: 'Offline cache: a saved song whose file is gone from the phone is no longer.' },
      { type: 'fixed', text: '"reading \'default\'": cancelling vite:preloadError resolves the lazy import.' },
    ],
  },
  '1.10.12': {
    title: 'VinaX logo cursor, with a switch in Settings',
    changes: [
      { type: 'improved', text: 'On a computer, the mouse pointer is now the see-through VinaX logo.' },
      { type: 'improved', text: 'A white light flashes across it, and it glows over buttons and links.' },
      { type: 'improved', text: 'Each click sends out a quick flash of light.' },
      { type: 'improved', text: 'Turn it off any time in Settings, Size and comfort, VinaX logo cursor.' },
    ],
  },
  '1.10.11': {
    title: 'Album cards: glass shine on hover now shows above the cover',
    changes: [
      { type: 'improved', text: 'The hover stripe was running underneath the cover image: the slight hover.' },
    ],
  },
  '1.10.10': {
    title: 'Opening screen: the VinaX logo lights up like a neon sign',
    changes: [
      { type: 'improved', text: 'The loading screen is now a 2.4 second neon reveal: the glass tubes draw.' },
    ],
  },
  '1.10.9': {
    title: 'Sign-in history: every sign-in is kept for 90 days with its IP address, browser and place',
    changes: [
      { type: 'improved', text: 'VinaX now keeps a record of each sign-in for 90 days: when, the IP address, the browser or app, and the rough location.' },
      { type: 'improved', text: 'It is deleted automatically after 90 days, and at once when you delete your account.' },
      { type: 'improved', text: 'The Privacy page explains the sign-in history and why it is kept.' },
    ],
  },
  '1.10.8': {
    title: 'Every sign-in emails you: the time, browser, IP address and rough location',
    changes: [
      { type: 'new', text: 'Each time you sign in to VinaX you get an email, not only on a new device, so you can spot a sign-in that wasn\'t you.' },
      { type: 'improved', text: 'The email shows when it happened, the browser or app (like "Chrome on Windows"), the IP address and the rough location.' },
      { type: 'improved', text: 'A sign-in from a phone or browser your account hasn\'t used before is called out in the subject.' },
      { type: 'improved', text: 'The welcome email shows where you signed up from.' },
    ],
  },
  '1.10.7': {
    title: 'Song pages show the film in search results: "Suttamla Soosi - Gangs Of Godavari | Telugu…',
    changes: [
      { type: 'improved', text: 'In Google, a song\'s page now reads like other music sites: the song name, then its film, then the language.' },
      { type: 'improved', text: 'The search snippet says what people look for: the language, the film and who sang it.' },
    ],
  },
  '1.10.6': {
    title: 'Songs with a dash in their link open correctly; search engines find VinaX\'s pages more…',
    changes: [
      { type: 'improved', text: 'Opening a link to a song whose ID contains a dash (about 1 in 8 songs) now opens that song instead of failing.' },
      { type: 'improved', text: 'Charts, Top Songs, Trending and each language page list their songs for search engines.' },
      { type: 'new', text: 'Search engines are told about new song, album and artist pages as soon as they go live.' },
      { type: 'improved', text: 'status.vinaxmusic.online opens the status page again, with no sign-in.' },
    ],
  },
  '1.10.5': {
    title: 'Live voice captions show what you said in your language, and it stops announcing its…',
    changes: [
      { type: 'fixed', text: 'Live voice captions no longer write your English in Hindi script: they follow the language picked at the top.' },
      { type: 'fixed', text: 'Live voice no longer says "I\'m set to English" when you greet it; it just answers in your language.' },
    ],
  },
  '1.10.4': {
    title: 'Live voice answers quickly in noisy rooms and keeps to the language you pick',
    changes: [
      { type: 'fixed', text: 'Live voice no longer waits a long time to answer in a noisy room: background noise is filtered out so it hears when you stop talking.' },
      { type: 'fixed', text: 'Live voice no longer replies in another language when you speak one: it keeps to the language picked at the top.' },
    ],
  },
  '1.10.3': {
    title: 'Live voice: colourful orb, model, voice and language pickers, quicker replies, keeps one…',
    changes: [
      { type: 'new', text: 'Live voice has a new orb in every colour that swirls faster while VinaX AI talks; tap it to stop VinaX AI mid-sentence.' },
      { type: 'improved', text: 'Pick the model, the voice (all 30 Gemini voices) and the language right on the Live voice screen, even while it connects.' },
      { type: 'fixed', text: 'Live voice no longer switches language on its own: it keeps to the language you pick (your device\'s by default).' },
      { type: 'improved', text: 'Live voice starts and answers quicker, and carries on from your typed chat with your Personalisation and memory.' },
    ],
  },
  '1.10.2': {
    title: 'Home scrolls smoothly: no more blank shelves or a disappearing sidebar',
    changes: [
      { type: 'fixed', text: 'Scrolling Home no longer leaves shelves or the sidebar blank for a moment.' },
      { type: 'fixed', text: 'Home no longer jumps while you scroll up and down.' },
    ],
  },
  '1.10.1': {
    title: 'Search shows the song you meant first; new glass owner console',
    changes: [
      { type: 'improved', text: 'Search can put the song most people are looking for first, when the team has pinned it for that search.' },
    ],
  },
  '1.10.0': {
    title: 'AI DJ, AI Playlist and lyrics tools',
    changes: [
      { type: 'improved', text: 'AI DJ: Up Next now builds around the song playing, with songs VinaX\'s AI suggests and VinaX finds in its catalogue; its own picks fill in when the AI is slow or away.' },
      { type: 'improved', text: 'Tune this queue chips now steer the AI DJ too, so "more chill" or "classics" reshape what plays next.' },
      { type: 'improved', text: 'AI Playlist: describe a vibe in your own words in Library or Queue, then play the playlist or save it.' },
      { type: 'new', text: 'Lyrics: new English translation and Meaning, and Romanized now works for lyrics that had no English-letters version.' },
    ],
  },
  '1.9.10': {
    title: 'Ask for app permissions at start-up',
    changes: [
      { type: 'improved', text: 'VinaX now asks for notifications and the microphone when it starts, and says why each one helps.' },
      { type: 'improved', text: 'Allow both with one tap, or one at a time; "Not now" waits three days before asking again.' },
      { type: 'improved', text: 'In the Android app, the bare notification pop-up at launch is gone; Android\'s own dialog now follows your tap.' },
      { type: 'improved', text: 'Settings → Region & privacy → App permissions lets you review them any time.' },
    ],
  },
  '1.9.9': {
    title: 'Sign-in security check now works in the Android app',
    changes: [
      { type: 'fixed', text: 'Fixed the security check at sign-in failing every time in the Android app.' },
      { type: 'fixed', text: 'An old pass from before a phone paused the page is no longer sent; the check runs again instead.' },
      { type: 'fixed', text: 'When the check fails, the reason is now recorded so it can be fixed faster.' },
    ],
  },
  '1.9.8': {
    title: 'Remove all ads and Google AdSense',
    changes: [
      { type: 'fixed', text: 'No more ads: song, artist, album, language and mood pages no longer show an advertisement.' },
      { type: 'fixed', text: 'The website no longer loads any Google advertising script or sets advertising cookies.' },
      { type: 'improved', text: 'Privacy, Terms, Help and the sign-in screen now say there are no ads anywhere.' },
    ],
  },
  '1.9.7': {
    title: 'Live voice in the Android app: loudspeaker button, no self-interrupting, reconnects',
    changes: [
      { type: 'improved', text: 'Live voice in the Android app now plays on the loudspeaker, with a button to switch to the earpiece like a phone call (update the app to get it).' },
      { type: 'fixed', text: 'VinaX AI no longer hears its own voice and cuts itself off while you talk on the loudspeaker.' },
      { type: 'improved', text: 'A dropped connection now reconnects by itself and keeps what you said, instead of ending the conversation.' },
    ],
  },
  '1.9.6': {
    title: 'VinaX AI: frosted glass, loading shapes and smoother motion',
    changes: [
      { type: 'improved', text: 'VinaX AI now has a frosted-glass look: the message box, chat list, menus and dialogs float over a soft glow in your accent colour, in light and dark and in every app style.' },
      { type: 'improved', text: 'While a chat or your chat list loads you see its outline gently shimmer instead of an empty screen, and replies start with a softly bouncing "writing" indicator.' },
      { type: 'new', text: 'Menus, dialogs and new messages ease in smoothly, and nothing moves or turns see-through if your device asks for reduced motion or reduced transparency.' },
    ],
  },
  '1.9.5': {
    title: 'Every free AI model in VinaX AI\'s menu',
    changes: [
      { type: 'improved', text: 'VinaX AI\'s model menu now lists every free AI model from Groq, Gemini, OpenRouter, NVIDIA and Cloudflare, under "More from …".' },
      { type: 'new', text: 'New free models appear on their own within a few hours of a service releasing them, without an app update.' },
      { type: 'improved', text: 'Use the search box at the top of the menu to find one; Auto still picks a model for you by default.' },
    ],
  },
  '1.9.4': {
    title: 'Show the sign-in security check under the Google button',
    changes: [
      { type: 'improved', text: 'The Cloudflare security check now shows under the Sign in with Google button, so you can see it pass before you sign in.' },
    ],
  },
  '1.9.3': {
    title: 'A Cloudflare security check on sign-in',
    changes: [
      { type: 'improved', text: 'Signing in to VinaX now runs a quick Cloudflare security check that keeps bots out. Most people won\'t see it.' },
      { type: 'improved', text: 'The admin console\'s sign-in, including the owner recovery password, has the same check.', audience: 'admin' },
    ],
  },
  '1.9.2': {
    title: 'VinaX AI voice answers any question and searches the web',
    changes: [
      { type: 'improved', text: 'VinaX AI\'s voice now answers any question you ask, not just music: news, sport, science, studying, advice and more.' },
      { type: 'improved', text: 'Voice looks things up on the web for anything current, like today\'s weather, scores or prices, and tells you where it found the answer.' },
      { type: 'fixed', text: 'VinaX AI no longer says it can only help with the music app.' },
    ],
  },
  '1.9.1': {
    title: 'VinaX AI keeps the browser\'s right-click menu and text selection',
    changes: [
      { type: 'improved', text: 'In VinaX AI, right-click now opens your browser\'s usual menu, so you can copy, paste, open links and search with ease.' },
      { type: 'improved', text: 'You can select and copy any part of a reply, including code and links.' },
    ],
  },
  '1.9.0': {
    title: 'A greeting for every part of the day, a top message bar and in-app announcements',
    changes: [
      { type: 'improved', text: 'Home greets you for the time of day, and by your first name when that is switched on.' },
      { type: 'improved', text: 'News from VinaX now shows in a bar at the top of the app that you can close.' },
      { type: 'improved', text: 'Announcements can open as a pop-up inside the app, on the web as well as on Android.' },
      { type: 'fixed', text: 'The notification inbox no longer stays empty: it shows the latest announcement.' },
    ],
  },
  '1.8.10': {
    title: 'Restore Projects and memory code lost when #210 merged',
    changes: [
      { type: 'fixed', text: 'Fixes VinaX AI\'s Projects and memory after the last update, which had left part of them out.' },
    ],
  },
  '1.8.9': {
    title: 'Owner instructions and higher limits for VinaX AI',
    changes: [
      { type: 'improved', text: 'VinaX AI takes more at once: 10 images and 20 files in a message, 50 files in a chat, PDFs up to 30 MB and 500 pages, and text files up to 2 MB.' },
      { type: 'improved', text: 'You can send VinaX AI up to 20 messages a minute.' },
    ],
  },
  '1.8.8': {
    title: 'Database version 9 for VinaX AI projects, memory and the artifacts gallery',
    changes: [
      { type: 'improved', text: 'Behind the scenes: VinaX\'s database is ready for VinaX AI projects, memory and the artifacts gallery, coming in the next updates.' },
    ],
  },
  '1.8.7': {
    title: 'VinaX AI memory across chats, with incognito chats',
    changes: [
      { type: 'improved', text: 'VinaX AI now remembers lasting things you tell it across chats, like what you\'re learning or the language you like replies in, so you don\'t have to repeat yourself.' },
      { type: 'improved', text: 'Say "remember that…" or "forget that…" in a chat. It never keeps passwords, numbers, contact details, health details or anything about other people.' },
      { type: 'new', text: 'See, delete or add memories in VinaX AI Settings → Memory, press Forget everything, or switch memory or learning off.' },
      { type: 'new', text: 'Start an incognito chat with the new button at the top of a new chat: it won\'t use or add to your memory.' },
    ],
  },
  '1.8.6': {
    title: 'Draw diagrams with brackets in labels; Fix it for failed previews',
    changes: [
      { type: 'fixed', text: 'Diagrams with brackets or slashes in their labels, like “User interaction (text/voice)”, now draw instead of showing an error.' },
      { type: 'fixed', text: 'If a page, chart or diagram can’t be shown, the preview says so in one line and offers Fix it, which asks VinaX AI for a corrected version.' },
    ],
  },
  '1.8.5': {
    title: 'Share VinaX AI chats by link',
    changes: [
      { type: 'improved', text: 'Share any VinaX AI chat with a link: press Share at the top of a chat, then Create link.' },
      { type: 'improved', text: 'Anyone with the link can read the chat, even without an account: your messages and the replies, with code, pages and diagrams. Files show by name only.' },
      { type: 'new', text: 'Update the link to add newer messages, or stop sharing at any time; Settings → Your chats lists every link you\'ve shared.' },
      { type: 'improved', text: 'Opened a shared chat? Press Continue this chat to carry on in a chat of your own.' },
    ],
  },
  '1.8.4': {
    title: 'Web search in Live voice',
    changes: [
      { type: 'new', text: 'Live voice can now search the web while you talk: ask about news, tour dates or charts, and VinaX AI says it\'s checking, answers out loud and tells you which site it used.' },
      { type: 'improved', text: 'The sites it used appear under the captions and stay with the reply in your chat.' },
      { type: 'improved', text: 'Turn it on or off with the globe button in Live voice, or with Settings → Search the web in Live voice.' },
    ],
  },
  '1.8.3': {
    title: 'VinaX AI settings, Claude-style replies and live previews',
    changes: [
      { type: 'new', text: 'New VinaX AI settings: pick the theme, tell VinaX AI what to call you, what to know about you and how to reply, and choose a reply style (Concise, Explanatory, Formal or Learning).' },
      { type: 'improved', text: 'Every model now follows the same Claude-style instructions, and draws a chart or diagram when a picture explains it better.' },
      { type: 'improved', text: 'Pages, charts and diagrams now show as live previews right in the reply.' },
      { type: 'fixed', text: 'Fixed on phones: the model menu no longer opens off the screen, “Extended thinking” no longer covers the model button, and the image notice’s buttons fit. Settings now has a gear icon instead of one that looked like the theme switch.' },
    ],
  },
  '1.8.2': {
    title: 'VinaX AI button on Home',
    changes: [
      { type: 'new', text: 'A new VinaX AI button at the top of Home opens the chat assistant in one tap.' },
    ],
  },
  '1.8.1': {
    title: 'Make songs with the VinaX AI key',
    changes: [
      { type: 'improved', text: 'Song generation now runs on VinaX AI’s own music model, so there is nothing extra to set up before it can be switched on.' },
      { type: 'improved', text: 'Songs of one to three minutes are made in full, with a 30-second version when a full song can’t be made.' },
      { type: 'improved', text: 'The progress bar now moves steadily while your song is being made.' },
    ],
  },
  '1.8.0': {
    title: 'Generate a new song like the one you love',
    changes: [
      { type: 'new', text: 'Where it is switched on, tap “Generate a song like this” in Now Playing for a new, original song in the same mood, energy and language.' },
      { type: 'new', text: 'Every generated song is labelled “AI generated”, on its card, in Now Playing, on the lock screen and when you share it.' },
      { type: 'new', text: 'Turn on “Add a generated song to my queues” in Settings → Recommendations for one new song in each stretch.' },
      { type: 'improved', text: 'Like a generated song or add it to a playlist to keep it on your device; in Kid mode songs are instrumental only.' },
    ],
  },
  '1.7.0': {
    title: 'A Home built for you, for right now',
    changes: [
      { type: 'new', text: 'VinaX’s AI now picks which shelves your Home shows, their order and their names, for the time of day and your mood.' },
      { type: 'new', text: 'Each shelf it chose says why in one line, and a new “Made for right now” shelf can appear when it fits.' },
      { type: 'improved', text: 'Tap “Not interested” on a shelf to leave it out next time; bring it back, or turn the AI off, in Settings → Home.' },
      { type: 'improved', text: 'Home never moves while you are looking at it, and arranges itself on your device whenever the AI is slow or away.' },
    ],
  },
  '1.6.0': {
    title: 'AI fine-tunes what plays next',
    changes: [
      { type: 'new', text: 'VinaX’s AI now puts its best picks for you in a better order for the moment, from a short summary of your taste.' },
      { type: 'new', text: 'Tap "Why this song?" on a song the AI placed to read why it was picked.' },
      { type: 'improved', text: 'Your history stays on your device, and if the AI is slow or away, VinaX’s own order plays at once.' },
      { type: 'improved', text: 'Turn it off any time in Settings → Recommendations → AI fine-tunes Up Next.' },
    ],
  },
  '1.5.0': {
    title: 'Never repeat: only songs you have not heard play next',
    changes: [
      { type: 'new', text: 'Turn on Never repeat in Settings → Recommendations, or tap its chip on the Queue page, and every song VinaX adds is one you have never heard.' },
      { type: 'new', text: 'A remix, a remaster or a live take of a song you know counts as heard, so it stays out too. Songs you add yourself always play.' },
      { type: 'improved', text: 'When the usual places run out, VinaX looks further for new songs in your languages, and tells you if there is truly nothing new left.' },
      { type: 'improved', text: 'The songs you have heard stay on your device and are kept in your backup file.' },
    ],
  },
  '1.4.0': {
    title: 'The personal engine: Home, playlists and radio built from your account\'s taste #minor',
    changes: [
      { type: 'improved', text: 'Home opens with shelves made for you — Made for you, Because you liked…, your languages, discoveries, rediscoveries and what listeners like you play — arranged for the moment by VinaX AI, with a reason under each.' },
      { type: 'improved', text: 'Make me a playlist: describe it in plain words and the engine builds it from your taste and the catalogue; play it or save it.' },
      { type: 'improved', text: 'Up Next asks your taste model too, so a queue leans toward what you love and away from what you skip.' },
      { type: 'improved', text: 'One switch in Settings → Region & privacy turns the personal engine off; Erase my taste model removes everything it learned.' },
    ],
  },
  '1.3.12': {
    title: 'VinaX AI voice works again, with its own settings and every model',
    changes: [
      { type: 'improved', text: 'VinaX AI hears you again: dictation and Live voice now use a working microphone, and tell you if yours is silent.' },
      { type: 'improved', text: 'The mic meter and the Live voice orb move as you speak.' },
      { type: 'improved', text: 'VinaX AI has its own settings: model, thinking, web search, microphone with a test, voices and the Live voice model.' },
      { type: 'new', text: 'Every VinaX AI model is now in the model menu, with a search box and a new More models group.' },
    ],
  },
  '1.3.11': {
    title: 'A guide to VinaX AI, and clearer notes for the last two updates',
    changes: [
      { type: 'new', text: 'A new guide to VinaX AI explains asking, choosing a model, web search, adding files, the side panel, voice and keeping your chats.' },
      { type: 'improved', text: 'The notes for the last two updates now say plainly what you can do with VinaX AI.' },
      { type: 'improved', text: 'VinaX AI’s services can now be checked and adjusted more quickly, so problems get fixed sooner.' },
    ],
  },
  '1.3.10': {
    title: 'VinaX AI can take dictation, read replies aloud and talk with you live',
    changes: [
      { type: 'new', text: 'Tap the mic in VinaX AI and speak: your words appear in the message box for you to check before sending.' },
      { type: 'new', text: 'Press the speaker under any reply to hear it read aloud, while your music keeps playing quietly.' },
      { type: 'new', text: 'Talk with VinaX AI out loud in Live voice, with captions, and find the conversation saved in your chat afterwards.' },
      { type: 'improved', text: 'Choose the voices VinaX AI speaks with from Voice settings in the + menu.' },
    ],
  },
  '1.3.9': {
    title: 'Behind-the-scenes upkeep for VinaX AI',
    changes: [
      { type: 'improved', text: 'VinaX AI’s web search keeps its settings when the app updates.' },
    ],
  },
  '1.3.8': {
    title: 'VinaX AI shows code, pages and diagrams in a side panel',
    changes: [
      { type: 'new', text: 'When VinaX AI writes code, a web page, a diagram or a document, it opens in a panel beside the chat.' },
      { type: 'new', text: 'Preview web pages, small apps, pictures and diagrams right in the panel, kept safely apart from the app.' },
      { type: 'improved', text: 'Step back to earlier versions of what VinaX AI made, and copy or download any of them.' },
      { type: 'improved', text: 'On a phone the panel opens full screen and closes back to your chat.' },
    ],
  },
  '1.3.7': {
    title: 'VinaX AI reads your images, PDFs and files',
    changes: [
      { type: 'new', text: 'Add photos, PDFs and text or code files to a VinaX AI chat from the + menu, by pasting, or by dropping them on the page.' },
      { type: 'new', text: 'VinaX AI sees your images and reads your PDFs and files, and shows them in the conversation.' },
      { type: 'improved', text: 'Photos are shrunk on your phone or computer before they are sent, so they upload quickly.' },
      { type: 'improved', text: 'If the model you chose can\'t see images, the chat offers one that can, or Auto, before you send.' },
    ],
  },
  '1.3.6': {
    title: 'VinaX AI searches the web and cites its sources',
    changes: [
      { type: 'new', text: 'VinaX AI can search the web when you ask about something current, such as news, scores, prices or weather.' },
      { type: 'new', text: 'Small numbered chips in a reply show where each fact came from; tap one to open the source.' },
      { type: 'new', text: 'A Sources list under the reply shows every page it used.' },
      { type: 'new', text: 'Choose Web search Auto, On or Off from the + menu in the chat.' },
    ],
  },
  '1.3.5': {
    title: 'VinaX AI gets a Claude-style chat',
    changes: [
      { type: 'new', text: 'A sidebar keeps your VinaX AI chats: search them, and star, rename or delete them.' },
      { type: 'new', text: 'Choose a model yourself, or let Auto pick one for each message.' },
      { type: 'new', text: 'Edit a message to try it another way, and switch between versions with the arrows.' },
      { type: 'new', text: 'Continue a reply that was cut short, see maths as proper formulas, and download your chats from Settings.' },
    ],
  },
  '1.3.4': {
    title: 'Getting VinaX AI ready',
    changes: [
      { type: 'new', text: 'VinaX AI, a chat assistant for signed-in listeners, gets its own page at /vinaxai.' },
      { type: 'new', text: 'Its replies appear as they are written, with the thinking behind them folded away.' },
      { type: 'new', text: 'Your chats are saved with your Google account, so they follow you to every device.' },
      { type: 'improved', text: 'Old /VinaXAI links open VinaX AI instead of Home.' },
    ],
  },
  '1.3.3': {
    title: 'Last traces of AI removed',
    changes: [
      { type: 'fixed', text: 'The page that tells search engines about VinaX lists Radio instead of AI Playlist and no longer mentions an AI chat.' },
    ],
  },
  '1.3.2': {
    title: 'Old VinaX AI addresses always land on Home',
    changes: [
      { type: 'improved', text: 'Opening an old VinaX AI or AI Playlist address now always takes you to Home.' },
    ],
  },
  '1.3.1': {
    title: 'Old VinaX AI links open Home',
    changes: [
      { type: 'improved', text: 'Old VinaX AI and AI Playlist links now go straight to Home.' },
    ],
  },
  '1.3.0': {
    title: 'VinaX is now AI-free: VinaX AI and every AI feature are gone',
    changes: [
      { type: 'improved', text: 'VinaX AI, AI Playlist and the AI DJ are gone. Everything that picks your music now works on your phone or computer, with nothing sent to any AI service.' },
      { type: 'improved', text: 'AI Radio is now simply Radio: start it from a mood, an artist, a song or a station.' },
      { type: 'improved', text: 'The tab bar has four places: Home, Discover, Search and Library.' },
      { type: 'improved', text: 'Old AI chats, saved prompts and AI settings are erased from your device the first time you open this version.' },
    ],
  },
  '1.2.9': {
    title: 'VinaX AI waits longer for a picked model; lighter model checks',
    changes: [
      { type: 'improved', text: 'VinaX AI waits longer for a model you picked, so slow-starting models answer instead of failing.' },
      { type: 'improved', text: 'The background model checks are much lighter, leaving the free AI quotas for listeners.' },
    ],
  },
  '1.2.8': {
    title: 'VinaX AI\'s menu lists only the models that answered, from now',
    changes: [
      { type: 'improved', text: 'VinaX AI\'s model menu now lists only the 39 chat models that answered in a full test, plus Auto.' },
      { type: 'improved', text: 'Image creation stays hidden until an image model works again.' },
      { type: 'improved', text: 'Voices and speech-to-text offer only the models that answered.' },
    ],
  },
  '1.2.7': {
    title: 'VinaX AI lists only the models that answer',
    changes: [
      { type: 'improved', text: 'VinaX AI\'s model menu now shows only models that answer, checked automatically.' },
      { type: 'improved', text: 'Image creation is hidden while no image model is working, and returns by itself when one does.' },
      { type: 'improved', text: 'Voices and speech-to-text use only working models.' },
    ],
  },
  '1.2.6': {
    title: 'Trending playlists, fuller Charts, and lyrics in English letters',
    changes: [
      { type: 'new', text: 'Home has a new Trending playlists shelf.' },
      { type: 'improved', text: 'Charts now shows longer lists of trending playlists, trending albums, new albums and featured playlists.' },
      { type: 'new', text: 'Lyrics can be shown in English letters, set in Settings or with Romanized on the Lyrics page.' },
      { type: 'improved', text: 'Home loads its catalogue shelves with fewer requests.' },
    ],
  },
  '1.2.5': {
    title: 'Charts, moods and genres, radio stations and podcasts',
    changes: [
      { type: 'new', text: "Home and Charts show the catalogue's real trending songs, new releases, top charts and featured playlists." },
      { type: 'new', text: 'Browse more than 40 moods and genres, each with its top playlists and songs in your language.' },
      { type: 'new', text: 'New Podcasts section, and radio stations to tune into, including radio for any artist.' },
      { type: 'new', text: 'Albums get a More like this shelf, and Search shows what people are searching for right now.' },
    ],
  },
  '1.2.4': {
    title: 'Back to the 1.0.2 code: undo the changes of Oct 28 and 29',
    changes: [
      { type: 'improved', text: 'Back to the music setup from 1.0.2.' },
    ],
  },
  '1.2.3': {
    title: 'Serve artwork and audio from media.vinaxmusic.online',
    changes: [
      { type: 'improved', text: 'Serve artwork and audio from media.vinaxmusic.online.' },
    ],
  },
  '1.2.2': {
    title: 'Hide the music provider\'s links from the browser',
    changes: [
      { type: 'fixed', text: 'Song, album and artist answers no longer carry links to the music provider\'s own pages.' },
      { type: 'improved', text: '/api/cat now passes every music API answer through cleanWrapperBody (in functions/api/cat/[[path]].ts). The source\'s page links (the url fields of songs, albums and artists) become empty strings. The app never reads them, but they showed…' },
      { type: 'new', text: 'New optional Worker var CATALOG_MEDIA_BASE (commented out in wrangler.toml). When it is set, /api/cat moves the music API\'s media links from its own host (https://musicapi.vinaxmusic.online/media/…) to that origin, so the API\'s host never…' },
      { type: 'new', text: 'The env check and docs/operations.md list the new var.' },
    ],
  },
  '1.2.1': {
    title: 'Share cards draw artwork from the music API directly',
    changes: [
      { type: 'improved', text: 'The music API now serves artwork from its own /media route, which the.' },
    ],
  },
  '1.2.0': {
    title: 'Bring music back through VinaX\'s own music API',
    changes: [
      { type: 'improved', text: 'Music is back: search, Flow, charts, albums, artists, playlists and playback work again, served by VinaX\'s own music API.' },
      { type: 'improved', text: 'Your Library, history and queue are kept again, and sync with your account.' },
      { type: 'improved', text: 'Shared playlists, profiles, Listen Together rooms and Home banners show songs again.' },
    ],
  },
  '1.1.0': {
    title: 'Remove every music provider: no catalogue, no saved songs',
    changes: [
      { type: 'improved', text: 'VinaX no longer streams or searches music: every music provider was removed.' },
      { type: 'improved', text: 'Songs saved on this device (Library, playlists, history, queue and downloads) are cleared the first time the app opens.' },
      { type: 'improved', text: 'Shared playlists, profiles and Listen Together rooms no longer show songs.' },
      { type: 'improved', text: 'Home banners that pointed at a song, album, playlist or artist are gone.' },
    ],
  },
  '1.0.2': {
    title: 'Console: merge existing duplicate listeners, and an SEO tab',
    changes: [
      { type: 'improved', text: 'Fold the duplicate listener rows already in the console.', audience: 'admin' },
      { type: 'improved', text: 'Console: an SEO tab.', audience: 'admin' },
      { type: 'improved', text: 'Overview: indexable pages, every sitemap the index lists (URL counts,.' },
      { type: 'improved', text: 'Page audit: Home, key routes, mood × language hubs and the first song,.' },
    ],
  },
  '1.0.1': {
    title: 'Console lists each listener once, however many devices they sign in on',
    changes: [
      { type: 'improved', text: 'Sign-in sends the install id too: the device row the browser WILL report.' },
      { type: 'improved', text: 'The app re-checks the session the moment a signed-in device first gets.' },
      { type: 'improved', text: 'Every device row now carries its account (listeners.account_id, filled.' },
      { type: 'improved', text: 'The directory is one row per person: a signed-in listener\'s devices fold.' },
    ],
  },
  '1.0.0': {
    title: 'VinaX V2 1.0 — a new Up Next, playlists in full, faster sign-in',
    changes: [
      { type: 'new', text: 'Up Next is rebuilt: it follows the songs you chose this session, puts your liked songs and artists first, and stays in your language and mood.' },
      { type: 'improved', text: 'No more repeats: a song you heard in the last three days is not queued again on its own, and the same artist never comes back within four songs.' },
      { type: 'improved', text: 'Playlists and albums play to the end, in order or shuffled; Up Next carries on after the last song in the same direction.' },
      { type: 'fixed', text: 'Signing in on a new browser with an account you already use no longer starts you over as a new listener: your library comes back.' },
    ],
  },
};

/**
 * Releases before VinaX V2 (1.x to 15.x), kept for the history and for
 * backups that name an old version. Structured from 2.0.0; older versions use
 * the plain string arrays in CHANGELOG below.
 */
export const CHANGELOG_CLASSIC: Record<string, VersionInfo> = {
  '15.0.1': {
    title: 'Home crashed when /api/follow answered without a list',
    changes: [
      { type: 'fixed', text: 'The e2e harness answers every /api/* call with {}: getFollowing returned.' },
    ],
  },
  '15.0.0': {
    title: 'VinaX 15: six new app styles and 24 listener features #major',
    changes: [
      { type: 'new', text: 'Six new app styles, each in the design language of a music app listeners know (#major).' },
      { type: 'improved', text: 'docs/app-styles.md is the design contract per style.' },
      { type: 'new', text: 'Fonts: Inter, Figtree and Roboto added (SIL OFL); Eczar and Big Shoulders.' },
      { type: 'improved', text: 'Legacy ids map to their replacements (LEGACY_TEMPLATES in utils/theme.ts,.' },
    ],
  },
  '14.0.6': {
    title: 'Vinax 15',
    changes: [
      { type: 'new', text: 'Six new app styles, each in the design language of a music app listeners know (#major).' },
      { type: 'improved', text: 'docs/app-styles.md is the design contract per style.' },
      { type: 'new', text: 'Fonts: Inter, Figtree and Roboto added (SIL OFL); Eczar and Big Shoulders.' },
      { type: 'improved', text: 'Legacy ids map to their replacements (LEGACY_TEMPLATES in utils/theme.ts,.' },
    ],
  },
  '14.0.5': {
    title: 'Diagnose: prove the catalogue secret is in use and no provider is named in the bundle',
    changes: [
      { type: 'improved', text: 'diagnose: prove the catalogue secret is in use and no provider is named in the bundle.' },
    ],
  },
  '14.0.4': {
    title: 'Catalogue providers live in a Worker secret; the app knows only /api/cat',
    changes: [
      { type: 'improved', text: 'Six looks that really differ, and live listening that really works.' },
      { type: 'improved', text: 'Each of the six app styles now has its own page structure, not just its colours: Pulse lists, Marquee leads with the picture, Sangam spreads out, Nocturne glows from the top, Vibe turns everything into bubbles, Aura stays calm glass.' },
      { type: 'improved', text: 'Now Playing wears the style too: a square photograph in Pulse, a glowing frame in Nocturne, a warm plinth in Sangam, a circle in Vibe.' },
      { type: 'improved', text: 'Anonymous usage sharing is now on by default (which song is playing, city-level location, no account), so the owner can see who is listening; untick it at the welcome or switch it off in Settings → Region & privacy.' },
    ],
  },
  '14.0.3': {
    title: 'Six looks that really differ, and live listening that really works',
    changes: [
      { type: 'improved', text: 'Six looks that really differ, and live listening that really works.' },
      { type: 'improved', text: 'Each of the six app styles now has its own page structure, not just its colours: Pulse lists, Marquee leads with the picture, Sangam spreads out, Nocturne glows from the top, Vibe turns everything into bubbles, Aura stays calm glass.' },
      { type: 'improved', text: 'Now Playing wears the style too: a square photograph in Pulse, a glowing frame in Nocturne, a warm plinth in Sangam, a circle in Vibe.' },
      { type: 'improved', text: 'Anonymous usage sharing is now on by default (which song is playing, city-level location, no account), so the owner can see who is listening; untick it at the welcome or switch it off in Settings → Region & privacy.' },
    ],
  },
  '14.0.2': {
    title: 'Auto release: markers count only in the subject, never in the description',
    changes: [
      { type: 'improved', text: 'The first automatic release (merge of #151) was skipped: the squash.' },
    ],
  },
  '14.0.1': {
    title: 'The VinaX logo is back',
    changes: [
      { type: 'fixed', text: 'The festival logo has gone: the VinaX mark is back on the website, in browser tabs, on the installed web app and as the Android app icon.' },
      { type: 'fixed', text: 'Behind the scenes: the owner console’s Listeners page could not load its list; it does now.' },
    ],
  },
  '14.0.0': {
    title: 'VinaX remembers again',
    changes: [
      { type: 'new', text: 'Sign-in sync is back: your library, playlists, history and settings follow your Google account to every device, and two devices merge instead of overwriting each other.' },
      { type: 'new', text: 'Listen Together rooms, feedback, the handle you chose and notifications all work again, on a database built fresh for this release.' },
      { type: 'improved', text: 'The owner console behind VinaX was rebuilt around the new database: live listening, analytics, feedback, a settings editor, notifications and the database itself, in one place.' },
      { type: 'improved', text: 'Privacy, in one line: coarse country and city, never your address; usage events are kept for 180 days; delete your data from Settings and everything about you leaves the server.' },
    ],
  },
  '13.9.0': {
    title: 'Browse first, a full-screen video canvas, and every listener in the console',
    changes: [
      { type: 'new', text: 'On the website you can now explore before signing in: Explore, Discover, Charts, Search and every song, album and artist page open without an account. Tap play, like or save and VinaX asks you to sign in right there, then carries on with what you tapped.' },
      { type: 'new', text: 'A full-screen video canvas: the ⤢ button on Now Playing takes the clip to the whole screen, like a music video. Tap once for the controls, double-tap anywhere to like the song with a heart where you tapped, and a heart button sits beside the title.' },
      { type: 'new', text: 'Video quality: the canvas plays the best rendition the source has for your screen, with a quality chip (540p today) and a menu to pin one. Full HD 1080p and 4K switch on by themselves the day the source publishes them.' },
      { type: 'fixed', text: 'The owner console now shows Android and web listeners: Overview and Listeners split every signed-in account and usage device by platform, and the Listeners list can be filtered to Android, web or iOS.' },
    ],
  },
  '13.8.1': {
    title: 'Behind-the-scenes fixes',
    changes: [
      { type: 'fixed', text: 'Server updates from 13.8 now reach the app: a check that stopped them going out has been fixed.' },
    ],
  },
  '13.8.0': {
    title: 'A rebuilt control room behind VinaX',
    changes: [
      { type: 'improved', text: 'The owner console behind VinaX was rebuilt from scratch: sixteen clear pages instead of seventy, every one working against the new database, so problems you report get spotted and fixed faster.' },
      { type: 'fixed', text: 'Behind the scenes: switching an announcement or banner off now really turns it off, and a few health checks that always showed an error now report correctly.' },
    ],
  },
  '13.7.4': {
    title: 'Get the app, from your phone’s browser',
    changes: [
      { type: 'new', text: 'Listening on your phone’s browser? A bar at the top now offers the VinaX Android app, or on an iPhone shows how to add VinaX to your Home Screen. Tap × to hide it for a week.' },
    ],
  },
  '13.7.3': {
    title: 'Notifications on Android, fixed',
    changes: [
      { type: 'fixed', text: 'The daily song pick now reaches the Android app — before, it only went to browsers.' },
      { type: 'fixed', text: 'A notification that arrives while VinaX is open now shows, and Android asks for notification permission once instead of several times at start-up, so the app no longer misses its chance to sign up for notifications.' },
      { type: 'improved', text: 'Android notifications have their own “Song picks & news” channel, the VinaX V in the status bar and the VinaX colour.' },
      { type: 'fixed', text: 'Opening VinaX on Android again picks up notifications you turned on in Android Settings, without a restart.' },
    ],
  },
  '13.7.2': {
    title: 'A Dussehra logo and a living backdrop',
    changes: [
      { type: 'new', text: 'A Dussehra VinaX logo — Rama’s bow and arrow, a wreath of Jammi leaves and a marigold toran — on the app, the website and the Android home screen.' },
      { type: 'new', text: 'A living Dussehra backdrop: Rama draws his bow, the arrow strikes Ravanasura, the fire flares and crackers burst while Jammi leaves drift down. It stays still when reduced motion or data saver is on.' },
    ],
  },
  '13.7.1': {
    title: 'Happy Dussehra & Ayudha Pooja',
    changes: [
      { type: 'new', text: 'A festive VinaX logo for Dussehra and Ayudha Pooja, from today until 21 October.' },
      { type: 'improved', text: 'The Dussehra theme and greeting now run through Ayudha Pooja on 21 October.' },
    ],
  },
  '13.7.0': {
    title: 'Better search, steadier AI picks',
    changes: [
      { type: 'improved', text: 'Search puts the best match first — "arijit" now leads with Arijit Singh — and the All tab shows more songs.' },
      { type: 'fixed', text: 'The Songs list no longer repeats the same song several times, and scrolling long results is smoother.' },
      { type: 'fixed', text: 'A VinaX AI model you picked is no longer switched back to Auto when the model list is slow to load; you are asked to try again instead.' },
      { type: 'improved', text: 'The Privacy page now explains the sign-in details your account keeps (city, device and app version) and who can see them.' },
    ],
  },
  '13.6.4': {
    title: 'Every new listener shows in the console',
    changes: [
      { type: 'fixed', text: 'User Management now lists everyone who signs in, not only listeners who chose to share usage, so new sign-ups and their counts show up straight away.' },
      { type: 'improved', text: 'A listener who shares usage after signing in is counted once, and the console shows when each account was last active.' },
    ],
  },
  '13.6.3': {
    title: 'Steadier release checks',
    changes: [
      { type: 'fixed', text: 'The search-as-you-type check that runs before every release no longer fails at random, so fixes are not held up by false alarms.' },
    ],
  },
  '13.6.2': {
    title: 'Easier with a screen reader and voice control',
    changes: [
      { type: 'fixed', text: 'Language and mood tiles, the VinaX logo, the Listen Together link and the ⌘K button are now named by the words you see on them, so voice control finds them when you say what is on screen.' },
      { type: 'fixed', text: 'VinaX AI marks its chat as the main part of the page, and an empty Queue still has a title, so screen readers can jump straight to them.' },
      { type: 'improved', text: 'Every update is now checked for accessibility problems on 15 pages in both themes and on a phone before it reaches you.' },
    ],
  },
  '13.6.1': {
    title: 'Tested in a real browser',
    changes: [
      { type: 'improved', text: 'Every VinaX update now goes through more than a hundred checks in a real browser before it reaches you: Home, search, the queue, Listen Together, VinaX AI, your library, festivals and sign-in.' },
    ],
  },
  '13.6.0': {
    title: 'Songs, albums and artists you can share',
    changes: [
      { type: 'new', text: 'The most-played songs in every language, with their albums and artists, have their own pages you can open without an account: who sang it, who made the music, the album, the release date and the tracklist.' },
      { type: 'improved', text: 'Links to those songs, albums and artists show the right title and cover when you share them.' },
      { type: 'fixed', text: 'Search engines are no longer told about thousands of song links that only showed the home page.' },
    ],
  },
  '13.5.0': {
    title: 'Look around before you sign in',
    changes: [
      { type: 'new', text: 'Charts, Top songs, Discover, Moods, Movie music and every language page can be read without an account, with a Sign in card for when you want to listen.' },
      { type: 'new', text: 'The sign-in page has a Browse section that opens those pages.' },
      { type: 'improved', text: 'VinaX checks in with the server less often while it sits open, so it uses less data in the background.' },
      { type: 'fixed', text: 'Search engines now see each page’s own address and text, so VinaX pages can show up properly in search results.' },
    ],
  },
  '13.4.0': {
    title: 'Your profile, one tap away',
    changes: [
      { type: 'new', text: 'Tap your profile picture for a menu with your account, taste profile, listening stats and data, the app settings you change most, and Sign out.' },
      { type: 'new', text: 'Settings has a Profile section at the top: your Google account, what syncs, Sign out and Delete account.' },
      { type: 'improved', text: 'The sign-in page shows what you get on one side and how VinaX stays free on the other, so you see it all without scrolling.' },
      { type: 'improved', text: 'About, Help, Get the app and Copyright open without signing in, like Privacy and Terms.' },
      { type: 'fixed', text: 'Sign out works. A background account check could sign you straight back in a moment later.' },
      { type: 'fixed', text: 'VinaX no longer checks your account over and over while it is open. It checks once per visit, so pages load faster and use less data.' },
    ],
  },
  '13.3.0': {
    title: 'A welcome that answers your questions',
    changes: [
      { type: 'new', text: 'The sign-in page now explains VinaX before you sign in: what you get, how it stays free, exactly what signing in with Google shares, what stays on your device, and answers to common questions.' },
      { type: 'improved', text: 'No ads on the sign-in page — and it says plainly where the website’s one labelled ad does and doesn’t appear.' },
      { type: 'fixed', text: 'Search results, the loading screen and Settings no longer say VinaX needs no login. It needs one Google sign-in, and still costs nothing.' },
      { type: 'fixed', text: 'If Google’s sign-in button can’t load, the sign-in page now says why and offers Try again, instead of pointing you to Settings you can’t reach yet.' },
      { type: 'fixed', text: 'About VinaX on Home now says your history and taste profile sync with your account, as they have since VinaX 13.' },
    ],
  },
  '13.2.0': {
    title: 'Six styles, six voices',
    changes: [
      { type: 'fixed', text: 'VinaX now always uses its own lettering. On phones with a custom system font, most of the app used to appear in that font instead.' },
      { type: 'new', text: 'Each app style has its own title lettering: compact and bold in Pulse, a warm serif in Sangam, lighter in Nocturne, tall cinema-sign letters in Marquee, round and bubbly in Vibe. Aura keeps the clean house face.' },
      { type: 'improved', text: 'The style picker shows every name in its own lettering, so you can see the difference before you choose.' },
      { type: 'fixed', text: 'Song titles no longer show through the mini player and the tab bar, and Pulse and Marquee keep their solid bars in the light theme.' },
      { type: 'improved', text: 'Jump back in shows song titles on two lines instead of cutting them short, and Home’s play, AI Radio and Surprise me buttons sit on one row on phones.' },
      { type: 'improved', text: 'AI Radio understands more of how you ask: “relaxing Telugu songs for studying”, “songs like Sid Sriram”, “nostalgic Hindi hits” or “surprise me”.' },
      { type: 'improved', text: 'Trending now in VinaX AI shows each story once, says how long ago it was seen, and drops stories older than a day.' },
    ],
  },
  '13.1.0': {
    title: 'VinaX 13.1 “1.3.VinaXCW”: sign-in that works, a calmer canvas, a visible sleep timer',
    changes: [
      { type: 'fixed', text: 'Sign in with Google works on Android again: tapping the button opens the account sheet and completes.' },
      { type: 'fixed', text: 'Picking an app style no longer flashes an empty screen or stutters on phones — the new look snaps into place.' },
      { type: 'new', text: 'The sleep timer shows where you can see it: a live countdown on the player’s clock, and “Sleeps in 14 min” on the playback notification.' },
      { type: 'improved', text: 'The video canvas fills the whole screen on every device: a clip that fits your screen plays edge to edge, and one that doesn’t plays whole over its own soft glow — no more zoomed-in crops.' },
      { type: 'improved', text: 'Up next leans a little more into your own taste, and a song continuation on a flaky network arrives in about two seconds instead of seven.' },
    ],
  },
  '13.0.0': {
    title: 'VinaX 13: your music, on every device',
    changes: [
      { type: 'new', text: 'Sign in with your Google account to use VinaX. It takes one tap, and your Google photo becomes your profile picture.' },
      { type: 'new', text: 'Your library, playlists, history, taste profile and settings now follow your account: sign in on another phone or computer and they are there.' },
      { type: 'new', text: '“Made for you” on Home builds a personal mix from your own taste in one tap. When the AI’s free daily allowance runs out, VinaX builds it on your device instead.' },
      { type: 'fixed', text: 'Switching app styles no longer makes the page jump under your finger.' },
      { type: 'fixed', text: 'Your daily mix now carries the name of the app style you use, instead of always saying “Aura”.' },
    ],
  },
  '12.2.1': {
    title: 'Your username, shown again',
    changes: [
      { type: 'fixed', text: 'Settings → Your data shows your username again when you are not signed in, with the option to keep it with a Google account.' },
    ],
  },
  '12.2.0': {
    title: 'Sign in with Google (optional)',
    changes: [
      { type: 'new', text: 'You can now sign in with Google — on the welcome screen or in Settings → Your data. It’s optional: listening never needs an account.' },
      { type: 'improved', text: 'Signing in keeps your username with your Google account. Sign out or delete the account any time in Settings.' },
      { type: 'improved', text: 'The welcome is shorter: just your name, no username to pick and no “are you a person” check.' },
      { type: 'improved', text: 'The Android app moves to a new identity, so it installs alongside the old one. Move your library with Settings → Your data → Move to a new device, then remove the old app.' },
    ],
  },
  '12.1.0': {
    title: 'Pictures in VinaX AI',
    changes: [
      { type: 'new', text: 'Ask for pictures — “bmw car images”, “photos of the Taj Mahal” — and VinaX AI shows them as cards with captions, right above its answer.' },
      { type: 'new', text: 'Type just a name, like “ktm”, and VinaX AI shows pictures, says what it most likely means and offers what you might want to know next.' },
      { type: 'fixed', text: '“Thought for 12s” now shows how long the model actually reasoned.' },
    ],
  },
  '12.0.0': {
    title: 'VinaX AI 12: research, reasoning and faster hellos',
    changes: [
      { type: 'new', text: 'Deep research: switch it on in the + menu and VinaX AI plans the research, runs several web searches and writes a longer report with every fact linked to its source.' },
      { type: 'new', text: 'See how VinaX AI reasons: when a model thinks before answering, its reasoning shows while it works, then folds away as “Thought for 12s” — tap to read it again.' },
      { type: 'new', text: 'Answers that use the web can show pictures from the search, and every source now shows its site’s logo.' },
      { type: 'improved', text: 'Answers are easier to scan: the point first, key terms in bold, and short lists when something has parts.' },
      { type: 'improved', text: 'New chats get a short, clear title, like “BMW meaning explained”.' },
      { type: 'improved', text: 'Saying hi, thanks or bye gets a reply straight away.' },
    ],
  },
  '11.9.0': {
    title: 'Trending now in VinaX AI',
    changes: [
      { type: 'new', text: 'A new chat in VinaX AI now shows what’s trending: the latest India news and tech headlines, refreshed through the day.' },
      { type: 'new', text: 'Tap a headline and VinaX AI looks up the latest on that story for you, with its sources.' },
    ],
  },
  '11.8.1': {
    title: 'Watch VinaX AI search',
    changes: [
      { type: 'new', text: 'While VinaX AI searches the web you can follow along: it shows what it is searching for, then how many results it found and from which sites, before the answer starts.' },
      { type: 'improved', text: 'Answers built on a web search now point to their sources right in the text: tap a source chip to open the page.' },
      { type: 'fixed', text: 'Ask about a website — just type its address — and VinaX AI looks it up instead of saying it can’t browse the web.' },
      { type: 'improved', text: 'Answers that use a web search stick to what the results say, and say so when the results don’t cover your question.' },
    ],
  },
  '11.8.0': {
    title: 'VinaX AI can look things up',
    changes: [
      { type: 'new', text: 'Ask VinaX AI about something happening now — news, scores, prices, release dates, the weather — and it can search the web before answering, whichever model is replying. The pages it used appear under the reply, and the answer points to them as [1], [2].' },
      { type: 'improved', text: 'Follow-up questions like "when is it releasing?" search for what you were just talking about.' },
      { type: 'improved', text: 'When a search is not available, VinaX AI still answers and says when its information about recent events may be out of date.' },
    ],
  },
  '11.7.4': {
    title: 'VinaX AI, written for listeners',
    changes: [
      { type: 'improved', text: 'VinaX AI talks like a knowledgeable friend: plain, natural replies by default, lists and tables only when they really help, and code always in proper code blocks. It answers first and asks at most one question.' },
      { type: 'improved', text: 'It is more careful with facts — it would rather say "I’m not sure" than guess a song, an artist, a lyric or a release year, and it won’t reproduce copyrighted lyrics.' },
      { type: 'improved', text: 'With Kid mode on, VinaX AI keeps every answer friendly and age-appropriate.' },
      { type: 'improved', text: 'The model answering each reply is shown on the reply itself; VinaX AI no longer claims to be one particular model.' },
    ],
  },
  '11.7.3': {
    title: 'VinaX AI, with a clearer character',
    changes: [
      { type: 'improved', text: 'VinaX AI now follows one clear set of principles: honest first, genuinely helpful, warm and direct. It gives a real answer before asking questions, says plainly when it is unsure, and never makes up facts or sources.' },
      { type: 'improved', text: 'Replies match the question — short for quick ones, thorough for big ones — without filler or needless disclaimers, and it pushes back politely when something is off.' },
      { type: 'improved', text: 'On divisive topics it lays out the main views fairly, and it responds with care if someone seems to be going through a hard time.' },
    ],
  },
  '11.7.2': {
    title: 'Notifications you can turn on',
    changes: [
      { type: 'new', text: 'After your second song, VinaX offers to turn on notifications — one tap, and your browser or phone asks for permission. Say not now and it waits a week.' },
      { type: 'fixed', text: 'The Android app can now ask for notification permission from Settings → Notifications. Before, that page had no way to turn them on, and if they are blocked it tells you where to switch them back on.' },
      { type: 'fixed', text: 'The notifications card on Home works in the Android app too, and comes back after two weeks instead of disappearing for good after "Not now".' },
      { type: 'fixed', text: 'Messages from VinaX now reach you while the app is already open. Before, you only saw a new message after fully reopening the app.' },
      { type: 'improved', text: 'Those messages stay on screen long enough to read and have an Open button, instead of flashing past and jumping to another page on their own.' },
      { type: 'fixed', text: 'Two notifications in a row no longer quietly replace each other — each one now shows.' },
    ],
  },
  '11.7.1': {
    title: 'Notifications that arrive',
    changes: [
      { type: 'fixed', text: 'Notifications could stop reaching you on the web even though you had turned them on. Your browser said yes, but VinaX never heard back that it was set up, and nothing tried again. If you have allowed notifications, VinaX now checks in each time you open it and sets them up again when needed.' },
      { type: 'fixed', text: 'Settings only shows notifications as on once they really are set up, so it no longer says "on" for a device that was never connected.' },
      { type: 'fixed', text: 'In the Android app, a failed step in setting up notifications is now retried and reported instead of failing silently.' },
      { type: 'fixed', text: 'Opening VinaX at the address without "www" now takes you to the full site, where sign-up for notifications and everything else that talks to VinaX works.' },
    ],
  },
  '11.7.0': {
    title: 'AI that stops repeating itself',
    changes: [
      { type: 'fixed', text: 'Up next, Radio, the AI DJ and the AI Playlist kept bringing back the same songs. VinaX remembers what you have heard so it can move on, but that memory filled up with every song Home showed you and pushed out the ones you actually played, skipped or said no to. It now holds far more and never lets a glance at Home push out a song you played.' },
      { type: 'fixed', text: 'Asking the AI Playlist for the same idea twice, such as "telugu sad songs", read the same catalogue pages every time. Every new request for an idea now reads further into the catalogue, not only when you tap Regenerate.' },
      { type: 'fixed', text: 'Songs you locked or rejected in a playlist were sometimes forgotten by the curator once your playlist history grew long. They are always passed on now.' },
      { type: 'improved', text: 'AI playlists are ranked for you, not just for the words you typed. Two people asking for the same thing now get different lists, led by the singers each of them actually listens to, and artists you keep skipping drop down.' },
      { type: 'improved', text: 'The AI treats your favourites as a guide rather than a setlist. It looks for songs near what you love that you probably have not heard yet, and each request draws on a different slice of your favourites instead of the same eight every time.' },
      { type: 'improved', text: 'VinaX AI remembers what it suggested in your other recent chats, so a new chat does not open with the same songs.' },
      { type: 'improved', text: 'DJ remix, folk and devotional sets and playlists now draw from deeper in the catalogue instead of always starting with the same twenty songs.' },
    ],
  },
  '11.6.0': {
    title: 'A festival you can feel',
    changes: [
      { type: 'fixed', text: 'The thin coloured line across the very top of the app during a festival is gone. It read as a stray browser line above the page rather than as part of the day \u2014 the festival now lives in the backdrop. The greeting card lost the same hard edge and opens with a wash of the day\u2019s colours instead.' },
      { type: 'improved', text: 'The backdrop is alive rather than still: the glow breathes, the pattern behind the page drifts, the emblem floats, and petals, sparks and snow now sway and tumble on the way past instead of sliding straight down.' },
      { type: 'improved', text: 'Each big day gets the thing it is known for. Lamps lit in a row along the bottom for Diwali, Karthika Masam and Guru Nanak Jayanti. Fireworks for New Year, Dussehra and Ganesh Chaturthi. Clouds of colour for Holi, Bathukamma and Children\u2019s Day. A sky of stars for Maha Shivaratri and Christmas. Lanterns strung overhead for Eid, Bakrid and Vaikunta Ekadasi.' },
      { type: 'improved', text: 'The greeting card arrives with the day in its own colours \u2014 the emblem inside a ring of light, and one burst that plays and clears.' },
      { type: 'improved', text: 'Home offers the festival that is actually on. During Diwali the shelf is Diwali songs, not a generic Festival Specials; the greeting strip says Play Diwali songs and, for a festival that runs several days, which day today is.' },
      { type: 'improved', text: 'None of it moves if you have asked for less motion or turned on data saver, and all of it stops while the tab is in the background.' },
    ],
  },
  '11.5.3': {
    title: 'A chunk that fails to load stays quiet',
    changes: [
      { type: 'fixed', text: 'When a part of the app that loads in the background could not be fetched \u2014 a stale copy on the device, a dropped connection mid-download \u2014 VinaX reported its own failure as an app error. Those background loads are optional by design, so a missed one is now simply skipped instead of raising an error nobody can act on.' },
    ],
  },
  '11.5.2': {
    title: 'The download has a name',
    changes: [
      { type: 'improved', text: 'Owner console \u2014 User Management lists a Profile download column, so the button that saves a listener\u2019s page says what it is instead of sitting unlabelled beside Delete.' },
    ],
  },
  '11.5.1': {
    title: 'A listener profile you can keep',
    changes: [
      { type: 'improved', text: 'Owner console \u2014 Profile now downloads the listener\u2019s page itself: who they are, their counts, their top songs with the play bars, their languages and their recent activity, in one file to keep, send or print. JSON and Activity (CSV) sit beside it for data work.' },
    ],
  },
  '11.5.0': {
    title: 'Home scrolls the way it should',
    changes: [
      { type: 'fixed', text: 'Home could stop scrolling on a phone and sit stuck at the top. An invisible layer left behind by an outside script was swallowing the swipe; VinaX now passes the swipe through to the page, so Home always moves.' },
      { type: 'fixed', text: 'A swipe inside a panel \u2014 notifications, the welcome, any sheet \u2014 now scrolls that panel instead of being taken as a pull-to-refresh, and a sideways swipe across a row of cards stays sideways instead of turning into a pull halfway through.' },
      { type: 'fixed', text: 'The bottom of every page now leaves exactly as much room as the player and the tab bar really take: the last section is no longer hidden behind them, and there is no empty gap when nothing is playing.' },
      { type: 'improved', text: 'Owner console \u2014 User Management can download a listener\u2019s full record: Profile on any row, or Download profile and Activity (CSV) inside their details. Download listeners (CSV) saves the whole list, every page, not just the one on screen. The on-device taste profile is never uploaded, so it is not in the file.' },
    ],
  },
  '11.4.0': {
    title: 'Real logos, and a mic that works',
    changes: [
      { type: 'new', text: 'Every model in VinaX AI now shows the real logo of the company that made it — in the model list, on the model button, on each answer and in the greeting — so you always know whose model is talking. The logos of the services that run the models are the real ones too.' },
      { type: 'fixed', text: 'Voice chat could sit on “Listening…” forever when the browser was using a microphone that sends no sound (such as a virtual audio cable). VinaX now notices, switches to a microphone that works and tells you which one.' },
      { type: 'new', text: 'Settings → Voice → Microphone: choose which microphone the mic button and voice chat use.' },
    ],
  },
  '11.3.1': {
    title: 'Voice that hears you',
    changes: [
      { type: 'fixed', text: 'Live voice chat and the mic button could hear you but write nothing (“Voice input didn’t hear anything”). They now record you and turn your words into text on VinaX’s own speech service, so they work in any current browser. Voice chat notices when you stop talking, answers, and reads the reply aloud; talk over it to interrupt.' },
      { type: 'improved', text: 'The mic records until you tap it again, then fills in the text. Prefer the browser’s own recognition? Choose “This device” under Settings → Voice → Dictation.' },
    ],
  },
  '11.3.0': {
    title: 'Ask in several chats at once',
    changes: [
      { type: 'new', text: 'VinaX AI no longer makes you wait: while one chat is still writing its answer, open another chat (or start a new one) and ask there. Chats that are still writing show three moving dots in the list.' },
      { type: 'improved', text: 'Every chat is kept. VinaX AI used to keep only your newest 50 chats on this device; now it keeps them all, and only if your device runs out of space are the oldest unpinned ones left out.' },
    ],
  },
  '11.2.0': {
    title: 'VinaX AI: your model, your voice, your sources',
    changes: [
      { type: 'fixed', text: 'When you pick a model, that model answers. Before, if it was busy or out of free requests, another provider’s model answered in its place without saying so. Now the reply tells you why your model couldn’t answer and offers Retry, two other models from the same provider, or Auto.' },
      { type: 'fixed', text: 'Edit no longer starts a new chat. The message turns into a box right where it is; send it and the answer is redone in the same chat. Your earlier version is kept, so you can flip between them with ‹ 1 / 2 ›.' },
      { type: 'new', text: 'Voice chat speaks in the voice you choose. Pick a voice right from voice chat or Settings, grouped by provider and model, and tap the play button next to any voice to hear it first. If that voice is out of requests, your device’s voice takes over and a short note says so.' },
      { type: 'new', text: 'Web answers show where each fact came from: a small chip with the publication’s name at the end of the sentence, and a Sources button that lists every page used. While it looks things up, the reply says “Searching the web”.' },
      { type: 'new', text: 'More free models: a fifth provider joins the model menu, with no extra setup.' },
    ],
  },
  '11.1.1': {
    title: 'You can see the check now',
    changes: [
      { type: 'improved', text: 'The quick person check is now always visible under the username when you set up VinaX. It usually ticks itself; tap it if it asks.' },
    ],
  },
  '11.1.0': {
    title: 'A quiet check against fake accounts',
    changes: [
      { type: 'new', text: 'Choosing your username now includes a quick check that you are a person, so scripts cannot grab usernames in bulk. Almost everyone sees nothing; if the check needs a tap, a small box appears under the username.' },
      { type: 'improved', text: 'If the check cannot finish, the welcome still carries on and VinaX confirms your username later, as it already does when you are offline.' },
    ],
  },
  '11.0.4': {
    title: 'Music now comes from our own address',
    changes: [
      { type: 'improved', text: 'Songs, search and videos now load from VinaX’s own music server address instead of a borrowed one. Nothing changes in how you use the app.' },
    ],
  },
  '11.0.3': {
    title: 'Easier to find',
    changes: [
      { type: 'fixed', text: 'On days the server was busy, search engines could not read VinaX’s crawl rules at the site’s bare address and stopped visiting the site altogether, so new songs and pages were not picked up. That address now always forwards to the www address straight away, whatever the server is doing.' },
    ],
  },
  '11.0.2': {
    title: 'Steadier mornings',
    changes: [
      { type: 'fixed', text: 'Search, Home and VinaX AI could stop working for the rest of the day, most often from mid-morning: automated traffic on song, album and artist pages used up the server’s daily allowance. Those pages now open straight from the app, so they no longer use that allowance and the server stays available to you all day.' },
    ],
  },
  '11.0.1': {
    title: 'Search suggestions keep your pick',
    changes: [
      { type: 'fixed', text: 'Search suggestions: on a slow phone or network, pressing Enter on a song you had picked with the arrow keys could start a text search instead, because new suggestions had arrived and shifted the list. The highlight now stays on the row you chose.' },
    ],
  },
  '11.0.0': {
    title: 'Six new looks, redrawn festival themes and a steadier VinaX AI',
    changes: [
      { type: 'new', text: 'App styles: six complete looks for VinaX, in Settings → Appearance → App style. Aura (the new default) is clean glass with large titles; Pulse is dense and flat; Sangam is the warm plum and marigold you know; Nocturne is midnight gradients and glow; Marquee is true black with big pictures; Vibe is round, bold and springy. Each one changes the colours, type, shapes, the tab bar, the player and how pages move. Your music, library and settings stay exactly as they are.' },
      { type: 'improved', text: 'Every style works in Dark, Light and Black, and with any accent colour. The first accent swatch is now the style’s own colour, and Marigold is there as a colour of its own, so you can keep it in any style. If you want the look from before this update, pick Sangam.' },
      { type: 'new', text: 'Festival themes, redrawn. Each of the 43 festivals now has its own drawn emblem, colours and a quiet backdrop, and nothing is fetched from a photo site any more. On the day you get one greeting card with a button to play that festival’s songs, and a small strip on Home. Preview any festival, any day, in Settings → Appearance.' },
      { type: 'new', text: 'VinaX AI now dresses the chat to match the model you pick: the message box, your messages, the replies, the starter prompts and the motion all change with the model’s maker. Choose “Always VinaX” or one fixed style in VinaX AI settings → General → Chat style.' },
      { type: 'fixed', text: 'VinaX AI: a reply with a checklist could freeze the page; attached PDFs were never read; a model that had been withdrawn broke every message until you picked another; dictation wiped what you had typed; a reply cut off by a reload said “thinking” for ever; and a stopped request could overwrite your next answer. All fixed.' },
      { type: 'fixed', text: 'VinaX AI: pictures you attach are now read by whichever AI provider is available, not just one; Auto can use every provider that is set up; when every engine is busy the chat says so and waits, instead of reporting a failure; and read-aloud works with more voice providers.' },
      { type: 'improved', text: 'Attached files show as small chips with a “Show contents” link instead of filling your message, the chat stays at the bottom when a reply finishes, and a message that cannot be sent as it is offers “Edit message”.' },
      { type: 'improved', text: 'A new welcome for first-time listeners, in short steps with Back and Skip, including “Pick your look”. The guided tours in Help were rewritten, with three new ones: Change the app’s look, Festival themes, and VinaX AI: models and chat styles.' },
      { type: 'fixed', text: 'On phones, the Listen together page ran off the right edge and hid its Start button; on the narrowest phones a search panel and the Open queue link did too. In the Black theme, page text showed through the top bar while scrolling. All fixed.' },
      { type: 'new', text: 'VinaX AI can search the web, at no cost: with Gemini 2.5 Flash picked — or on Auto when you ask about something current — the model looks things up and the reply shows a Sources row with the pages it used. Nothing to switch on. Other providers’ web tools are paid and are not used.' },
      { type: 'improved', text: 'The Place switch is gone from VinaX AI’s menu. Local dates and times now follow the app’s own Region & privacy setting: with region inference on, the chat knows your coarse location (from the device, or from the connection when the device has not worked one out); with it off, it uses Indian Standard Time.' },
      { type: 'improved', text: 'The Light theme is glass now, in every app style: three soft lights sit behind the panes — the style’s accent, its second colour and the playing artwork — and the bars, sheets, cards and tiles are frosted white over them instead of flat paint. Text on every bar still clears the accessibility contrast floor, whatever scrolls underneath.' },
      { type: 'fixed', text: 'The + menu in VinaX AI could run off the bottom of the screen on an empty chat; it now opens where there is room and scrolls inside it.' },
      { type: 'fixed', text: 'Song, album, artist and playlist pages fetched by a scraper pretending to be a browser, or by a network reading pages far faster than any person, now get the plain app instead of a rendered page — so a robot cannot keep the catalogue servers busy. People, search engines and link previews are unaffected.' },
    ],
  },
  '10.3.0': {
    title: 'Every free model and tool, under its own name',
    changes: [
      { type: 'new', text: 'The model menu in VinaX AI now lists every free model our four AI providers offer, each under its real name and with its provider’s logo. Pick one, or leave it on Auto and VinaX AI chooses for each question. Search the menu by model name, maker or provider.' },
      { type: 'improved', text: 'The model you picked shows in the message box, and each reply says which model actually answered it. If that model is busy, another one steps in and the reply says so.' },
      { type: 'new', text: 'Create image in the + menu of VinaX AI: pick any free model that makes pictures, describe what you want, and download the result. Create music clip appears next to it whenever a free music model is on offer; a clip never plays by itself and pauses your music while it plays.' },
      { type: 'new', text: 'Run code, a new switch in Connectors: the model writes a short program, runs it in its own safe space and shows you the code and the result. Models that can do this carry a “Runs code” tag in the menu.' },
      { type: 'new', text: 'More voices for Read aloud and live voice, grouped by provider in Settings → Voice, and a new Dictation choice there: keep your device’s dictation, or let an AI model turn up to a minute of speech into text.' },
      { type: 'improved', text: 'The old house names in the menu are gone, along with the separate Translate seat. The Translate quick action still works with whatever model you have picked. A model you chose in an older version is switched back to Auto once.' },
    ],
  },
  '10.2.0': {
    title: 'VinaX AI, without web search',
    changes: [
      { type: 'improved', text: 'Web search is gone from VinaX AI. The Web search and Research switches, the source links under answers and the automatic look-ups for news and new releases have all been removed, so nothing you ask is sent off to search the web. VinaX AI answers from what it knows and says plainly when something may have changed since.' },
      { type: 'improved', text: 'Agent mode and its step-by-step activity list are gone too. They only existed to show the web searches some engines ran by themselves, and those engines are no longer offered in the model menu.' },
      { type: 'improved', text: 'Suggestions on Search, the AI DJ, AI Playlist, Radio and Home no longer search the web for new releases. They come from the VinaX catalogue, the public charts and your own listening, so the “Current now” shelf on Home has been retired.' },
    ],
  },
  '10.1.0': {
    title: 'Glass, Flow, and search that answers as you type',
    changes: [
      { type: 'fixed', text: 'Web search in VinaX AI works again, properly. It used to rely on one search engine that fell asleep when idle and sometimes answered with pages that had nothing to do with your question. Now several sources are checked at once, anything off-topic is thrown away, and a follow-up like “what about his new movie?” is searched with what you were talking about. When nothing relevant turns up, VinaX AI still says so plainly instead of guessing.' },
      { type: 'new', text: 'Flow: a full-screen feed of songs to swipe through. Each one starts at its chorus when the lyrics show one (otherwise about a third of the way in), with the lyrics on screen; double-tap to like, tap Play full song to keep it, or swipe up for the next. Your own queue is set aside while you browse and comes back when you leave.' },
      { type: 'new', text: 'Search answers while you type: suggestions, songs with their artwork, artists and albums appear under the box in a moment, and the arrow keys and Enter work too. Results open with one big top result, then songs, artists, albums and playlists, each with See all. An empty search shows what you searched recently and what everyone is searching now.' },
      { type: 'improved', text: 'Faster, steadier music loading. VinaX now keeps track of which music server is answering quickest, asks a second one when the first is slow, and backs off from a busy server instead of retrying it.' },
      { type: 'new', text: 'Frosted glass: the top bar, tab bar, mini player and menus are now see-through glass that blurs what scrolls beneath it and picks up the colour of the song that is playing. Now Playing has a slow, softly blurred backdrop of the artwork. The Glass effect and Blur settings still control it, and it stays solid when reduced transparency is on.' },
      { type: 'improved', text: 'Notifications are now small cards above the player, with the song’s cover and one action — View after a like, Undo after removing one, View after adding to the queue. They wait while your pointer is over them, and swipe down to dismiss. Liking the song that is playing shows one card, not two.' },
      { type: 'improved', text: 'The notifications inbox is redesigned: grouped by day, with each song’s artwork.' },
      { type: 'improved', text: 'Help, the guided tours and the user guide are updated for the new design.' },
    ],
  },
  '10.0.0': {
    title: 'Marigold — a new look, and Listen Together that really stays together',
    changes: [
      { type: 'new', text: 'A whole new look. Warm plum backgrounds, a marigold accent and a bolder headline typeface across every page — Home, Search, Library, the player, Settings and VinaX AI. The light theme is now warm cream paper. Everything still passes our readability checks in both themes.' },
      { type: 'new', text: 'First time here? Home now says it plainly: all the music you love, free. No subscription, no email, no password. One tap on “Start listening” plays a mix, and the tiles below show everything that is included — VinaX AI, Radio, Listen Together, synced lyrics, offline downloads on Android and 12 languages.' },
      { type: 'fixed', text: 'Listen Together kept working only while you stayed on its page. Open Search to find the next song and the session quietly stopped for everyone. Now a session runs across the whole app — and survives a reload — with a small “Live” pill on every other page that takes you back to the room.' },
      { type: 'fixed', text: 'Guests in Listen Together drifted a second or two behind and kept jumping to catch up. Every phone now times the host from the same server clock, so the room plays the same moment and corrections are rare and smooth.' },
      { type: 'fixed', text: 'A song a guest added to Listen Together reached the host without its audio and could not play. The host’s app now fetches the full song first, and tells you plainly if a song is not available.' },
      { type: 'fixed', text: 'Several friends on the same Wi-Fi could be cut off from a Listen Together room. The room now has room for everyone on one network.' },
      { type: 'improved', text: 'If your browser holds back sound when you open an invite link, Listen Together now shows “Tap to start listening” instead of staying silent. Reactions show reliably whatever your phone’s clock says, and a guest is told when the host ends the session.' },
      { type: 'new', text: 'VinaX AI shows its work: each search, page read and step appears as it happens with a live spinner, then folds into one line — “Searched the web · 5 sources” — that opens again on demand.' },
      { type: 'new', text: 'Connectors in VinaX AI: one place in the + menu to switch Web search, Research, Think, Now playing, Memory and Place on or off, with what each one shares. What is on shows as chips above the message box.' },
      { type: 'improved', text: 'VinaX AI feels calmer: the mark breathes while it thinks, new text fades in as it arrives, and a small marigold spark marks where the reply is being written. All motion stops when reduced motion is on.' },
      { type: 'improved', text: 'The accent called “Ember” is now “Copper”, re-coloured so it no longer looks like the new Marigold default. Your saved choice is kept.' },
    ],
  },
  '9.1.0': {
    title: 'Fewer repeats, and music that is actually current',
    changes: [
      { type: 'fixed', text: 'The big one: VinaX kept handing you songs you had just heard. Every part of the app — what plays next, the AI DJ, Radio, your mixes, Home and AI playlists — now shares one memory of what it has already shown you, played, finished or skipped, and each of those counts for a different amount and for a different length of time. On our test catalogue, two playlists built from the same idea used to repeat about two thirds of their songs; now they repeat about one in twenty.' },
      { type: 'fixed', text: 'Building an AI playlist again from the same idea now really changes it. Before, the app asked the catalogue exactly the same three questions every time, so the same idea could only ever give you the same songs back.' },
      { type: 'fixed', text: 'Asking again from the same song no longer opens with the same five songs — not even under a different release of each.' },
      { type: 'new', text: '“Fewer repeats” on Home and on an AI playlist: one refresh that leaves out everything you have heard or been shown lately. Shelves may come out shorter, and it says so, rather than quietly padding with songs you know.' },
      { type: 'new', text: 'Snooze a single song for 7, 14 or 30 days from its ⋮ menu, with Undo — the per-song version of “Less like this”. It covers every release of that song and ends on its own.' },
      { type: 'new', text: 'On an AI playlist you can now Keep the tracks you like and build again — only the rest is replaced — or Replace one track without touching the others.' },
      { type: 'new', text: 'Songs that a real chart or a current web page named can now be recommended in the first place. Before, outside evidence could only nudge a song the catalogue had already offered, so a current song it missed was unreachable.' },
      { type: 'new', text: 'Where a current pick came from is now openable: the ⋮ menu offers the chart or the page itself, with when it was checked.' },
      { type: 'improved', text: 'A shelf no longer says “trending” for songs that merely came out of a catalogue search for popular-sounding words. Only a verified chart may say that.' },
      { type: 'improved', text: 'VinaX AI knows roughly where you are, if you let it: the date and time in answers follow your own time zone instead of always assuming India, and searches are worded for your region. It is coarse by design — country, state, an approximate city and a time zone — never an address, and it is never used to decide what language you want.' },
      { type: 'improved', text: 'Settings — Allow region inference now shows exactly what VinaX worked out, where it came from and when, what it is used for, and a Refresh button for after you move or switch a VPN on or off. Turning it off clears the value straight away.' },
      { type: 'fixed', text: 'The Android app can now read your region at all. It had been skipping the lookup entirely and falling back to a short list of time zones.' },
      { type: 'fixed', text: 'Change your language and local charts follow at once. Before, the app kept using the previous language’s chart and never asked for the new one.' },
      { type: 'fixed', text: 'Editing one of your messages in VinaX AI no longer throws away the answers that followed — the conversation as it was is kept as its own chat.' },
      { type: 'new', text: 'Temporary chat in VinaX AI: nothing from it is written to this device, and it is never part of an export.' },
      { type: 'improved', text: 'A very long chat no longer quietly forgets how it started: the earlier questions travel with it as a short list, and VinaX AI will tell you plainly when it no longer has the text of an old answer rather than making one up.' },
      { type: 'improved', text: 'AI playlists and the DJ were being told to prefer famous songs, which worked against finding you anything new. They are now asked for songs that are real, not songs that are well known.' },
      { type: 'improved', text: 'Owner console — the recommendation debug view opens on a diagnostics summary: how much of each batch repeats the one before, where candidates came from, which rules had to give, what the hard filters rejected, latency, the size of the repeat memory, and whether the chart and web-discovery services are actually working.' },
      { type: 'new', text: 'Artifacts in VinaX AI: everything a chat wrote — pages, documents, code — collected in a side panel with every version kept, Copy, Download, “Show in chat”, and a live preview for a page. A preview runs sealed off from VinaX: it cannot reach your chats, your library or anything else.' },
      { type: 'new', text: 'Projects in VinaX AI: give a group of chats its own standing instructions and reference files, so you stop explaining the same background every time. It stays on this device.' },
      { type: 'new', text: 'VinaX AI can remember things you tell it to — lines you write yourself, which you can edit or delete, off until you switch it on. Switching it off forgets them. VinaX AI never adds a line on its own.' },
      { type: 'new', text: 'PDFs can be attached to a chat and their text is read. When a PDF is a scan, is locked, or uses a font whose text cannot be decoded, VinaX says which file and why instead of quietly ignoring it.' },
      { type: 'improved', text: 'Attaching files now shows which file is being read, and has a Stop button. Stopping keeps whatever was already read.' },
      { type: 'improved', text: 'Sources under a reply now show what each one is — its title and a line from the page — not just the website’s name.' },
      { type: 'new', text: 'Ask an AI playlist for a length and get it: “15 songs”, “about an hour”. If not enough songs really fit, VinaX gives you fewer and says why, instead of padding the list.' },
      { type: 'new', text: 'Refine a playlist you are looking at — “more upbeat”, “fewer film songs” — and the tracks you kept stay put.' },
      { type: 'new', text: 'Home has a Current now shelf: songs a real chart or a current web page named, each checked against the catalogue, with how recently it was checked. It is kept separate from the catalogue’s own popular lists.' },
    ],
  },
  '9.0.3': {
    title: 'Search knows this year’s songs',
    changes: [
      { type: 'improved', text: 'Search can find songs released after the AI last learned about music: a described search is now backed by live results, and every song it suggests is still checked against the catalogue before it can play.' },
    ],
  },
  '9.0.2': {
    title: 'Searches that match what you asked',
    changes: [
      { type: 'fixed', text: 'When VinaX AI looked something up on the web, it was searching for its own internal wrapper text along with your question — so a question about technology headlines came back with the dictionary definition of “user”. It now searches for exactly what you asked, and the sources match the question.' },
      { type: 'improved', text: 'Search can find songs released after the AI last learned about music: described searches are now backed by live results, and every song it suggests is still checked against the catalogue before it can play.' },
    ],
  },
  '9.0.1': {
    title: 'One web search that works',
    changes: [
      { type: 'improved', text: 'Web search in VinaX AI now goes to one search service of our own instead of several patchy ones, so research answers come back with real ranked results and proper source links.' },
      { type: 'improved', text: 'When live web search is unavailable, the reply says so plainly instead of answering from memory as though it had checked.' },
      { type: 'improved', text: 'Owner console — Health has a Web search engine row: whether the search service is reachable, how many results it returned and how long it took, and in plain words what is wrong when it is not.' },
    ],
  },
  '9.0.0': {
    title: 'VinaX 9: a new look, and picks that listen better',
    changes: [
      { type: 'new', text: 'A completely new look: deep charcoal, the violet and cyan of the VinaX logo, artwork first on every page, a floating player on big screens and a compact one above the tabs on phones. Light, dark and black themes all follow.' },
      { type: 'new', text: 'Home opens with one big play button for your Aura Mix, then what is yours: your mixes, what to continue, songs like ones you liked, your playlists and your artists. Charts, moods, genres and the endless feed wait under Explore more.' },
      { type: 'improved', text: 'Home no longer rebuilds every time you open it. It refreshes when you pull down or tap Refresh Home, and on its own after half an hour — and nothing moves while you scroll.' },
      { type: 'improved', text: 'Skip an artist twice and what plays next leaves them out for the rest of that listening session.' },
      { type: 'improved', text: 'Up next follows where your listening goes: more from the album and from artists close to the one you are hearing now.' },
      { type: 'improved', text: 'One busy night of listening no longer takes over your taste: the favourites you have built up keep most of the say.' },
      { type: 'fixed', text: 'A song that cannot play could sometimes still be queued. It is now left out.' },
      { type: 'fixed', text: 'Why this song? now gives only the reasons that really chose a song — never a penalty, never “popular” for a song nothing is known about.' },
      { type: 'fixed', text: 'Hiding a song, muting a language, “Less like this” or turning on Kid mode now clears it from every Home shelf at once, the top of the page included.' },
      { type: 'fixed', text: 'Resetting your taste now also forgets which songs Home showed you lately.' },
      { type: 'improved', text: 'Owner console — the artist-affinity and session weights in Recommendation Tuning now change recommendations; before, overriding them did nothing.' },
    ],
  },
  '8.6.0': {
    title: 'A new face for the control room',
    changes: [
      { type: 'improved', text: 'Owner console — a complete visual redesign: a soft aurora canvas, a glass sidebar and dialogs, gradient accents on primary actions and the active section, raised cards that respond to the pointer, and a staggered panel entrance. Every tool keeps its place; light and dark themes and reduced-motion are honoured throughout.' },
      { type: 'improved', text: 'Owner console — sharper page headers with an eyebrow category and a freshness chip, refined tables with translucent sticky headers, and a sign-in screen that matches the new look.' },
    ],
  },
  '8.5.3': {
    title: 'The right version name, and a quieter start',
    changes: [
      { type: 'fixed', text: 'Settings, About and What’s New show VinaX 8.5 again. They had kept saying VinaX 8.3 since 8.4.' },
      { type: 'fixed', text: 'VinaX no longer asks for files that don’t exist when it saves the app for offline use, so starting up makes fewer requests.' },
    ],
  },
  '8.5.2': {
    title: 'VinaX opens reliably after an update',
    changes: [
      { type: 'fixed', text: 'Opening VinaX while an update was going out could leave it stuck on “Having trouble loading”, even after refreshing. VinaX now repairs the damaged copy by itself and opens normally.' },
    ],
  },
  '8.5.1': {
    title: 'A lighter Home',
    changes: [
      { type: 'improved', text: 'Similar artists on Home loads as you scroll to it, so Home opens with fewer requests.' },
      { type: 'improved', text: 'Liking a song only reshapes what’s coming next when it’s the song you’re playing, and does no extra work otherwise.' },
    ],
  },
  '8.5.0': {
    title: 'VinaX learns what you keep and what you pass on',
    changes: [
      { type: 'improved', text: 'Not interested now teaches VinaX: that artist comes up less in your mixes and queues, while the language you listen in is left alone. Undo puts things back.' },
      { type: 'improved', text: 'Songs you add to your own playlists count towards your taste, so your mixes lean towards what you keep. Importing a whole playlist does not.' },
      { type: 'new', text: 'Your taste profile now shows how you listen: your skip rate, how much of the last month was new to you, your discovery mode, and the moods and styles you play most.' },
      { type: 'new', text: 'Home has a Similar artists shelf: artists like the ones you play most, that you haven’t played yet. Artists you’ve blocked or asked to hear less of stay out.' },
      { type: 'new', text: 'Search understands more of what you describe: “songs like” a song or a singer, slow or fast, instrumental, and a decade such as “the 2000s” now keeps to songs from those years. When VinaX AI is on, it also reads descriptions the word lists miss, like “something for a candle-light dinner”.' },
      { type: 'fixed', text: 'AI Playlist and the music expert only add a song when the catalogue has that exact song. Before, a pick the catalogue didn’t have could be quietly swapped for a different song; now it is left out and a matching catalogue song fills the gap.' },
      { type: 'new', text: 'AI Playlist shows a short line under each pick on why it fits what you asked for.' },
      { type: 'improved', text: 'Like the song that’s playing and what comes next leans towards it straight away. Your own queued songs stay where they are.' },
      { type: 'improved', text: 'The DJ sticks to what it knows. Its intros and hand-offs talk about the music and the songs in your queue, and never claim awards, chart places or other facts VinaX can’t check.' },
      { type: 'fixed', text: 'The VinaX status page no longer shows the service as down while everything is working. Its health check now runs every 30 minutes on its own.' },
    ],
  },
  '8.4.0': {
    title: 'Pages worth reading, and one ad where it belongs',
    changes: [
      { type: 'new', text: 'Song pages show who sang it, who wrote the music and the lyrics, the release date and label, the rest of the album and more by the same artist. Album pages list every song with its singers and length, and artist pages add their albums, singles and similar artists.' },
      { type: 'new', text: 'Every language page has a short guide to its music: the composers, singers and traditions behind it, with search ideas to start from. Home ends with a plain-words About VinaX.' },
      { type: 'improved', text: 'The website now shows one labelled advertisement at the end of song, artist, album, language and mood pages. There are never ads in the player, the queue, VinaX AI, your library, the Android app or Kid mode, and Privacy explains exactly how they work.' },
      { type: 'improved', text: 'The separate Ads page and its Discover shortcut are gone; old links open Discover.' },
    ],
  },
  '8.3.2': {
    title: 'Web lookups removed from the DJ, AI Playlist and Charts',
    changes: [
      { type: 'improved', text: 'The DJ, AI Playlist and the music expert in Search no longer look up new releases on the web. They pick from the songs they know and from the VinaX catalogue, as they did before 8.3.' },
      { type: 'improved', text: 'Charts no longer has the New on the web list. Public charts and editor’s picks are unchanged.' },
      { type: 'improved', text: 'Web search in VinaX AI keeps working, and DJ remix, folk and devotional sessions still keep their style.' },
    ],
  },
  '8.3.1': {
    title: 'Styles that read songs right, and a steadier web search',
    changes: [
      { type: 'fixed', text: 'Film songs from movies called “DJ” or “DJ Tillu”, and songs by singers named Aarti or about a Keerthana, no longer switch the queue to DJ remixes or devotional songs.' },
      { type: 'fixed', text: 'Skip two DJ remixes, folk songs or devotional songs and the queue stops insisting on that style until you let one play through. A style you pick in Tune this queue stays. Surprise me never locks a style.' },
      { type: 'fixed', text: 'Typing “DJ Tillu” or “songs without remix” in AI Radio, Search or AI Playlist no longer starts DJ remixes, and “no remixes” in a playlist request is respected. “Arijit Singh remix” now finds that singer’s remixes, and words like भजन, జానపద and பக்தி start the matching style.' },
      { type: 'improved', text: 'Switch language in a DJ remix session finds DJ remixes in the new language, and several remixes of one song by different DJs play only once.' },
      { type: 'improved', text: 'The DJ and AI Playlist no longer wait for web search before they start, and reuse recent web results, so they answer sooner.' },
      { type: 'improved', text: 'On Charts, songs found on the web are labelled New on the web and listed after the editor’s picks, instead of looking like editor’s picks.' },
    ],
  },
  '8.3.0': {
    title: 'VinaX 8.3 — DJ remixes and folk songs keep going, and AI that searches the web',
    changes: [
      { type: 'new', text: 'Play a DJ remix and the songs that follow are DJ remixes too, instead of drifting back to film songs. The same goes for folk songs and devotional songs, in autoplay, Smart Queue, AI Radio and the DJ. Play an ordinary song yourself and the queue moves on with you.' },
      { type: 'new', text: 'AI Radio has DJ remix and Folk tiles, and typing “telugu dj songs”, “folk songs” or “janapadalu” starts a radio that stays in that style. Tune this queue has DJ remix and Folk chips, and More like this on a DJ remix or folk song keeps that style.' },
      { type: 'improved', text: 'AI Playlist and search by description find real DJ remixes, folk songs and devotional songs when you ask for them, and keep the whole list in that style.' },
      { type: 'fixed', text: 'Several versions of the same remix, or different DJs’ remixes of one song, no longer play one after another.' },
      { type: 'improved', text: 'VinaX AI, the music expert in Search, the DJ and AI Playlist can look things up on the web, so they know about songs released recently when you ask for new or trending music.' },
      { type: 'new', text: 'Charts can show new songs found on the web, each one checked before it appears.' },
    ],
  },
  '8.2.0': {
    title: 'VinaX 8.2 — AI Radio, a Home that arranges itself, and downloads that work on Android',
    changes: [
      { type: 'fixed', text: 'Downloads on Android work again. Songs without a top-quality file now save in the best quality that exists, a stalled download gives up instead of holding up Download all, and a failed download tells you why: no internet, not available to download, not enough space, or a stalled connection.' },
      { type: 'fixed', text: 'Opening the app without internet no longer deletes your downloaded songs or stops the app from opening offline later. It tells you you’re offline and finishes loading when the connection returns. A downloaded song whose offline copy went missing is rebuilt from the file on your phone.' },
      { type: 'new', text: 'AI Radio. Start endless music from a song, an artist, a mood, or a few words like “Telugu 90s melodies”, and the DJ keeps adding songs that follow. Find it on Home, on an empty queue, and as Start AI Radio in every song menu and on artist pages.' },
      { type: 'new', text: 'Home arranges itself around you: the sections you use most, the time of day, whether you finish or skip new discoveries, and the genres you like. It never moves while you are looking at it, and an order you set in Customise Home is kept exactly.' },
      { type: 'new', text: 'New on Home: Your playlists, Your top genres, and Trending and Lyrics shortcuts. Lyrics appears while a song is playing.' },
      { type: 'new', text: 'Search understands descriptions. Type something like “sad telugu songs for rain” and a Songs that match section appears, with artists and playlists that fit.' },
      { type: 'new', text: 'Smart Queue on the Queue page: one switch for Autoplay plus the DJ building every queue, with a short note on what it does. New DJ picks is now called Refresh up next.' },
      { type: 'improved', text: 'What plays next is smarter. It draws on the playing song’s album, artists similar to it, its genre, and songs you finished or liked when autoplay picked them before. It leans toward songs that resemble your favourites as a whole, skips songs that can’t be streamed unless you downloaded them, and starting again from the same song gives a different opening. Why this song? explains the new reasons.' },
      { type: 'improved', text: 'AI Playlist understands requests like “a Telugu workout playlist with high-energy songs”, even when your saved language is different, fills the list out to 25 songs, and still makes a playlist from the catalogue when the AI is busy.' },
      { type: 'improved', text: 'When an AI engine fails or runs out of allowance, VinaX switches to another one by itself and skips the resting engine for a while, so answers start faster. An unusable answer is asked again of another engine, and photo questions try several image engines.' },
      { type: 'new', text: 'Settings → Recommendations has an AI in recommendations switch. Off keeps every pick on your device and sends nothing about your listening to an AI engine. Reset taste profile now also forgets what Home and autoplay learned from their own picks.' },
      { type: 'improved', text: 'VinaX AI retries a failed reply once by itself and then offers a Retry button. It says plainly when AI is switched off or has reached today’s limit, and the DJ comes back by itself after a temporary outage.' },
    ],
  },
  '8.1.0': {
    title: 'VinaX 8.1 — queues in your languages, a sharper flagship engine, a better swipe',
    changes: [
      { type: 'new', text: 'Queues in your languages. What plays next can now move between the languages you listen in: the playing song’s language leads, a song from another of your languages can follow, and there are never two switches in a row. Settings → Recommendations → Queue languages switches back to one language.' },
      { type: 'fixed', text: 'Pin a mood and the Tune chips work again. Romantic, Energetic, Chill and Melancholy searched the catalogue with phrases it could not answer, so Up next did not change. Each mood now rebuilds the list within about a second.' },
      { type: 'improved', text: 'The flagship AI engine now searches the live web itself when you turn on Web search in VinaX AI, and shows the pages it used. It streams its answers, and it is the engine Auto picks. A setting that had been given a key instead of a model name is now ignored instead of breaking every request.' },
      { type: 'improved', text: 'VinaX AI no longer tells its engines how to write. Every engine answers the way it does on its own; pick the one whose answers you like from the model menu.' },
      { type: 'improved', text: 'The DJ knows which of your languages a queue may draw on, and grounds its discoveries in current releases when the flagship engine is available.' },
      { type: 'fixed', text: 'In the full-screen player, swipe the artwork left for the next song and right for the previous one. Up and down now scroll the page, so the player no longer fights your finger.' },
      { type: 'improved', text: 'Android: the Now Playing widget has a new look with artwork and controls, and background playback from the notification and widgets is more reliable on recent Android versions.' },
    ],
  },
  '8.0.4': {
    title: 'The flagship AI engine is spent where it matters',
    changes: [
      { type: 'improved', text: 'The flagship AI engine now works on what plays next: the DJ, the Queue Builder, AI Playlist and song ranking. Background jobs such as tagging new songs use the other engines, so its allowance lasts longer.' },
      { type: 'fixed', text: 'When the flagship engine’s allowance runs out, VinaX waits until it is available again instead of asking every minute, and the other engines answer in the meantime.' },
    ],
  },
  '8.0.3': {
    title: 'The flagship AI engine keeps the lead',
    changes: [
      { type: 'fixed', text: 'Song ranking now keeps asking the flagship AI engine first. After its first answer it was being passed over for a quicker, simpler engine, because it takes a moment to think.' },
    ],
  },
  '8.0.2': {
    title: 'The flagship AI engine stays current',
    changes: [
      { type: 'fixed', text: 'The flagship AI engine now uses its provider’s current model. The one it started with was retired for new accounts, so it could not answer; when a model is retired again, VinaX moves to the recommended replacement by itself.' },
    ],
  },
  '8.0.1': {
    title: 'The flagship AI engine connects',
    changes: [
      { type: 'fixed', text: 'The new flagship AI engine behind the DJ, the Queue Builder, AI Playlist and the Home builder now accepts every kind of access key its provider issues. With the newer keys it used to stay silent and the other engines answered instead.' },
    ],
  },
  '8.0.0': {
    title: 'VinaX 8.0 — a new look, a sharper DJ and a Home that fits you',
    changes: [
      { type: 'new', text: 'A new look across the whole app. Artwork leads on every screen, the words step back, and everything follows one set of sizes, spacing and colours in dark and light.' },
      { type: 'new', text: 'On a computer, the sidebar now holds your library: Liked songs, Listen later, Downloads, Recently played, your playlists and everything you saved, each with its artwork. The + button makes a new playlist. The top bar stays out of the way until you scroll.' },
      { type: 'improved', text: 'Home opens with music: a greeting with your languages, Jump back in, then your Aura Mix as a big artwork card and your shelves. Customise Home and the smaller cards are further down.' },
      { type: 'improved', text: 'Discover and Search: colourful category tiles, languages written in their own script, a big search field that stays in view, and a Top result card you can play straight away.' },
      { type: 'improved', text: 'Albums, playlists and artists open with a header in the colours of their artwork, a large play button, shuffle, and a cleaner song list.' },
      { type: 'improved', text: 'The full-screen player takes its colours from the song, with big artwork, bold lyrics and the less common controls grouped under More options. Up next shows your songs and the DJ’s picks as separate runs.' },
      { type: 'improved', text: 'Settings is searchable, with grouped sections and real switches. Menus, sheets, the welcome screen and notices have been redesigned to match.' },
      { type: 'improved', text: 'VinaX AI and the owner console follow the same design.' },
      { type: 'fixed', text: 'The VinaX colour swatch in Settings now shows the violet it actually applies.' },
      { type: 'fixed', text: 'Designed for you shelves now hold the songs they promise. A Telugu shelf could fill up with Tamil, Malayalam or instrumental tracks that only shared a word with its title; every shelf now keeps to its language, and an artist shelf plays only that artist.' },
      { type: 'fixed', text: 'Build with VinaX AI in Home Studio works again. It failed about two times in three with “AI is unavailable right now”; it now asks the fastest engines first and answers in a moment.' },
      { type: 'new', text: 'A new flagship AI engine now leads the DJ, the Queue Builder, AI Playlist, song ranking and the Home builder. It was chosen for its music knowledge, so more of its suggestions are real songs VinaX can find and play. When it is busy, the other engines take over, and everything still works on your device.' },
      { type: 'improved', text: 'The DJ sequences like a seasoned programmer: tempo stays close from one song to the next, songs by the same music director are grouped, one singer never leads three in a row, and you meet a song you know at least every fourth track.' },
    ],
  },
  '7.2.0': {
    title: 'VinaX 7.2 — a queue that listens, charts you can check, and a control room that tells the truth',
    changes: [
      { type: 'fixed', text: 'Skipping ahead inside a song no longer teaches VinaX that you liked it. What you actually heard is what counts now — seeks, pauses and buffering do not — so plays, skips and finishes reflect real listening. Looping one song all evening no longer floods your taste with it either.' },
      { type: 'fixed', text: 'Kid mode, hidden songs and artists, muted languages and “less like this” now apply to every automatic pick, including the ones that arrive after two skips. A song that became off-limits while VinaX was fetching can no longer slip into the queue.' },
      { type: 'improved', text: 'The next songs arrive sooner. VinaX builds them on your device inside a few seconds and never waits on the AI; when the AI answers in time it may reorder the picks that have not started yet, and never the song playing or the one queued next.' },
      { type: 'fixed', text: 'When a song will not play, a late answer from the failed one can no longer skip, or replace, the song you picked instead.' },
      { type: 'improved', text: 'Fewer runs of the same artist. In Familiar mode the queue could serve three songs by one artist while other artists were available; it now spaces them and gives up an internal discovery budget first.' },
      { type: 'new', text: 'The queue says who chose what: DJ pick or added by you. Keep this song makes a DJ pick yours, New DJ picks asks for a fresh set and says what it will replace, remove offers Undo, and you can reorder with the keyboard or the row menu instead of dragging. The album or playlist you started now stays through a rebuild, and all of this survives a reload.' },
      { type: 'new', text: 'Steer from any song menu: More like this changes what comes next straight away, and Less like this asks whether to hear that artist less for 7, 14 or 30 days, with Undo.' },
      { type: 'new', text: 'Settings → Recommendations now says what VinaX thinks you like, explains what each discovery mode really changes, and lists every artist you are hearing less of with the date they come back. Resetting your taste offers a backup first.' },
      { type: 'new', text: 'One switch turns off AI in recommendations. With it off nothing about your songs is sent to an AI engine for recommendations, and everything still works on your device.' },
      { type: 'new', text: 'Charts are honest. The Charts page can show real public charts with their source, region, update time and a link to check, and says plainly when a source is stale or not set up. Home’s shelf is now called “Popular picks for you”, because that is what it is: the catalogue’s popular songs in your order.' },
      { type: 'fixed', text: 'Songs in Telugu, Hindi and Tamil script are matched correctly again across the app and the service, so two different songs are no longer treated as one — and an artist written in those scripts can now be hidden.' },
      { type: 'improved', text: 'The app downloads about a quarter of what it used to on each start: the diagram and formula engines behind AI replies are fetched only when a reply needs them, and the app’s own first load is smaller than in 7.1.' },
      { type: 'improved', text: 'Owner console: recommendation quality, AI operations with emergency switches and spend caps, and versioned recommendation tuning with rollback. A panel that cannot read its data now says so instead of showing zeros, every change is recorded with who, what and what changed, and sign-in lockouts and rate limits count across a whole location.' },
    ],
  },
  '7.1.0': {
    title: 'VinaX 7.1 — the next five, a new VinaX AI, and a calmer control room',
    changes: [
      { type: 'new', text: 'The next five. Whatever is playing, VinaX lines up the next five songs in that song’s language: the strongest, most familiar hand-off first, then related songs introduced gradually — matched on mood, energy, era, genre, voice, composer style and what you have been reaching for. Up Next now reads Song – Movie/Album – Artist.' },
      { type: 'fixed', text: 'Pin a mood works. Tapping a mood on the player used to change nothing you could see; it now rebuilds Up Next straight away with songs found for that mood, in your queue’s language. Tap it again to go back to your usual mix. Songs you queued yourself stay where they are.' },
      { type: 'new', text: 'VinaX AI, rebuilt. One searchable menu lists every model — the VinaX engines and every live catalogue model, with context size shown. A new Agent mode uses models that can search the web and run code on their own, and shows what they are doing as they work. Settings is now a proper dialog with tabs: General, Replies, Voice, Data and Shortcuts. The chat opens with the composer in the middle, replies read as clean text, and the chat list folds away.' },
      { type: 'improved', text: 'Nothing was removed from VinaX AI: threads, search, pin and branch, saved prompts, attachments, voice, read aloud, follow-ups, sources and music commands are all there — the page is simply lighter and no longer redraws while you type.' },
      { type: 'improved', text: 'Home greets you by first name. A long device name no longer fills three lines at the top.' },
      { type: 'improved', text: 'One song, one place on Home: another version of a song already on an earlier shelf no longer takes a slot further down.' },
      { type: 'fixed', text: 'Usage sharing is now truly your choice: it is off unless you switch it on, and you can change it any time in Settings → Region & Privacy. Before, the box was ticked for you and there was nowhere to change it.' },
      { type: 'fixed', text: 'Chips are easier to tap: the smaller chips introduced in 7.0.1 were missing their touch padding.' },
      { type: 'improved', text: 'Owner console: the top bar is gone — every control now lives in the left sidebar, which folds to an icon rail on desktop and slides in on phones. The VinaX logo takes you back to the overview, and the console now wears the same dark and light themes as the app.' },
      { type: 'improved', text: 'A fresh welcome tour, tutorials and Help that describe VinaX as it is today, and rewritten documentation for anyone running their own copy.' },
    ],
  },
  '7.0.1': {
    title: 'A tidier top bar, calmer menus, Trending for you',
    changes: [
      { type: 'new', text: 'Trending for you: Home’s trending shelf is now put in your order — taste first on your device, and, when AI shelves are on, re-ordered by VinaX AI. It only ever re-orders real trending songs: your mutes and blocks apply, one version per song, and if AI is slow you still get the on-device order straight away.' },
      { type: 'improved', text: 'The top bar no longer carries a second search box — Search is one tap away in the dock and has its own field. The bar now shows where you are on the left and your actions on the right; on Home the theme and notification buttons moved up into it, so the page starts higher.' },
      { type: 'improved', text: 'Medium-sized controls everywhere: slimmer buttons, chips, tiles and search field, with the same comfortable touch area as before.' },
      { type: 'new', text: 'Discover and Search now include an Ads shortcut, so it is reachable on phones too.' },
      { type: 'fixed', text: 'Scrolling inside the ⋮ song menu no longer scrolls the page behind it — on the player, in lists, with a finger or a mouse wheel.' },
    ],
  },
  '7.0.0': {
    title: 'VinaX 7.0 — smarter, safer, steadier',
    changes: [
      { type: 'new', text: 'Familiar, Balanced or Discover (Settings → Recommendations) now really changes what plays. Familiar brings your favourites and finished songs back and keeps new artists rare; Balanced mixes in about one new artist in every four or five songs; Discover ranks artists you have never played higher, gives them close to half a queue and may take a short detour into another language you play.' },
      { type: 'new', text: 'The next song now follows your sitting, not just your history: skip an artist twice and they sink for now, search for or hand-queue an artist and they rise, a run of skips brings surer picks, a run of finished songs earns more discovery — and none of it is written into your long-term taste.' },
      { type: 'improved', text: 'Songs you add to the queue go ahead of the automatic picks, and stay put when the queue is re-planned or tuned. A suggestion that arrives after you have started something else is dropped.' },
      { type: 'improved', text: 'One song, one slot: the film cut, the remaster and the lofi flip of a song now count as the same song in queues, on Home shelves and in generated playlists, and the original is the one kept. Works for Telugu, Hindi and other scripts too.' },
      { type: 'improved', text: 'Every queue — built on your device or by the AI DJ — passes the same final check: your language, your mutes and blocks, no repeats, no artist twice in a row. When AI is slow or down, the on-device order plays on.' },
      { type: 'improved', text: 'Search understands “song + singer”, ignores punctuation, prefers the original over karaoke and lofi cuts, rescues typos on the Songs tab too, and reads Hindi, Telugu and Tamil text correctly. Albums, Artists and Playlists tabs now show loading, empty and retry states.' },
      { type: 'improved', text: 'Flipping quickly through songs no longer teaches VinaX that you like them: a play counts after five seconds, and a skip takes its play back.' },
      { type: 'improved', text: 'Easier to use: larger touch targets, keyboard focus you can see, sliders that speak in minutes and percent, dialogs that respect the home indicator and the back button, arrows on Home shelves for mouse users, error screens with Retry where pages used to stay blank, and clearer secondary text.' },
      { type: 'improved', text: 'Faster and lighter: Home no longer rebuilds (or asks the AI to redesign it) every time a song changes, the player stops saving your whole queue four times a second, long lists only render what is near the screen, and the big player no longer redraws on every tick.' },
      { type: 'fixed', text: 'Playback: music no longer stops or goes silent the first time you leave the app after a sleep timer or a crossfade; a replaced sleep timer can no longer fire; a song that failed while offline plays again when you tap Play; pausing on purpose is respected after a phone call; while casting, pause, seek and volume now reach the screen you cast to.' },
      { type: 'fixed', text: 'Your data: a restored backup is no longer overwritten while the app reloads, measured listening time survives export and restore, merge really keeps what is on the device (taste, streak, lyric timings), a damaged file cannot break the app, Undo is kept when a later restore fails, and clearing history or favourites offers Undo.' },
      { type: 'fixed', text: 'Android: the playback notification goes away when you swipe the app closed and no longer redraws every second, the right cover stays with the right song on the lock screen, the back button closes the voice overlay, and an update you must install can no longer be dismissed by going offline.' },
      { type: 'fixed', text: 'Behind the scenes: the service now refuses look-alike system events from outside, caps request sizes, times out slow upstreams, checks everything the AI engines return before it reaches you, and tells the chat when an answer was cut short instead of presenting it as complete.' },
    ],
  },
  '6.5.2': {
    title: 'The DJ gets the time it needs',
    changes: [
      { type: 'fixed', text: 'The AI DJ was giving up before the engine could answer: it now waits up to 30 seconds from the moment a song starts (the engine typically needs 12–20), and it only asks for spoken lines when the DJ voice is on, which halves the work. AI shelves and AI ranking got the same breathing room.' },
    ],
  },
  '6.5.1': {
    title: 'Keeping the lights green',
    changes: [
      { type: 'fixed', text: 'When the server behind VinaX is older than the app, the AI DJ and the AI shelves now step aside quietly for ten minutes instead of waiting on every song and every Home open. Your queue keeps flowing from the on-device engine.' },
      { type: 'fixed', text: 'Builds: the Android build no longer asks the SDK for a package that no longer exists, the web bundle gate reflects what actually ships, and a rejected deployment token is reported by name.' },
    ],
  },
  '6.5.0': {
    title: 'The DJ takes the wheel',
    changes: [
      { type: 'new', text: 'Tap any song and the DJ builds the rest: the song you chose starts alone and what follows is picked around it, from an album, a playlist or a shelf. Prefer the old way? Settings → Recommendations → “DJ builds every queue”. Queue Builder plans and songs you queue by hand are never replaced.' },
      { type: 'new', text: 'Tune this queue: one tap makes what comes next more energetic, more chill, more romantic, more melody, more beats, devotional, heartbreak, classics, new, same language, a different language — or a surprise. On the Queue page, in the player’s extras and in the command palette.' },
      { type: 'improved', text: 'The DJ can now bring in a few songs beyond VinaX’s own picks each round. Every suggestion is looked up in the catalogue and kept only when the title and artist really match, it speaks your queue’s language and passes the usual checks — an invented title never plays. The DJ also gets a rotating slice of candidates and a fresh creative focus every round, so two rounds from the same song differ.' },
      { type: 'improved', text: '“Designed for you” is rebuilt every time you open Home: idea engines pitch shelves, the DJ engine curates them, and if the engines are slow you still get on-taste shelves in your languages. Each shelf reads a different page of the catalogue per visit and shows songs you have not seen first.' },
      { type: 'improved', text: 'Playlist Studio: tapping an example idea builds the playlist straight away.' },
    ],
  },
  '6.4.0': {
    title: 'Your taste, remembered more precisely',
    changes: [
      { type: 'improved', text: 'VinaX now remembers songs you keep finishing, the days you listen most and the energy you tend to complete, and uses them alongside your languages and artists. One binge or a burst of favourites can no longer take over your taste: every signal is capped and older listening fades gently (two weeks for likes, a month for skips).' },
      { type: 'improved', text: 'The DJ now explains each pick with a short reason and its own confidence, and every song it names is checked against the songs VinaX actually gathered — never taken on trust. It answers within twelve seconds or your on-device order plays.' },
      { type: 'improved', text: 'In Explore mode the queue may take a short detour into another language you play, then come back — never two detours in a row, and never when Explore is off.' },
      { type: 'improved', text: '“Designed for you” shelves now carry a type and a description, remember the last 200 songs they showed so the next build feels new, and vary per app load while staying personal.' },
      { type: 'new', text: 'Developers: add ?debug=recs to the address to see every recommendation’s score breakdown and whether the AI DJ or the local engine chose it.' },
    ],
  },
  '6.3.0': {
    title: 'A queue that reads the room',
    changes: [
      { type: 'new', text: 'Queue Builder: tell VinaX how long, what mood, how the energy should move and how adventurous to be, and preview the whole plan — every song with its energy and a reason — before it replaces the queue or joins after the current song. Find it on the Queue page.' },
      { type: 'improved', text: 'What plays next now follows an energy arc built from each song’s own signals: mood continuity, no artist twice in a row, eras kept together, your language locked in, and hand-offs you finished before preferred over ones you skipped. The AI DJ’s order is kept only when it holds that arc.' },
      { type: 'improved', text: 'Skip two suggested songs in a row and the rest of the suggested stretch is re-planned on the spot with surer favourites first. Songs you queued by hand are never touched.' },
      { type: 'improved', text: 'VinaX now remembers which song-to-song hand-offs you finished or skipped, on this device only, and uses that memory when it sequences.' },
    ],
  },
  '6.2.0': {
    title: 'The AI DJ is back — and it talks',
    changes: [
      { type: 'new', text: 'AI DJ: when autoplay or radio keeps the music going, the VinaX DJ engine sequences what plays next from songs the app already chose for you — an energy arc, no artist twice in a row, and a one-line reason for every pick. It never invents songs; if it is slow or unavailable, your on-device order plays as before. Turn it off under Settings → Recommendations.' },
      { type: 'new', text: 'DJ voice now says what the DJ wrote: a short spoken segue as each song starts, in the voice you chose under Settings → Voice, with your device’s voice as the offline fallback. The music dips while the DJ talks and comes right back.' },
      { type: 'new', text: '“Designed for you” on Home: a block of shelves the AI titles from your taste, the time of day and the season, filled from the catalogue and different on every half-day. Hide it in Home Studio or switch it off in Settings.' },
      { type: 'improved', text: 'The owner console can turn the AI DJ and AI shelves off for everyone with two new feature flags, and the “Designed for you” block joins the Home layout editor.' },
    ],
  },
  '6.1.0': {
    title: 'Safer backups, truer imports, a lighter Home',
    changes: [
      { type: 'new', text: 'Backup Center in Settings → Your Data shows exactly what a backup holds, what it leaves out, and when you last exported. Restore from a file with a preview of each category, choose Merge or Replace, keep a safety copy, and undo a restore from the same tab.' },
      { type: 'new', text: 'Importing a playlist from text now shows a review step: every line is marked Matched, Closest match or Not found before anything is saved. Swap in an alternative, retry with an edited line, skip, or look at the original text.' },
      { type: 'new', text: 'Smart collections in your Library: saved rules over the music on this device — language, artist, length, favourites, recently played, year — with a live preview. They keep themselves up to date and travel in backups.' },
      { type: 'new', text: 'Inside a playlist: search by title, artist or album, select several songs, then copy, move or remove them. Every removal and move has Undo.' },
      { type: 'improved', text: 'Home loads faster: only the shelves you can see ask the catalogue for music, and shelves that are hidden — by you or by VinaX — never do. Your shelf order stays yours; shelves VinaX turns off stay off.' },
      { type: 'improved', text: 'Listening minutes now follow one rule everywhere. New plays are measured while you listen; older plays are estimated and marked ≈, and the Stats page says when the 150-play history limit cuts a window short.' },
      { type: 'fixed', text: 'Backups no longer include your device token, room host keys or download paths, and a damaged file or a full device leaves your data untouched instead of half-restored.' },
      { type: 'fixed', text: 'AI song cards and text imports match Telugu, Hindi and other scripts correctly and never quietly accept an unrelated first result. Cancelling an import really cancels it.' },
      { type: 'fixed', text: 'A username chosen while offline shows as waiting to be confirmed and is retried when you reconnect, instead of being shown as confirmed. Two people on the same network can no longer overwrite each other\u2019s username.' },
      { type: 'fixed', text: 'The Android download link on the update address no longer loops.' },
    ],
  },
  '6.0.0': {
    title: 'A new listening space for your music',
    changes: [
      { type: 'new', text: 'VinaX brings a refreshed listening workspace, mix artwork, navigation and a focused VinaX AI conversation surface.' },
      { type: 'new', text: 'Refresh discovery changes your recommendation seed and daily mix without clearing your listening history or favourites.' },
      { type: 'improved', text: 'Waveform loading, card motion and supported scroll reveals follow your reduced-motion preference. Light and AMOLED themes remain available.' },
      { type: 'fixed', text: 'Removed AI DJ, automatic next-song recommendations and Home builder controls. Albums and playlists now keep their selected queue; playback stops when it ends unless repeat is on.' },
      { type: 'fixed', text: 'AI playlist generations exclude recent picks and alternate releases, with faster catalog resolution. Regenerate retries the correct chat question with a fresh approach.' },
      { type: 'improved', text: 'The owner console gains a refreshed visual system, animated panel loading, a saved compact layout preference, and shortcuts to AI and discovery quality reports.' },
    ],
  },
  '5.32.0': {
    title: 'Opt-in session insights',
    changes: [
      { type: 'new', text: 'If you chose to share anonymous usage, VinaX now also collects anonymous session insights — heatmaps and replays of taps, scrolls and screens — so confusing spots get found and fixed faster. All text on screen is masked on your device first, so song titles, your name, your history and your AI chats are never included.' },
      { type: 'improved', text: 'The Privacy page and the onboarding choice now spell out exactly what sharing covers. If you didn’t opt in, nothing changes and nothing extra loads.' },
    ],
  },
  '5.31.0': {
    title: 'Your music. Your space.',
    changes: [
      { type: 'new', text: 'Home Studio puts Familiar, Balanced and Discover controls beside your music, with three layout presets and shelf editing right on Home.' },
      { type: 'new', text: 'Playlist Studio offers ideas in your chosen language. Pick a moment, edit the prompt and build your mix.' },
      { type: 'improved', text: 'A refreshed listening workspace, a four-step welcome and a getting-started checklist make it easier to find your next favourite.' },
      { type: 'improved', text: 'The owner console adds an operational brief and a home layout preview with presets and draft status.' },
      { type: 'fixed', text: 'Home shelves stay visible after rerenders, slow AI requests fall back to local shelf design, and next-song sequencing alternates artists more reliably in small catalogs.' },
    ],
  },
  '5.30.0': {
    title: 'A tighter, music-first VinaX',
    changes: [
      { type: 'improved', text: 'The terminal developer tool has been retired, and everything it brought with it is gone from the app, the site and the service. Nothing listeners use has changed — the player, VinaX AI, search, lyrics, playlists and downloads all work exactly as before.' },
      { type: 'improved', text: 'With that surface removed, the app ships less code and the service answers fewer routes, so pages load a little quicker and there is less to go wrong.' },
    ],
  },
  '5.27.0': {
    title: 'Read aloud in your chosen voice',
    changes: [
      { type: 'improved', text: 'The Read-aloud button on a reply now speaks in the voice you picked in Settings → Voice, the same one live voice chat uses — so the setting means what it says everywhere. Long replies are read straight through, with the next part fetched while the current one plays.' },
      { type: 'fixed', text: 'If a studio voice is briefly unavailable, the reply is still read out by your device instead of going silent — and never read twice.' },
    ],
  },
  '5.26.0': {
    title: 'Choose the voice that answers you',
    changes: [
      { type: 'new', text: 'Live voice chat can now answer in a voice you choose. Settings → Voice lists the studio voices that are actually available right now, each with a short description, plus your own device’s voice. Pick one and the next sentence uses it — no restart.' },
      { type: 'improved', text: 'The voice list is checked against what’s really available instead of being fixed in the app, so a voice that’s retired or briefly down can never leave you with silence — VinaX falls back to your device and says so.' },
    ],
  },
  '5.25.0': {
    title: 'VinaX AI, redesigned',
    changes: [
      { type: 'improved', text: 'VinaX AI has been rebuilt around one idea: the thing you came to do should be the first thing you see. On a new chat the greeting and the message box now sit together in the middle of the screen, and everything optional — quick actions, your daily card, suggestions — sits quietly beneath them instead of in front of them.' },
      { type: 'improved', text: 'A calmer surface throughout: a warm paper-and-ink palette in place of the cool greys, hairline dividers instead of stacked boxes, and colour kept for the few things that need it — the send button, what’s selected, and what has focus. Every theme and accent still applies.' },
      { type: 'improved', text: 'Menus are tidier. “Reply in”, “Style” and “Now playing” no longer sit permanently above the message box — they’ve moved into the settings menu, which is now laid out in labelled sections. The engine list opens away from the message box wherever it sits, so it never runs off the screen.' },
      { type: 'improved', text: 'Replies read like a document: a serif greeting, roomier lines, a quieter mark beside each reply, and your own messages in a soft bubble rather than a coloured one. Text size, chats, search and export are all where they were.' },
    ],
  },
  '5.24.0': {
    title: 'Several engines working together',
    changes: [
      { type: 'improved', text: 'The AI DJ and your Home page now ask three engines for ideas at once instead of one, then let the strongest engine pick the final line-up. More engines means a wider, less predictable pool to choose from — and because they run side by side, it takes no longer than before.' },
      { type: 'improved', text: 'Smart queue and Home shelves draw from a bigger candidate pool (60 songs and 24 shelf ideas, up from 50 and 16), so repeats are rarer and deep cuts surface more often.' },
      { type: 'new', text: 'Owner console — every free model behind the two menu engines can now be health-checked individually, one row per model, so a single dead engine inside a menu is visible instead of hiding behind a working key. Checks are spaced out so a free key is never rate-limited by its own health check.' },
    ],
  },
  '5.23.0': {
    title: 'Two engines back from the dead',
    changes: [
      { type: 'fixed', text: 'The two menu engines answered nothing at all — each was locked to one specific model, and the services had since retired those models, so every request failed. They now read the live list and use a model that actually exists, so a retirement upstream can never take them down again.' },
      { type: 'fixed', text: 'The free-model menus no longer offer engines that can’t chat — the speech, embedding, ranking and safety models that sit alongside them in the same list are filtered out, so every engine you can pick is one that answers.' },
      { type: 'improved', text: 'When an engine is busy, VinaX now hands your question to the engines proven fastest that day instead of a fixed order — so a rescued answer arrives sooner.' },
      { type: 'improved', text: 'Owner console — each free model is listed as “provider / model”, so it is always clear which service a model belongs to, and the engine list is checked against what is live right now.' },
    ],
  },
  '5.22.0': {
    title: 'The free-model menu, finished on both sides',
    changes: [
      { type: 'improved', text: 'VinaX AI — once you pick a model from a free menu, the engine button names that model instead of the seat, so you can always see which engine is about to answer. It reads correctly the moment the page opens, without waiting for the list to load.' },
      { type: 'new', text: 'Owner console — API Monitoring can now probe any model, not just the pinned one: the two catalog engines get a dropdown of every free model their key serves, and every other lane gets a slug box for trying a candidate engine on its own key. “Ping all lanes” tests whatever each lane is currently set to.' },
    ],
  },
  '5.21.0': {
    title: 'New engine line-up, and a free-model menu',
    changes: [
      { type: 'new', text: 'VinaX AI has a refreshed engine line-up: nineteen engines plus Auto. A new dependable all-rounder joins the list, the search and fast seats moved to newer engines, and the retired ones are remapped automatically — if your saved engine is gone, you land on its nearest replacement instead of the default.' },
      { type: 'new', text: 'Two engines now open a whole menu of their own: pick “VinaX GRQ ALL” or “VinaX OPR ALL” and a second list appears with every free model that engine can run right now, fetched live. Choose one by name, or leave it on the engine’s default. Only models that cost nothing are ever listed.' },
      { type: 'improved', text: 'Photo questions run on a dedicated image-understanding engine (with a heavyweight one behind it) instead of borrowing a text engine’s connection — so asking about a picture no longer competes with chat for the same lane.' },
      { type: 'improved', text: 'Owner console — System health now checks nine engines including the new marketplace and image seats, the AI Lab benches all nineteen lanes, and the Environment Checklist lists every AI key by name so a missing one is obvious at a glance.' },
      { type: 'fixed', text: 'Every engine reply chip names the engine that actually answered under its new name, including replies you picked from a free-model menu.' },
    ],
  },
  '5.20.0': {
    title: 'Live tutorials, a new Help page, steady lyrics',
    changes: [
      { type: 'new', text: 'Live tutorials — five guided walkthroughs that run inside the real app and spotlight the actual controls: Play your first song (it starts a song in your language so you can hear every control), Find any song, Ask VinaX AI, Make it yours, and Save and organise. Start them from Help, or straight after the welcome tour.' },
      { type: 'new', text: 'Help & Feedback rebuilt: searchable guides for every feature, an updated FAQ, the latest update card, keyboard and gesture reference, and a feedback form that can include your app version and platform.' },
      { type: 'improved', text: 'Welcome tour refreshed for everything new — lyrics search, slash commands, 22 engines, 43 festivals, the equaliser, swipe gestures and the Settings search — with a “Live walkthrough” button on the last slide.' },
      { type: 'fixed', text: 'Full-screen player — the lyrics card now has a fixed three-line height (previous, current, next), so the seek bar and controls no longer jump up and down as lines change.' },
    ],
  },
  '5.19.0': {
    title: 'Sound, search and the eight follow-ups',
    changes: [
      { type: 'new', text: 'Sound — a real equaliser (presets and five bands), left/right balance, mono audio and loudness normalisation, processed on your device. Settings → Sound. Falls back cleanly on sources that can’t be processed.' },
      { type: 'new', text: 'Search — results appear as you type, repeat searches are instant, exact titles rank first, “Did you mean …?” catches typos, lyric lines that the lyrics service doesn’t know fall back to title matches, and the recent-searches row is tidy again (pin and remove appear on hover or long-press).' },
      { type: 'new', text: 'Settings has a search box: type “sleep”, “theme” or “alarm” and only the matching settings stay, highlighted.' },
      { type: 'new', text: 'Playlists can carry tags; filter your library by tag. Home shows a “Coming up” card one to three days before a festival, with a one-tap playlist for it.' },
      { type: 'new', text: 'Admin — AI Tokens & Cost (per model, per day, with your own price table), Broadcast messages can also go out as push notifications, and Feature Usage, Onboarding Funnel and Skip Report become exact once the new rollup migration is applied.' },
      { type: 'improved', text: 'Every new console panel, the VinaX AI page, the festival skins and the 5.17 features now run under end-to-end tests in CI.' },
    ],
  },
  '5.18.0': {
    title: 'A fresh look: Aurora',
    changes: [
      { type: 'improved', text: 'VinaX — a calmer, richer look: a soft accent glow on every page, a sidebar that shows where you are, bolder shelf titles, artwork cards that lift on hover, a hero built from your own mix’s artwork, and a finer player bar. Every theme, accent and festival skin carries over.' },
      { type: 'improved', text: 'VinaX AI — replies read as open text with an accent rail, your messages as tinted bubbles, a floating composer with the engine and Think/Research controls in one tidy row, a compact reply toolbar with a More menu, and a welcome screen with more air.' },
      { type: 'improved', text: 'Admin console — a redesigned shell: stronger brand block, grouped navigation with a clear active state, a lighter top bar, refined stat tiles, tables and controls, a polished login, and a health strip on Overview. Dark and light.' },
      { type: 'improved', text: 'Docs — the README is rewritten end to end: the full feature catalogue, architecture, repository map, local development, deployment and secrets, console-published configuration, contracts, testing, automation, operations and the release process.' },
    ],
  },
  '5.17.1': {
    title: 'Build fix',
    changes: [
      { type: 'fixed', text: 'Build pipeline — the release-notes export script now passes the repository lint gate.' },
    ],
  },
  '5.17.0': {
    title: 'Thirty-five new things across VinaX',
    changes: [
      { type: 'new', text: 'Player — song bookmarks (mark a moment, jump back to it), a sleep timer that fades out over its last 30 seconds and stops on the minute, Ambient mode in Now Playing (after 45 s untouched: big artwork and a clock), Share this moment (a link that starts at that second), and picture-in-picture for music videos.' },
      { type: 'new', text: 'Library — pin playlists, a 7-day Recently deleted with Restore, duplicate finder, sort and Shuffle play, Copy or Share a playlist as text, collage covers, playlist emoji and description, and a Downloaded-only filter in the app.' },
      { type: 'new', text: 'Home — Because you liked “…” shelf, a listening-streak card with milestones, and a Song of the day card. Explore — decade radio, pick-a-year, a language × mood grid and Surprise album.' },
      { type: 'new', text: 'Search — find a song by its lyrics (paste any line), sort results (popular, newest, longest, A→Z), pinned and removable recent searches, filter within results, and Play all / Queue all.' },
      { type: 'new', text: 'Stats — a weekly report card versus last week and a 12-week listening calendar with streaks. History — search, day filters, remove any entry, Clear last hour / today.' },
      { type: 'new', text: 'Settings — custom accent colour (any hex, with a readable light-theme variant), Display size, High contrast, Data saver, Startup page, alarm wake-with-a-playlist and Gentle wake (30-second fade-in).' },
      { type: 'new', text: 'Everywhere — Undo on toasts (Not interested, Never play, Listen Later), swipe a song right to queue it or left to save it for later, Your history with this song in every song menu, and home-screen shortcuts (Search, Liked, Listen Later, VinaX AI).' },
    ],
  },
  '5.16.0': {
    title: 'VinaX AI, thirteen new tricks',
    changes: [
      { type: 'new', text: 'Slash commands — type / in the composer: /playlist <vibe> builds a playlist right in the chat, /now shows what’s playing, /lyrics explains the current song, /mood <mood> starts music, /summary recaps the chat, plus /think, /web, /prompts, /export and /clear. Tab completes.' },
      { type: 'new', text: 'Now-playing context — one tap lets the assistant see the song that’s playing (title, artist, film, year and the opening lyrics), so “who composed this?” or “what does this line mean?” just work. Paste a VinaX song link and it reads that song too.' },
      { type: 'new', text: 'Follow-up chips — every substantial reply ends with up to three suggested next questions you can tap.' },
      { type: 'new', text: 'Reply in your language — Auto, English, Telugu, Hindi, Tamil, Kannada, Malayalam, Tenglish or Hinglish — and a reply style: Brief, Detailed, Simple, Steps or Table. Both remembered.' },
      { type: 'new', text: 'Shorten, Expand and Simplify any answer in one tap. Listen reads a reply aloud with your device’s voice. Pin keeps a reply at the top of the chat. Branch continues from any point in a new chat.' },
      { type: 'new', text: 'Today for you — a small brief on the welcome screen built on your device: the date, a festival on or coming up, your listening so far, and three prompts tailored to it.' },
      { type: 'new', text: 'Saved prompts — your own prompt library (welcome screen or /prompts). Song lists gain a Save as playlist button beside Play all and Queue all.' },
    ],
  },
  '5.15.0': {
    title: 'Twenty-four more admin tools',
    changes: [
      { type: 'new', text: 'Admin console — 24 new tools: Feature Usage, Listening Heatmap, Onboarding Funnel, Song Drilldown, Skip Report, Search Synonyms, Catalog Sources, Language Order, Blocklist Import/Export, AI Starter Prompts, AI Quick Actions, AI House Rules, Cron Health, Status History, Environment Checklist, Query Console, Release Notes, Maintenance Scheduler, Minimum App Version, Broadcast Message, Home Greeting, Help Center FAQ, Announcement Composer and Pinned Tools.' },
      { type: 'new', text: 'The team can now publish search synonyms (so “arr” finds A. R. Rahman), switch catalogue sources on or off, set the Home language order, add starter prompts and quick actions to VinaX AI, and put extra questions at the top of Help — all live within a minute, no update needed.' },
      { type: 'new', text: 'Broadcast message: a one-time note every listener sees on their next open, with an optional in-app link. Home greeting: a custom line under the Home headline for a chosen period.' },
      { type: 'improved', text: 'Maintenance can be scheduled ahead of time and the site flips itself to maintenance and back. A minimum app version can require an update for old Android builds.' },
      { type: 'improved', text: 'VinaX AI follows house notes from the team when relevant, and its welcome chips and starter prompts can change without a release.' },
    ],
  },
  '5.14.0': {
    title: '43 festivals, 43 looks',
    changes: [
      { type: 'new', text: 'Every festival now has its own full theme with a real photographic backdrop, tinted page canvas, ambient glow, hand-drawn motif, top ribbon and motion treatment.' },
      { type: 'new', text: 'Twenty more days on the calendar: Valentine’s, Women’s Day, Vishu · Baisakhi · Puthandu · Bihu, Akshaya Tritiya, Buddha Purnima, Mother’s Day, Bakrid, Telangana Formation Day, Father’s Day, Guru Purnima, Friendship Day, Raksha Bandhan, Teachers’ Day, Gandhi Jayanti, Navratri, Halloween, Andhra Pradesh Formation Day, Children’s Day, Chhath Puja and Guru Nanak Jayanti. Diwali now runs Dhanteras through Bhai Dooj.' },
      { type: 'new', text: 'Settings → Festival themes: switch the festive look off for the plain theme all year, and see what is on today or coming next.' },
      { type: 'improved', text: 'Home greets you with each festival’s own wish, the AI knows the mood of every festival day, and recommendations lean toward the right languages and moods for all 43.' },
      { type: 'improved', text: 'Light theme during festivals: every accent step is checked for readability on white, and the canvas takes a soft tint of the day’s colour.' },
      { type: 'improved', text: 'Admin → Festival Themes shows a live photo preview of each theme (canvas, ribbon, accent and motion) and marks force-only days.' },
    ],
  },
  '5.13.1': {
    title: 'Faster first load',
    changes: [
      { type: 'improved', text: 'The live lyric line and DJ voice now load only after the app is on screen, keeping the first paint as light as before.' },
      { type: 'fixed', text: 'Build pipeline — the first-load size check now accounts for the player-clock features added in 5.12 (sleep after N songs, A-B loop, never-play filter).' },
    ],
  },
  '5.13.0': {
    title: 'Fourteen new admin tools',
    changes: [
      { type: 'new', text: 'Admin console \u2014 fourteen new tools: Retention Cohorts, Data Quality, Catalog Lookup, Engine Probe, SEO Corpus, Edge & Endpoint Health, Releases & CI, Database Overview, Audit Trail, Feature Flags, Runbook, Config Backup, Trending Pins and Status Note.' },
      { type: 'new', text: 'Feature flags \u2014 the console can now switch parts of the app off for everyone within a minute, without an update. First switches: Run/Preview in VinaX AI code blocks, and Listen Together.' },
      { type: 'new', text: 'Trending pins \u2014 the search chips can lead with up to six searches chosen by the team (a new release, a festival), with community trends filling the rest.' },
      { type: 'improved', text: 'Edge & Endpoint Health checks the live site the way the outage monitor does \u2014 every script and stylesheet the app needs, plus the public endpoints it boots from \u2014 and points at the exact file when something is wrong.' },
    ],
  },
  '5.12.0': {
    title: 'Ten new ways to listen',
    changes: [
      { type: 'new', text: 'Listen Later \u2014 a one-tap \u201ccome back to this\u201d list from any song menu, with its own page under Your Music. Play all, queue all, and tap Done as you go.' },
      { type: 'new', text: 'Never play an artist \u2014 pick \u201cNever play \u2026\u201d from a song menu and that artist is dropped from every feed, mix, radio and autoplay. Undo any time in Settings \u2192 Never play.' },
      { type: 'new', text: 'A-B repeat \u2014 loop any passage of a song. Open More in Now Playing, tap A at the start and B at the end; Clear to stop.' },
      { type: 'new', text: 'Sleep after 3, 5 or 10 songs \u2014 alongside the minute timer, and the count shows in the player bar.' },
      { type: 'new', text: 'Import a playlist from text \u2014 paste any list (one song per line, \u201cTitle \u2014 Artist\u201d) in Library \u2192 Import from text and VinaX finds every song and saves it as a playlist.' },
      { type: 'new', text: 'Daily listening goal \u2014 choose 15 minutes to 2 hours in Settings and a ring on Your VinaX fills as you listen through the day.' },
      { type: 'new', text: 'On this day \u2014 a Home shelf of what you were playing on this date last month or last year, built from your own history.' },
      { type: 'new', text: 'Auto theme \u2014 light by day, dark by night, switching on its own at 7 am and 7 pm. Pick \u201cAuto\u201d under Theme.' },
      { type: 'new', text: 'DJ voice \u2014 an optional spoken intro as each song starts, using your device\u2019s own voice. Off by default; switch it on in Settings \u2192 Playback.' },
      { type: 'new', text: 'Live lyric line in the desktop player bar \u2014 the line being sung right now, under the seekbar, whenever a song has synced lyrics.' },
    ],
  },
  '5.11.6': {
    title: 'Light and Black, finished',
    changes: [
      {
        type: 'improved',
        text: 'Light mode is now a proper theme, not a dimmed dark one: a clean white canvas, deep-green buttons with white labels, a white tab bar and player, and a dark halo on focus. Black mode is pure OLED black. Dark stays charcoal with the bright green.',
      },
      {
        type: 'fixed',
        text: 'In Light mode several buttons (Surprise me, New chat, Play all) had black text on dark green, the tab bar was black on a white page, and the mini player\u2019s title was unreadable on its artwork tint \u2014 all fixed. The full-screen video mode now stays dark in every theme.',
      },
    ],
  },
  '5.11.5': {
    title: 'No more false \u201cYou\u2019re offline\u201d',
    changes: [
      {
        type: 'fixed',
        text: 'The \u201cYou\u2019re offline\u201d banner could appear while you were online \u2014 some browsers (especially with a VPN on) misreport the connection. VinaX now checks the network for real before saying so, and clears the banner on its own the moment the connection is confirmed.',
      },
    ],
  },
  '5.11.4': {
    title: 'Never stuck on the splash again',
    changes: [
      {
        type: 'fixed',
        text: 'Fixed an outage where the app stopped at the loading screen saying \u201cUpdating\u2026\u201d and never opened. A network cache was handing the app a web page where its program file should have been, and every refresh asked for the exact same thing \u2014 so refreshing could not help. VinaX now asks again in a way the cache cannot answer from memory, and recovers by itself.',
      },
      {
        type: 'improved',
        text: 'A monitor now loads the live site every half hour and checks that every file it needs is really there and really is what it claims to be, so a problem like this is caught in minutes instead of being noticed by you.',
      },
    ],
  },
  '5.11.3': {
    title: 'Run, for real this time',
    changes: [
      {
        type: 'fixed',
        text: 'Code the assistant writes now actually runs. The preview was reaching a dead address \u2014 it is wired up properly, so HTML, SVG and JavaScript render and execute in the reply, and \u201cOpen\u201d gives you the real page in a new tab.',
      },
      {
        type: 'improved',
        text: 'Pages that would have died silently now work: browser storage, pop-up dialogs, downloads, fullscreen and clipboard all behave inside the preview. Anything that does fail \u2014 a broken script, a CDN that will not load, a blocked tab \u2014 is reported under the preview instead of leaving a blank box.',
      },
      {
        type: 'improved',
        text: 'Every code block shows its language and line count with Copy, Download and Run; a preview waits for the reply to finish instead of restarting mid-answer.',
      },
    ],
  },
  '5.11.2': {
    title: 'Run actually runs',
    changes: [
      {
        type: 'fixed',
        text: 'HTML, SVG and JavaScript the assistant writes now really run \u2014 the preview was blank and Open gave an empty tab because the app\u2019s security policy blocked the page\u2019s own scripts. Previews now load in their own sandbox, and any error in the code shows under the preview instead of a silent blank.',
      },
    ],
  },
  '5.11.1': {
    title: 'Run code, one New chat',
    changes: [
      {
        type: 'new',
        text: 'Code blocks now have Run: JavaScript runs right in the reply with its output underneath; HTML and SVG run as a live preview and can open in a new tab. Every block shows its language, line count, Copy and Download.',
      },
      {
        type: 'fixed',
        text: 'A reply cut short by its length limit used to lose its Copy and Download buttons \u2014 fixed. New chat no longer stacks blank chats: it reuses the empty one.',
      },
    ],
  },
  '5.11.0': {
    title: 'VinaX AI, unleashed',
    changes: [
      {
        type: 'new',
        text: 'A true general assistant. It answers in whatever language and script you write \u2014 Telugu, Hindi, Tamil, English or romanised \u2014 and switches the moment you do. Coding requests get a plan, complete runnable code, tests and how to run it.',
      },
      {
        type: 'new',
        text: 'Charts. Ask for a comparison, trend or share and VinaX AI draws it \u2014 bar, line, area and pie, with hover values \u2014 right in the reply, next to diagrams, live HTML/SVG previews, tables and math.',
      },
      {
        type: 'new',
        text: 'Make it yours: tell VinaX AI about yourself in its settings (name, work, languages, how you like answers) and every reply is shaped to you. Quick-action buttons \u2014 Write, Code, Chart, Diagram, Translate, Summarise, Songs, Explain \u2014 set up the prompt in one tap.',
      },
      {
        type: 'improved',
        text: 'Bigger conversations: up to 8 attachments, code and documents up to 2 MB, 40 turns of memory, longer replies. Right-click, text selection and drag work normally on the AI page.',
      },
    ],
  },
  '5.10.0': {
    title: 'VinaX AI plays the songs it names',
    changes: [
      {
        type: 'new',
        text: 'Every song VinaX AI recommends is now a playable card \u2014 artwork, title, artist, tap to play, or add it to your queue. Ask for \u201cten songs for a rainy evening\u201d and press Play all.',
      },
      {
        type: 'improved',
        text: 'A simpler engine picker: Auto, Balanced, Fast, Deep, Creative and Translate up front, with every other engine one tap away under Advanced.',
      },
      {
        type: 'improved',
        text: 'The chat screen wears the new look: black sidebar, clean full-width replies, a rounded composer with a white send button, and menus that match the rest of the app.',
      },
    ],
  },
  '5.9.3': {
    title: 'In our own words',
    changes: [
      {
        type: 'improved',
        text: 'Release notes, labels and settings now describe every feature in VinaX\u2019s own words \u2014 no other apps or assistants named anywhere in the product.',
      },
    ],
  },
  '5.9.2': {
    title: 'Menus, buttons and controls, polished',
    changes: [
      {
        type: 'fixed',
        text: 'The \u22ee menu on Now Playing could not be tapped while a video played \u2014 an invisible glow behind the artwork was catching the tap. Fixed.',
      },
      {
        type: 'improved',
        text: 'Overflow and right-click menus, icon buttons, toasts, sliders, search fields and outlined buttons all follow the new look: #282828 menus with roomy rows, grey icons that turn white, a white seek bar that goes green on hover, pill inputs, and a solid white toast.',
      },
      {
        type: 'fixed',
        text: 'A few green and white buttons still carried white text or icons from the old palette (AI mic, chat player, Search and Library headers, the quiz disc) \u2014 all readable again.',
      },
    ],
  },
  '5.9.1': {
    title: 'Full-screen video, pinned',
    changes: [
      {
        type: 'fixed',
        text: 'Tap-to-hide on a video now pins the clip to the whole screen \u2014 no more black band above it when the page had been scrolled or dragged. Swipe up or down for next / previous and double-tap to seek still work in full-screen.',
      },
    ],
  },
  '5.9.0': {
    title: 'A bold new look',
    changes: [
      {
        type: 'new',
        text: 'A whole new look: black sidebar, player bar and tab bar over a deep charcoal canvas, one green accent, bold white headings, pill buttons, and cards that lift a green play button when you hover. Every page, every feature, exactly where it was.',
      },
      {
        type: 'new',
        text: 'Now Playing widget for your Android home screen: artwork, song, artist and previous / play-pause / next \u2014 controls that work without opening the app. Long-press your home screen \u2192 Widgets \u2192 VinaX.',
      },
      {
        type: 'improved',
        text: 'The video canvas is now truly full-screen: the clip fills the entire screen behind the player on phones and desktop, the artwork steps aside, and the controls sit over a soft bottom gradient. Tap the clip to hide the controls; tap again to bring them back.',
      },
    ],
  },
  '5.8.2': {
    title: 'Video, front and centre',
    changes: [
      {
        type: 'new',
        text: 'Tap to hide the controls. When a song has a video, one tap on it clears everything away \u2014 just the clip, a thin progress line and the song name. Tap again to bring the controls back; double-tap seek and favourite still work.',
      },
      {
        type: 'improved',
        text: 'The video canvas on phones now plays edge to edge, pixel-sharp, in the artwork\u2019s place \u2014 no more blurry, zoomed-in crop \u2014 and full-screen mode centres it on black. On desktop the clip stays the full-bleed backdrop behind the player.',
      },
      {
        type: 'improved',
        text: 'More songs find their video: the match now checks every credited name and the film, prefers the exact title over a remix, and never accepts a different song with the same name.',
      },
      {
        type: 'new',
        text: 'Android updates now offer Update now or Update later. Later keeps the reminder on Home and asks again tomorrow; Settings \u2192 Check for updates always shows it.',
      },
    ],
  },
  '5.8.1': {
    title: 'A calmer, more formal VinaX',
    changes: [
      {
        type: 'improved',
        text: 'The whole app takes on a cleaner, more professional look: flat surfaces with hairline borders, tighter corners, one solid accent and short, calm motion. The floating glows, press blooms, animated aurora blobs and hero washes are gone \u2014 the music and your artwork are the only things that shine.',
      },
      {
        type: 'improved',
        text: 'Every page changes look, but nothing moves: layouts, navigation and features stay exactly where you know them. Your theme, accent and glass settings are all respected.',
      },
    ],
  },
  '5.8.0': {
    title: 'A formal new admin console',
    changes: [
      {
        type: 'new',
        text: 'The admin console has been redesigned from the ground up in a clean, formal style: flat surfaces, hairline borders, one calm accent, a strict spacing grid and restrained typography \u2014 the glows, blurs and gradients are gone, so every dashboard reads like a professional operations panel.',
      },
      {
        type: 'improved',
        text: 'One token system now drives the whole console, so the light theme is a true counterpart of the dark one, tables and cards share the same rhythm on every tool, and controls (buttons, inputs, selects, segmented tabs, switches) look and behave identically everywhere \u2014 on desktop, tablet and phone.',
      },
      {
        type: 'improved',
        text: 'Header actions are labelled in plain words (CSV, JSON, Report, Alerts, Theme, Refresh) instead of icons, the sign-in screen is a proper form, and the sidebar\u2019s categories and active tool are easier to scan.',
      },
    ],
  },
  '5.7.12': {
    title: 'The canvas goes full screen',
    changes: [
      {
        type: 'improved',
        text: 'The video canvas is now truly full-screen everywhere: on phones and desktop alike, the clip fills the whole Now Playing view and the artwork card steps aside so nothing covers the video — the same immersive look the premium players use.',
      },
      {
        type: 'improved',
        text: 'The ART toggle stays right where the artwork was: one tap brings the still art back (and the video away), and your choice is remembered on that device.',
      },
    ],
  },
  '5.7.11': {
    title: 'The canvas fits every screen',
    changes: [
      {
        type: 'improved',
        text: 'The video canvas now adapts like the big players: on phones the clip fills the whole Now Playing screen behind your controls \u2014 the immersive look \u2014 while on desktop it plays inside the artwork square. It switches automatically with your screen size.',
      },
      {
        type: 'improved',
        text: 'Only one video ever decodes at a time, so the canvas stays light on battery; the ART/VIDEO toggle works on both layouts and remembers your choice.',
      },
    ],
  },
  '5.7.10': {
    title: 'The artwork comes alive',
    changes: [
      {
        type: 'new',
        text: "Now Playing gets a video canvas: when the song you're playing has its official music video, the artwork square becomes a silently looping clip while the full track keeps playing \u2014 the premium-player look. A small toggle on the art switches back to still artwork, and your choice is remembered.",
      },
      {
        type: 'improved',
        text: 'The canvas is strict about identity: a video only appears when it truly belongs to the playing song, and artwork instantly takes over if the clip is missing or fails.',
      },
    ],
  },
  '5.7.9': {
    title: 'Music videos arrive',
    changes: [
      {
        type: 'new',
        text: 'A new Videos section: search music videos or browse shelves in your languages, then watch in a cinematic full-width player \u2014 music pauses automatically when a video starts, and one tap plays the full track in the music player.',
      },
      {
        type: 'improved',
        text: 'The player is honest about sources: where the catalog only carries the official preview clip it says so \u2014 and full-length videos start playing automatically the moment the source provides them.',
      },
    ],
  },
  '5.7.8': {
    title: 'Ad network ownership tag',
    changes: [
      {
        type: 'improved',
        text: 'A single inert ownership tag in the page head lets the ad network verify the site instantly. It is plain metadata \u2014 no script, no tracker \u2014 and ads themselves still load only on the Ads page.',
      },
    ],
  },
  '5.7.7': {
    title: 'Sponsorships go live on the Ads page',
    changes: [
      {
        type: 'new',
        text: 'The Ads page now carries a real sponsored placement. It is scoped hard to that one page \u2014 the ad script loads only when you open Ads, and every other screen keeps loading zero ad scripts and zero trackers.',
      },
      {
        type: 'improved',
        text: 'Site ownership for the ad network is proven by a standard /ads.txt file, so the rest of the app needed no changes at all.',
      },
    ],
  },
  '5.7.6': {
    title: 'A seat for sponsorships',
    changes: [
      {
        type: 'new',
        text: 'A new Ads page joins the sidebar under Explore. Nothing is live there yet \u2014 sponsored placements will be configured later, and until then the page loads no ad scripts and no trackers.',
      },
    ],
  },
  '5.7.5': {
    title: 'A formal, organized admin console',
    changes: [
      {
        type: 'improved',
        text: 'The Admin Dashboard is fully reorganized: all 26 tools now live under eight formal categories \u2014 Dashboards, Audience, Catalog, Promotion, Analytics, AI & Engines, Operations, and Settings \u2014 with collapsible groups, tool counts, and a category trail over every screen.',
      },
      {
        type: 'improved',
        text: 'Admin navigation is tidier: collapsed categories are remembered per browser, the current tool stays visible even inside a collapsed group, and search finds any tool no matter which category it is folded into.',
      },
    ],
  },
  '5.7.4': {
    title: 'The app opens with no internet',
    changes: [
      {
        type: 'fixed',
        text: "Opening the app with no internet works again. The offline copy of the app was frozen at install time and went stale after updates until it could no longer start \u2014 the no-internet error many of you hit. It now refreshes itself every time you use the app online, so the next offline launch always has a complete, current copy.",
      },
      {
        type: 'improved',
        text: 'The offline copy is also more resilient while saving: one missing file can no longer block the whole offline shell from being stored.',
      },
    ],
  },
  '5.7.3': {
    title: 'Downloads that play the moment the app opens',
    changes: [
      {
        type: 'fixed',
        text: 'Offline downloads on Android are fixed for real: saved songs are playable from the very first second the app opens \u2014 even with no internet \u2014 instead of falling back to streaming and failing.',
      },
      {
        type: 'improved',
        text: "Downloads now save into the app's own folder on your phone's storage and play straight from the local file, the way a proper offline player should.",
      },
    ],
  },
  '5.7.2': {
    title: 'Lyrics you can trust again',
    changes: [
      {
        type: 'fixed',
        text: "Lyrics matching got strict: a lookup can no longer bring back a different song's words \u2014 titles must truly match before lyrics are shown, so a Telugu track can't display an unrelated English song again.",
      },
      {
        type: 'fixed',
        text: 'Lyrics load faster and more reliably: when a music source does not carry lyrics, VinaX skips straight to one that does instead of wrongly marking the main source unhealthy.',
      },
    ],
  },
  '5.7.1': {
    title: 'The queue feels the vibe now',
    changes: [
      {
        type: 'improved',
        text: 'The AI DJ and next-song picks now read the vibe of what you are playing — a sad song pulls soulful company, a mass number pulls beats — and a pinned mood steers everything even harder.',
      },
      {
        type: 'new',
        text: 'Fresh trends get real weight: this year\'s releases and the songs everyone is playing right now rise in every queue, and late nights drift naturally toward calmer picks.',
      },
    ],
  },
  '5.7.0': {
    title: 'VinaX V5.7 — the production cut',
    changes: [
      {
        type: 'new',
        text: 'The big V5.7 release rolls up everything recent: downloads that truly play offline, a Downloads tab in the app bar, a Home that never repeats itself, tappable song credits, Apple-smooth lyrics, eighteen selectable AI engines with live formatting, and the new VinaX Music API leading the music sources.',
      },
      {
        type: 'improved',
        text: 'Under the hood: every engine seat rides a live, probe-verified model with honest failover, and the whole pipeline — tests, security headers, release hygiene — is green end to end.',
      },
    ],
  },
  '5.6.7': {
    title: 'VinaX Music API takes the lead',
    changes: [
      {
        type: 'improved',
        text: 'The VinaX Music API is now the main music source for search and playback, with the first-party catalog standing right behind it — if it ever sleeps or stumbles, songs keep flowing without a beat missed.',
      },
    ],
  },
  '5.6.6': {
    title: 'The new music source, on the dashboard',
    changes: [
      {
        type: 'improved',
        text: 'The owner dashboard now health-checks the new VinaX music mirror alongside every other song source, so its status is always one tap away.',
      },
    ],
  },
  '5.6.5': {
    title: 'A third music source in reserve',
    changes: [
      {
        type: 'new',
        text: 'VinaX now has its own hosted music catalog mirror standing by — if the main song sources ever stumble, searches and playback fall through to it automatically.',
      },
    ],
  },
  '5.6.4': {
    title: 'Balanced seat back on a healthy engine',
    changes: [
      {
        type: 'fixed',
        text: 'The Balanced engine was riding an API key that had gone dead — it now runs on the proven Lightning engine, answering in under a second again.',
      },
    ],
  },
  '5.6.3': {
    title: 'Healthier engines, honest lights',
    changes: [
      {
        type: 'fixed',
        text: 'Two core engines had quietly died upstream and were dragging the failover chain down with them — the balanced and fast seats now run on live, probe-verified engines, so every chat answers quickly again (voice replies included).',
      },
      {
        type: 'improved',
        text: 'The two Nemotron nano keys were re-matched to the models in the owner sheet, and the admin bench now shows the true pin for every lane.',
      },
    ],
  },
  '5.6.2': {
    title: 'Engine picker polish',
    changes: [
      {
        type: 'fixed',
        text: 'The VinaX AI engine picker now scrolls — all eighteen engines fit on any screen instead of spilling past the top.',
      },
      {
        type: 'improved',
        text: 'Engine nicknames are now the only model names shown anywhere — the admin dashboards included; raw internal model ids no longer appear.',
      },
    ],
  },
  '5.6.1': {
    title: 'Eighteen engines, all yours to pick',
    changes: [
      {
        type: 'new',
        text: 'VinaX AI now lets you choose from all eighteen engines — from VinaX K3 and VinaX DP V4 PRO to VinaX CGT 120B — each under its own name, with AUTO still picking for you.',
      },
      {
        type: 'improved',
        text: 'The engine roster was rebuilt around the eighteen live keys: retired engines are gone from every menu and monitor, and if an engine has a bad moment a sibling answers and the reply chip says so honestly.',
      },
    ],
  },
  '5.6.0': {
    title: 'Offline that finally works, and an AI that writes beautifully',
    changes: [
      {
        type: 'fixed',
        text: 'Downloaded songs now play with data off — even after closing the app. Saved audio plays straight from local storage through a path that cannot touch the network.',
      },
      {
        type: 'fixed',
        text: 'Voice mode and the mic button no longer close the app on Android.',
      },
      {
        type: 'new',
        text: 'VinaX AI now formats its answers live while typing — headings, bold, lists, code and tables render as they stream, like the big chat apps — plus 👍/👎 on every reply and an Edit button on your messages.',
      },
      {
        type: 'improved',
        text: 'Synced lyrics now glide smoothly with the voice, Apple-Music style, instead of stepping a beat behind.',
      },
      {
        type: 'improved',
        text: 'The queue got sharper: songs from the same film, the same composer and the same era now rank higher, a pinned mood steers every pick, and overplayed artists rest.',
      },
      {
        type: 'fixed',
        text: 'The 🎬 film chip in the player is now always tappable, even when the catalog gives the movie no page — it opens a search instead.',
      },
    ],
  },
  '5.5.4': {
    title: 'Tap the people behind the song',
    changes: [
      {
        type: 'new',
        text: 'The player now shows who made the song right under the title — 🎼 composer, 🎤 singers, ✍️ lyricist and the 🎬 film — and every credit is tappable, taking you straight to that artist or movie.',
      },
    ],
  },
  '5.5.3': {
    title: 'A Home that never repeats itself',
    changes: [
      {
        type: 'new',
        text: 'Home now rebuilds itself differently on every open — shelves rotate through moods, time of day, eras and your favourite artists, so no two visits look the same.',
      },
      {
        type: 'improved',
        text: 'Morning, evening and late-night now each get their own vibe on Home, and the shelves you just saw are steered away from on the next visit.',
      },
    ],
  },
  '5.5.2': {
    title: 'Downloads, one tap away',
    changes: [
      {
        type: 'new',
        text: 'The Android app now has a Downloads tab right in the bottom bar — your saved songs are one tap away, no digging through the Library.',
      },
      {
        type: 'new',
        text: 'Open the app with no internet and it now lands straight on your Downloads — the screen that actually works offline — instead of an empty Home.',
      },
    ],
  },
  '5.5.1': {
    title: 'Downloads that play offline. Every time.',
    changes: [
      {
        type: 'fixed',
        text: 'Downloaded songs now truly play with no internet \u2014 100%. Saved audio is kept inside the app\u2019s own storage and served directly by the app with full seeking, instead of relying on an Android file link that could silently fail. Existing downloads are upgraded automatically the first time you open the app.',
      },
    ],
  },
  '5.5.0': {
    title: 'A smarter queue that never repeats, and 13 AI engines',
    changes: [
      {
        type: 'new',
        text: 'The Next Song algorithm, AI DJ and Home were rebuilt on VinaX Flow: songs are gathered from four corners of the catalog, locked to your language, cleaned of duplicate copies (the same song under different uploads now counts as ONE song), and sequenced like a live DJ set \u2014 no artist twice in a row, a fresh shuffle every round, and one shared memory so Home and the queue stop repeating each other.',
      },
      {
        type: 'new',
        text: 'VinaX AI now has 13 selectable engines \u2014 including AUTO, which reads each question and picks the best engine for it, plus PRO for deep analysis, M3, K3, TRANSLATE for 12+ languages, and GLIMMER for visual-creative ideas. Every engine was live-tested before joining.',
      },
      {
        type: 'improved',
        text: 'Even when an AI engine has a slow minute, your queue never breaks and never repeats: the app builds a valid, varied continuation on its own and the AI only fine-tunes the order when it answers in time.',
      },
      {
        type: 'improved',
        text: 'Translation got honest: the seat now runs on an engine that actually handles Telugu properly, verified live.',
      },
    ],
  },
  '5.4.0': {
    title: 'Downloads work fully offline, and a new AI brain',
    changes: [
      {
        type: 'fixed',
        text: 'Offline downloads finally work like they should: the app now saves everything it needs while you are online, so with no internet Downloads opens instantly and your saved songs play. The flashing screen when tapping the offline downloads link is gone. Open the app online once after updating and you are set.',
      },
      {
        type: 'fixed',
        text: 'The AI DJ was quietly failing and falling back to the same list every time. Its engines now answer fastest-first, made-up picks like (2024 Remix) are cleaned to the real songs, every suggestion must match the song it names before it enters your queue, and even on a bad engine minute you still get a fresh shuffle of real songs from your library — never a repeat, never junk.',
      },
      {
        type: 'new',
        text: 'A new multi-model AI engine under the hood — a dedicated real-time DJ engine, an upgraded Think engine, plus translation, safety and taste models, every one live-tested before it went in, with automatic fallbacks so one slow engine never takes a feature down.',
      },
      {
        type: 'improved',
        text: 'The AI DJ digs through a wider musical neighborhood each round — blending the current song\'s orbit with one of your recent favourites — so back-to-back sessions genuinely differ.',
      },
    ],
  },
  '5.3.0': {
    title: 'Festivals come alive, the AI reads the room',
    changes: [
      {
        type: 'new',
        text: 'Every festival look was redesigned from scratch — all 23 now feel real and different: diyas and sparkles rise on Diwali, colours rain on Holi, petals drift for Onam, snow falls at Christmas, each with its own colours and glow. It all appears and disappears on its own.',
      },
      {
        type: 'new',
        text: 'The AI got much more personal. The AI DJ, next-song picks and your Home now read the moment — the hour, the day of the week (Saturday night leans party, workday midday stays steady), your live energy (skip a few and it changes direction to lift you), and the festival being celebrated, with a festive shelf on Home during one.',
      },
      {
        type: 'new',
        text: 'New Help guides — “Make the app yours” walks you tap-by-tap through themes, accents, the glass dials and your Home layout, and the FAQ now explains the festival looks and the smarter picks.',
      },
      {
        type: 'fixed',
        text: 'The Glass effect and Background blur sliders now actually work on phones — an old battery optimisation was silently ignoring them. The phone range stays battery-friendly: zero still costs nothing.',
      },
      {
        type: 'fixed',
        text: 'Settings reads properly on small screens — wide controls like the accent colours and sliders now sit below their label instead of squeezing the text into one word per line, and the last accent dot is no longer cut off.',
      },
      {
        type: 'fixed',
        text: 'Claiming a username is airtight now — a name that is already taken can no longer be grabbed by a second person.',
      },
    ],
  },
  '5.2.0': {
    title: 'A big one — festivals, faster home, calmer notifications',
    changes: [
      {
        type: 'fixed',
        text: 'Songs play again everywhere. The stream resolver was handing out signed links that started getting refused, so tracks skipped — streaming now resolves directly with no expiring token in the way, and offline downloads on Android are more reliable too.',
      },
      {
        type: 'new',
        text: 'No ads anywhere, ever — website, Android app and Kid mode alike. No ad cookies, no ad networks, nothing about your listening shared with anyone.',
      },
      {
        type: 'new',
        text: 'Every Indian festival now dresses up the whole app automatically — Sankranti, Holi, Eid, Onam, Ganesh Chaturthi, Dussehra, Diwali, Christmas, New Year and more. The theme arrives the day before and bows out the day after, on its own.',
      },
      {
        type: 'new',
        text: 'Moving to a new phone is part of sign-up now: “Move from old device” beams your taste, favourites and history across with one encrypted QR, before you play a single song.',
      },
      {
        type: 'new',
        text: 'Android: a quick-play home-screen widget — one tap starts your Aura Mix without opening the app first.',
      },
      {
        type: 'improved',
        text: 'Notifications got calmer and smarter: never between 11pm and 8am your local time, and never more than one a day — so a good song reaches you at a good moment, not at 3am.',
      },
      {
        type: 'improved',
        text: 'Home feels smoother — a single, snappier pull-to-refresh (no more double spinner), consistent page-entrance animations across Home, Discover, Charts and Library, and gentler artwork motion throughout.',
      },
    ],
  },
  '5.1.0': {
    title: 'Playback restored, ads gone for good',
    changes: [
      {
        type: 'fixed',
        text: 'Songs play again everywhere. The stream resolver was handing out signed CDN links that started answering "Access Denied", so every track skipped — streams now resolve directly on VinaX servers with no expiring token in the path.',
      },
      {
        type: 'new',
        text: 'No ads anywhere, ever. The last ad slots have been removed from the website — VinaX is now completely ad-free on web, Android, and Kid mode alike, with no ad cookies and no ad networks.',
      },
      {
        type: 'new',
        text: 'Moving to a new phone is now part of sign-up: the welcome screen offers "Move from old device" (encrypted QR handoff) alongside file import, so your taste, favorites and history come across before you play a single song.',
      },
      {
        type: 'improved',
        text: 'Pull-to-refresh on Home is smoother and single-spinnered, offline downloads on Android are more reliable, and the admin dashboard got a round of fixes across User Management, the world map, and double-click behavior.',
      },
    ],
  },
  '5.0.0': {
    title: 'Song delivery goes first-party',
    changes: [
      {
        type: 'new',
        text: 'VinaX now serves songs from its own first-party catalog API as the primary source. Search, playback, and the daily song push no longer depend on community-run wrappers being up.',
      },
      {
        type: 'improved',
        text: 'The community wrappers (saavn.sumit.co, nepotuneapi) remain as automatic fallbacks only — if the first-party API is ever unreachable, songs keep flowing without you noticing.',
      },
      {
        type: 'fixed',
        text: 'Removed the dead saavn.dev endpoint (DNS no longer resolves) and the b4a.run mirror from every remaining call site, including the daily song-push cron and the Admin push composer. No more silent failures or wasted requests on endpoints that can never answer.',
      },
    ],
  },
  '3.9.2': {
    title: 'Living glass everywhere',
    changes: [
      {
        type: 'new',
        text: 'The Admin console picks up six new sections: Song Management, Playlist Management, Home Screen Management, Categories & Genres, Banner & Promotion, and App Configuration. Sidebar reorganised into six labeled groups with a live search filter across all sections. KPI cards get inline icons + trend chips; sparklines carry gradient underlays and hover tooltips.',
      },
      {
        type: 'improved',
        text: 'Light mode now feels alive. Every glass surface — cards, sidebar, navbar, mini-player, modals — carries a soft wash of the currently-playing artwork\'s color, matching what dark mode already does. When nothing is playing the tint falls back to a tasteful neutral. Contrast stays at WCAG AA everywhere.',
      },
      {
        type: 'improved',
        text: 'The welcome tour now uses real icons instead of emoji, names all seven VinaX AI engines (FLASH, 20B, SUPER, INSTANT, 120B, ULTRA, NANO 3), teaches the ⌘K / Ctrl+K command palette with an inline illustration, includes a Back button, and shows a step counter. Every claim in the tour is now true about the current product.',
      },
      {
        type: 'fixed',
        text: 'Release APK signing hardened. Previous state: `git tag v*` produced a debug-signed APK using a keystore committed publicly in the repo — anyone who cloned the repo could produce update-compatible builds and impersonate an OTA update. Now: release workflow requires ANDROID_KEYSTORE_BASE64 and produces a real signed release. Every third-party GitHub Action is pinned by SHA, cron workflows retry + open an issue on failure, CI Node version aligned to 22.',
      },
    ],
  },
  '3.9.0': {
    title: 'Home, refreshed',
    changes: [
      {
        type: 'new',
        text: 'Pull down on Home to refresh — every shelf re-fetches from source, gives you a fresh set of picks. Works on Android, iOS Safari, and any browser with touch input.',
      },
      {
        type: 'new',
        text: 'A lot more Home shelves. Most Listened, On Repeat, Repeat Rewind (older favourites you\'re playing again), Because You Listened To, Fresh Finds, Hidden Gems, Trending Near You, Trending Artists and Trending Albums. A rotating grid of six mood picks that changes daily. A small chip row of genre and language collections. A seasonal shelf that swaps itself in when it makes sense (Monsoon Melodies, Weekend Party, festival specials).',
      },
      {
        type: 'improved',
        text: 'The play button on every album/song card is smaller and less obtrusive on touch. Instead of a big accent-filled chip covering the artwork, you get a small frosted circle in the corner with a soft bottom scrim. On desktop, hovering the card grows the chip and fills it with the accent for a cleaner, faster browse experience.',
      },
      {
        type: 'improved',
        text: 'The mini-player pulses briefly when the song changes, and shows a subtle shimmer over the artwork while buffering — so you always know the app hasn\'t frozen. The desktop player carries a very faint tint from the current artwork\'s living colour, so the chrome feels alive with the music.',
      },
      {
        type: 'improved',
        text: 'The bottom nav dock now has a springy bloom when you change tabs, and the VinaX AI tab breathes gently to remind you it\'s there. The desktop sidebar has hairline dividers between groups, sharper active-state accents, and a small footer strip with the release name and the "no account · private" promise.',
      },
      {
        type: 'improved',
        text: 'The design-system stylesheet went from 2,364 lines of five stacked design eras fighting each other to 1,438 lines of one single-source-of-truth "Living Glass" system. No user-visible change in most places — but every future theme tweak now touches one place instead of five, and load times shaved a fraction of a second.',
      },
      {
        type: 'fixed',
        text: 'The "What\'s New" sheet now actually fires after every real update. The previous check compared against a version number that hadn\'t been bumped in a dozen builds, so the sheet was never armed. It now watches the top changelog entry itself — new entry, new sheet, always.',
      },
      {
        type: 'fixed',
        text: 'A cluster of edge-case race conditions in the audio engine, Google Cast handoff, media-session actions and Listen Together sync — plus a full-repo security pass on the server side (rate limits, signed device IDs, admin-panel XSS hardening). Nothing visible on the surface; the app just fails less often at the seams.',
      },
      {
        type: 'new',
        text: 'Three new user guides under docs/user-guide/: replay-and-resume, import-export-your-data, keyboard-shortcuts.',
      },
    ],
  },
  '3.8.0': {
    title: 'A calmer, quieter VinaX',
    changes: [
      {
        type: 'improved',
        text: 'The whole app has been redesigned. Surfaces now sit on solid ink instead of frosted glass, edges are hairline sharp, colour is used only where it matters — the primary indigo accent leads, everything else gets out of the way. Same VinaX, just quieter and easier on the eyes.',
      },
      {
        type: 'improved',
        text: 'Typography is tighter, buttons read as buttons and cards read as cards. Every corner in the app now lands on one of three consistent radii, and shadows show up only where depth is doing real work — dropdowns, sheets, the floating player.',
      },
      {
        type: 'improved',
        text: 'Contrast improved across dark and light modes. Primary text now clears WCAG AAA on both canvases and the primary CTA passes AAA too.',
      },
      {
        type: 'fixed',
        text: 'A cluster of hardcoded purple and cyan hover glows left over from earlier redesigns is gone; the whole app now flows through one design-token layer, so future theme tweaks touch one place instead of ten.',
      },
      {
        type: 'fixed',
        text: 'The "What’s New" sheet now shows up correctly for every update. A legacy check quietly hid it for early adopters whose stored version marker was empty — every update since had been invisible to those listeners.',
      },
    ],
  },
  '3.7.0': {
    title: 'Engines, retuned',
    changes: [
      {
        type: 'improved',
        text: 'Every AI feature now runs on its best-fit engine. We re-checked the health and speed of each engine behind the scenes and matched every feature — everyday chat, quick answers, the AI DJ, your personalized Home, music search and voice — to the fastest, most reliable one for the job. One engine that had started stalling was retired, so replies, playlists and home shelves come back quicker and more dependably across the board.',
      },
      {
        type: 'improved',
        text: 'Everyday chat and the AI DJ feel snappier. The engines powering them were switched to faster, healthier ones, so answers begin sooner and the DJ builds your mix without the occasional long pause.',
      },
    ],
  },
  '3.6.0': {
    title: 'Fresh every time',
    changes: [
      {
        type: 'improved',
        text: 'Home, the AI DJ and your auto-play queue stay fresh. Open Home again, start a new mix, or let a song roll into the next — each one now deliberately mixes up the artists, eras and picks instead of serving the same shelves and the same next songs every time. Even the instant backup shelves rotate, so nothing feels on repeat.',
      },
      {
        type: 'fixed',
        text: 'Search now types exactly what you type. The box is fully yours while you type — your first few letters always land, and the text never jumps, snaps back or gets rewritten as results load. Results still update as you go; nothing is searched or opened until you press Enter or tap a result, just like you would expect.',
      },
      {
        type: 'improved',
        text: 'Your auto-play queue no longer loops the same handful of songs — recently played tracks are skipped so the music keeps moving forward.',
      },
    ],
  },
  '3.5.1': {
    title: 'A home that always loads',
    changes: [
      {
        type: 'fixed',
        text: 'Your personalized Home now builds reliably every time. The shelf builder was switched to a faster, healthier engine and given a smart backup: if it is ever busy or slow, VinaX instantly falls back to a fresh, on-language set of shelves — trending, new releases, classics and picks in your languages — so Home fills with music right away instead of coming up empty.',
      },
      {
        type: 'improved',
        text: 'Home opens noticeably quicker. Building your shelves used to occasionally stall for twenty seconds or more; now it finishes in a few, and it never leaves the page blank while it works.',
      },
    ],
  },
  '3.5.0': {
    title: 'Found everywhere',
    changes: [
      {
        type: 'new',
        text: 'Three new ways in — Top Songs, Trending and Most Searched. Quick, always-fresh pages for the biggest tracks right now, what’s climbing this week, and what everyone else is looking for, with easy jumps into every language.',
      },
      {
        type: 'improved',
        text: 'VinaX is much easier to find on the web. The site map that guides search engines now refreshes itself every half hour, so new songs, albums and pages get discovered fast — no waiting on a nightly rebuild.',
      },
      {
        type: 'fixed',
        text: 'Everyday chat and your personalized Home are snappy and dependable again. The engine behind them was swapped to a fast, healthy one after the previous pick went offline, so replies and home shelves come back quickly instead of stalling.',
      },
    ],
  },
  '3.4.1': {
    title: 'Voice, fixed',
    changes: [
      {
        type: 'fixed',
        text: 'Live voice chat replies almost instantly now. The engine behind spoken answers was moved to a much faster one, so the wait between you finishing a sentence and VinaX talking back drops from several seconds to about half a second — no more sitting in silence wondering if it heard you.',
      },
      {
        type: 'improved',
        text: 'If the fast voice engine is ever busy, VinaX slips through healthy backups — and, if it must, your own device’s voice — so a spoken reply always lands and voice chat never goes quiet on you.',
      },
    ],
  },
  '3.4.0': {
    title: 'A fresh welcome',
    changes: [
      {
        type: 'improved',
        text: 'A warmer first-run tour walks you through VinaX in a few quick, friendly slides — what it is, how to play, and everything VinaX AI can do, voice and all.',
      },
      {
        type: 'improved',
        text: 'The Help, About and Contact pages got a full refresh — clearer answers, current guides for voice, lyrics and shortcuts, and honest, up-to-date wording throughout.',
      },
    ],
  },
  '3.3.3': {
    title: 'Chat, back home',
    changes: [
      {
        type: 'fixed',
        text: 'Everyday chat is back on its own dedicated engine — a thoughtful one that reads your question, thinks it through, then answers cleanly. Replies are dependable and on-topic again instead of leaning on a stand-in.',
      },
      {
        type: 'improved',
        text: 'A quick backup now rides the same lane: if the main engine is ever still thinking when you need an answer, VinaX hands straight to a fast, healthy stand-in so your chat never stalls or comes back blank.',
      },
    ],
  },
  '3.3.2': {
    title: 'Chat, restored',
    changes: [
      {
        type: 'fixed',
        text: 'Everyday chat is quick and dependable again — the engine behind it was swapped to a faster, rock-solid one, so replies start almost instantly and no longer stall or come back blank.',
      },
      {
        type: 'improved',
        text: 'Smarter fallback under the hood: if the main chat engine ever has a wobble, VinaX now slips straight to a healthy backup so your conversation keeps flowing without a hiccup.',
      },
    ],
  },
  '3.3.1': {
    title: 'Never the same twice',
    changes: [
      {
        type: 'fixed',
        text: 'AI Playlist now explores fresh picks every time — ask for the same vibe twice and you’ll get a genuinely different mix, with new artists, eras and deep cuts instead of the same songs again.',
      },
      {
        type: 'improved',
        text: 'It also remembers what your recent playlists already used and deliberately steers away from repeats — unless you ask for a song by name, of course.',
      },
    ],
  },
  '3.3.0': {
    title: 'Voice everywhere, smarter every day',
    changes: [
      {
        type: 'new',
        text: 'Voice chat comes to the Android app — tap the waveform and talk to VinaX AI hands-free, with the same natural voice replying out loud. Voice typing and voice search now work in the app too.',
      },
      {
        type: 'improved',
        text: 'Recommendations learn from you again, day by day — what you played this week now shapes your chats, playlists and expert picks more than last month’s history.',
      },
      {
        type: 'improved',
        text: 'Sharper answers about anything recent: questions that mention this year automatically check the live web, and if a live search ever comes up empty, the AI says so plainly instead of guessing.',
      },
    ],
  },
  '3.2.0': {
    title: 'Production ready',
    changes: [
      {
        type: 'improved',
        text: 'Chat is faster than ever — the everyday engine got a serious upgrade under the hood, so replies now start in a blink instead of keeping you waiting.',
      },
      {
        type: 'fixed',
        text: 'The AI DJ never gets cut off mid-thought — on a slow day it now has the breathing room to finish building your whole queue before handing it over.',
      },
      {
        type: 'improved',
        text: 'A full production pass: every screen, every engine and every feature checked end to end — both themes, desktop and mobile.',
      },
    ],
  },
  '3.1.1': {
    title: 'Lyrics, in step',
    changes: [
      {
        type: 'fixed',
        text: 'Synced lyrics now track the song precisely everywhere — the player’s Lyrics tab, the immersive view, Karaoke, the sidebar strip and the lock screen all follow the same beat, and your saved sync nudge finally applies on every one of them.',
      },
      {
        type: 'improved',
        text: 'Lyrics read beautifully in every theme: the line being sung shines bright and clear, upcoming lines rest softly dimmed, and already-sung lines fade gently back — in dark and light alike.',
      },
    ],
  },
  '3.1.0': {
    title: 'A voice of her own',
    changes: [
      {
        type: 'new',
        text: 'Voice chat now speaks with a natural studio voice — warm, clear and human, arriving sentence by sentence the moment the reply starts.',
      },
      {
        type: 'improved',
        text: 'And it never goes quiet: if the studio voice can’t reach you for a moment, your device’s own voice picks up the very next sentence.',
      },
    ],
  },
  '3.0.4': {
    title: 'A brighter voice',
    changes: [
      {
        type: 'improved',
        text: 'Voice chat sounds warmer and more upbeat — a brighter, bubblier voice greets you the moment it starts talking.',
      },
    ],
  },
  '3.0.3': {
    title: 'Right on time',
    changes: [
      {
        type: 'improved',
        text: 'Every engine now knows today’s date and the time in India — ask “what day is it?”, “what released this week?” or “how far is the next festival?” and the answer starts from the real clock.',
      },
      {
        type: 'improved',
        text: 'Voice chat found a warmer voice — it now picks the nicest female voice your device offers, so replies sound friendlier the moment you say hello.',
      },
    ],
  },
  '3.0.2': {
    title: 'Seven voices',
    changes: [
      {
        type: 'new',
        text: 'All seven engines are now yours to pick in chat — VinaX NANO 3 joins the picker: light, quick, and it genuinely loves finding you songs.',
      },
      {
        type: 'improved',
        text: 'Every engine found its own voice: FLASH answers with precise structure, 20B keeps it warm and brief, SUPER shows how it got there, INSTANT gets straight to the fact, 120B goes big and creative, ULTRA covers every angle, and NANO 3 keeps it light.',
      },
    ],
  },
  '3.0.1': {
    title: 'Better teachers',
    changes: [
      {
        type: 'improved',
        text: 'Every engine went back to school — re-trained with deeper knowledge of the app, so ask anything from “how do I download songs?” to “is VinaX really free?” and you’ll get the right answer.',
      },
    ],
  },
  '3.0.0': {
    title: 'VinaX V1',
    changes: [
      {
        type: 'new',
        text: 'Meet the VinaX V1 engine family — seven fresh engines with simple names: VinaX FLASH for everyday chat, 20B for the fastest answers, SUPER for deep thinking, INSTANT for music knowledge, 120B at the DJ decks, ULTRA behind your home screen and live voice, and NANO 3 working the Search page.',
      },
      {
        type: 'improved',
        text: 'Faster answers everywhere — every engine was re-tuned for its job, so chat, the DJ, playlists, lyrics tools and your smart Home all respond quicker.',
      },
      {
        type: 'improved',
        text: 'A cleaner look: the engine chip on every reply slimmed down, and the version you see is now simply “VinaX V1” — no build-number noise.',
      },
    ],
  },
  '2.7.4': {
    title: 'Expert, focused',
    changes: [
      {
        type: 'improved',
        text: 'The Search page music expert got its quickest engine back — now taught to skip the mumbling and get straight to the songs, so every pick lands in about a second.',
      },
    ],
  },
  '2.7.3': {
    title: 'Scholar, supercharged',
    changes: [
      {
        type: 'improved',
        text: 'VinaX GURU — the music-knowledge engine — moved to a much faster home: artist facts, lyric meanings and translations now answer in a blink instead of a long think.',
      },
    ],
  },
  '2.7.2': {
    title: 'Sharper voices',
    changes: [
      {
        type: 'improved',
        text: 'Your main chat companion moved to a faster engine — replies start sooner and feel just as thoughtful.',
      },
      {
        type: 'improved',
        text: 'The Search page music expert also got a quicker engine, with a fresh backup on standby — song picks now land in a blink.',
      },
      {
        type: 'fixed',
        text: 'Retired two engines that were having a bad week upstream, so nothing waits on them before you get an answer.',
      },
    ],
  },
  '2.7.1': {
    title: 'Steady hands',
    changes: [
      {
        type: 'improved',
        text: 'Smarter engine failover: each AI feature now keeps its own trusted backup engine on standby, so a bad day upstream is covered in the same style — and the main engine takes back over the moment it recovers.',
      },
      {
        type: 'improved',
        text: 'Patience where it earns its keep: engines that think slowly but answer reliably now get the extra seconds they need instead of being cut off mid-thought.',
      },
      {
        type: 'improved',
        text: 'The owner console now shows engine health at a glance — a small dot on every engine goes green, amber or red after each check, with the time it was last checked.',
      },
    ],
  },
  '2.7.0': {
    title: 'Fresh engines',
    changes: [
      {
        type: 'improved',
        text: 'Every AI feature got a new engine tuned to its job — chat, quick answers, deep thinking, music knowledge, the DJ and the home screen each now run on the engine that suits them best.',
      },
      {
        type: 'new',
        text: 'Search gained a music expert: tap “Ask AI for songs” on the Search page, describe a mood, a memory or a half-remembered line, and get real, playable picks in your languages.',
      },
      {
        type: 'improved',
        text: 'The deep-thinking engine keeps its working notes to itself — you always get the polished answer, never the scratchpad.',
      },
      {
        type: 'improved',
        text: 'When an engine has a bad day, your chat now quietly hops across up to four healthy ones — you still get an answer, and the reply chip shows who stepped in.',
      },
    ],
  },
  '2.6.0': {
    title: 'Production ready',
    changes: [
      {
        type: 'improved',
        text: 'VinaX GURU and VinaX MAX now recover cleanly when their engine is slow: the reply comes from a healthy sibling within seconds instead of stalling for half a minute or crashing the chat.',
      },
      {
        type: 'improved',
        text: 'Every shared link, page title and search-engine card now uses the same address — one clean home for VinaX across the web, no duplicate corners.',
      },
      {
        type: 'improved',
        text: 'A full integrity pass touched security headers, admin gates, docs and the whole set of AI engines — and locked it all with new tests so it stays that way.',
      },
    ],
  },
  '2.5.2': {
    title: 'Voice, actually working',
    changes: [
      {
        type: 'fixed',
        text: 'Live voice chat now really replies. The engine that powers voice sometimes returned an empty answer — the server now retries a healthy sibling automatically, so the reply always arrives and is spoken aloud.',
      },
      {
        type: 'fixed',
        text: 'Speaking picks a real installed voice for your language now, instead of leaving it up to the browser’s default (which was silent on some devices).',
      },
      {
        type: 'improved',
        text: 'If the browser refuses to speak the reply at all — a rare but real fault — voice mode says so plainly and points you to text mode, instead of listening in silence.',
      },
    ],
  },
  '2.5.1': {
    title: 'Voice, instantly',
    changes: [
      {
        type: 'fixed',
        text: 'Live voice chat now opens the moment you tap — recognition starts inside the same click, the waveform rides your real microphone, and the mic prompt happens once (not in two rounds).',
      },
      {
        type: 'fixed',
        text: 'Mic dictation gets the same treatment: instant start, and if the browser’s speech service goes quiet for eight seconds it now says so on screen instead of listening forever in silence.',
      },
      {
        type: 'improved',
        text: 'On browsers without a working speech service the buttons speak plainly (“Voice input isn’t supported in this browser”) rather than pretending a fallback that never arrives.',
      },
    ],
  },
  '2.5.0': {
    title: 'Six voices, one stage',
    changes: [
      {
        type: 'new',
        text: 'All six engines are now yours to pick in VinaX AI: VinaX MMX, MSM, MAX, GURU — and two new seats, VinaX WIN (the big creative wildcard) and VinaX NOVA (the balanced all-rounder behind live voice).',
      },
      {
        type: 'new',
        text: 'Replies got the product treatment — tinted code blocks with copy and download, richer markdown everywhere, and a small chip on every answer naming the engine that actually wrote it.',
      },
      {
        type: 'fixed',
        text: 'Voice found its voice: live voice chat and mic dictation now detect a dead browser speech service and switch to on-device recognition (a one-time download), the waveform rides the real microphone, and mic problems say so on screen instead of listening forever in silence.',
      },
      {
        type: 'improved',
        text: 'The owner console’s light theme grew up — readable sidebar, clearly-enabled quick actions, slim rounded chart bars and tidy empty states.',
      },
      {
        type: 'improved',
        text: 'Docs got a spring clean: refreshed README, Help answers for the six engines and voice chat, an updated welcome tour, and a privacy note for on-device speech.',
      },
    ],
  },
  '2.4.0': {
    title: 'Power tools',
    changes: [
      {
        type: 'new',
        text: 'Right-click grew up — a proper VinaX menu on desktop: play, play next, queue, favorite and copy-link on any song; back, search, theme and refresh everywhere else. (Shift+right-click keeps the browser menu.)',
      },
      {
        type: 'new',
        text: 'Press Ctrl/⌘+K anywhere — a command palette that jumps to any page, fires player actions (shuffle, repeat, surprise me…), and finds + plays songs as you type.',
      },
      {
        type: 'new',
        text: 'VinaX AI gained Think and Research buttons — Think routes your question to the deepest engine and answers with a tidy reasoning summary; Research searches the live web and cross-checks multiple sources.',
      },
      {
        type: 'improved',
        text: 'The engines now wear their proper VinaX names everywhere: VinaX MMX, VinaX MSM, VinaX MAX and VinaX GURU in the picker — with VinaX WIN at the DJ decks and VinaX NOVA building your home screen.',
      },
      {
        type: 'improved',
        text: 'Light mode stopped squinting at you — a gently deeper canvas, clearer glass and softer highlights. Same readability, less glare.',
      },
      {
        type: 'fixed',
        text: 'Scrolling behaves everywhere: the owner console keeps its menu in place while each section scrolls on its own, timestamps read correctly again, and showy 3D card tilts were retired across the app.',
      },
    ],
  },
  '2.3.1': {
    title: 'Owner tools',
    changes: [
      {
        type: 'new',
        text: 'The owner console gained an AI Lab — a test bench for all six AI engines: chat with each one directly, watch replies stream in with live latency readouts, and health-check all six in one tap.',
      },
    ],
  },
  '2.3.0': {
    title: 'New brains',
    changes: [
      { type: 'new', text: 'Every AI feature — chat, AI DJ, playlists, your smart Home and voice chat — now answers from a fresh set of engines. Same friendly faces, sharper minds.' },
      { type: 'improved', text: 'The engine picker is a tidy four: Muse (recommended for music), Swift, Sage and Scholar. Two retired engines took a bow.' },
      { type: 'improved', text: 'If one engine has a bad day, another quietly covers its shift — answers keep coming.' },
    ],
  },
  '2.2.0': {
    title: 'Tougher under the hood',
    changes: [
      { type: 'fixed', text: 'When songs fail to load, the player now stops politely after a few tries instead of skipping forever — and a corrupted saved queue can no longer freeze the app.' },
      { type: 'improved', text: 'AI DJ, playlists and your smart Home answer faster on bad days, and bow out gracefully instead of hanging.' },
      { type: 'improved', text: 'Sturdier everywhere: safer saved data, a lighter AI chat page, and cleaner top-search chips.' },
    ],
  },
  '2.1.1': {
    title: 'Quality sweep',
    changes: [
      { type: 'fixed', text: 'The full-screen player now fills the whole window, closes with the Escape key, and its progress bar starts clean at zero.' },
      { type: 'improved', text: 'Search shows friendly letter placeholders for artists without photos, top searches skip junk fragments, and lyrics read clearly in light mode.' },
      { type: 'fixed', text: 'Cleaner links for sharing and discovery, hover-to-favorite on Discover, and matching focus outlines everywhere.' },
    ],
  },
  '2.1.0': {
    title: 'A cleaner, faster look',
    changes: [
      { type: 'new', text: 'The whole app went flat and artwork-first \u2014 no more boxes around every song. Covers lead, titles follow, and a quiet surface appears only when you hover.' },
      { type: 'improved', text: 'Light mode now works everywhere \u2014 including VinaX AI \u2014 and every page shares one heading style.' },
      { type: 'improved', text: 'The six AI engines got friendly names: Muse, Flash, Atlas, Swift, Sage and Scholar.' },
      { type: 'fixed', text: 'Theme picker showed \u201cSystem\u201d twice \u2014 the black theme now has its own name. Plus dozens of small copy and polish fixes.' },
    ],
  },
  '1.9.1': {
    title: 'White liquid',
    changes: [
      { type: 'improved', text: 'Light mode joined the liquid era \u2014 coral, powder-blue and lilac light now drifts across a clean white canvas and glows softly through every frosted card.' },
    ],
  },
  '1.9.0': {
    title: 'The voice returns',
    changes: [
      { type: 'new', text: 'Live voice chat is back in VinaX AI (browsers only) \u2014 powered by a new 550B-parameter engine. Tap the mic: it listens, thinks and talks back, with the waveform orb, tap-to-interrupt and live captions.' },
      { type: 'new', text: 'A sixth engine joins the picker \u2014 an experimental text-diffusion engine that drafts answers almost instantly.' },
      { type: 'improved', text: 'Image creation stays off for now \u2014 the new key turned out to be a text model, and we don\u2019t fake features.' },
    ],
  },
  '1.8.1': {
    title: 'Liquid glass',
    changes: [
      { type: 'new', text: 'The backdrop comes alive \u2014 coral, powder-blue and lilac light drifts behind everything, and every card became a true liquid-glass widget: frosted gradient, luminous edges, a slow cinematic zoom on the artwork.' },
      { type: 'improved', text: 'Shelf titles grew to editorial size with a friendly \u203a cue \u2014 the home page reads like a magazine now.' },
    ],
  },
  '1.8.0': {
    title: 'The details you feel',
    changes: [
      { type: 'improved', text: 'Shelves became gallery-grade \u2014 perfectly even card rows, a \u2665 on hover to favorite instantly, and no song can fill a shelf with its reissues anymore.' },
      { type: 'improved', text: 'Light mode gained real depth \u2014 soft cool outlines and shadows now define every card and panel instead of white melting into white.' },
    ],
  },
  '1.7.8': {
    title: 'Honest signals',
    changes: [
      { type: 'improved', text: 'Image creation now tells you clearly when the engine isn\u2019t enabled yet, instead of failing silently.' },
    ],
  },
  '1.7.7': {
    title: 'Alive and varied',
    changes: [
      { type: 'new', text: 'Create images in VinaX AI \u2014 tap the \ud83c\udfa8 palette, describe anything, and the picture appears right in the chat.' },
      { type: 'fixed', text: 'Dead \u201cvideo\u201d catalog entries no longer enter your queues, and the player stops gracefully instead of skip-looping when sources are down.' },
      { type: 'improved', text: 'Fresher every visit \u2014 home shelves rotate deeper into the catalog and the curator deliberately features different artists, films and eras day to day.' },
    ],
  },
  '1.7.6': {
    title: 'Room to breathe',
    changes: [
      { type: 'improved', text: 'Song and album cards grew up \u2014 bigger tiles, full two-line titles (no more cut-off names), and a shelf can never show a wall of identical covers again.' },
      { type: 'improved', text: 'The welcome tour, Terms, Privacy, Copyright and Contact pages were rewritten in plain honest language \u2014 what VinaX is, what stays on your device, and how takedowns reach every client in minutes.' },
    ],
  },
  '1.7.5': {
    title: 'Sharper ears, cleaner cards',
    changes: [
      { type: 'fixed', text: 'Movie dialogues, BGM cuts and jukebox strips no longer sneak into your mixes, home shelves or the AI queue \u2014 music surfaces now carry music only.' },
      { type: 'improved', text: 'Song cards got a clean new layout (title and artist neatly under the artwork), the home builder designs ~10 smarter shelves (artist deep-dives, era throwbacks, film soundtracks), and Tune This Queue gained More melody, More beats, Devotional and Heartbreak.' },
    ],
  },
  '1.7.4': {
    title: 'The manual, rewritten',
    changes: [
      { type: 'improved', text: 'Every tutorial rewritten for today\u2019s VinaX \u2014 18 straight answers in the FAQ, 8 step-by-step guides (AI DJ, chat mini-player, stats, moving devices), a full gesture & shortcut reference, and a truthful onboarding tour.' },
    ],
  },
  '1.7.3': {
    title: 'Quiet fixes',
    changes: [
      { type: 'fixed', text: 'Search no longer snaps your typing back to the previous query, and recent searches only remember what you actually searched \u2014 not every keystroke.' },
      { type: 'fixed', text: 'The notification bell now shows your latest announcements instantly, and the Queue, Charts and Your VinaX pages adapt properly to light mode.' },
    ],
  },
  '1.7.2': {
    title: 'Mission control',
    changes: [
      { type: 'new', text: 'The console levels up: a Content Control tab for takedowns (block/unblock any song, reaches every client in minutes), a new-listeners growth chart, activity-feed filters, one-click quick actions, and a \u2318K command palette that jumps anywhere.' },
    ],
  },
  '1.7.1': {
    title: 'On the record',
    changes: [
      { type: 'new', text: 'The console now keeps receipts \u2014 a sent log for every notification (with a Retract button for announcements) and a full admin audit trail: mode flips, sends, daily picks and deletions, all timestamped.' },
      { type: 'improved', text: 'The design system now guards itself \u2014 automated tests lock the brand colors, glass recipe, theme switching and text contrast into every release.' },
    ],
  },
  '1.7.0': {
    title: 'Faster under the hood',
    changes: [
      { type: 'improved', text: 'The build engine moved to the newest generation (5\u00d7 faster builds, zero known vulnerabilities anywhere in the stack). Nothing changes in your hands \u2014 everything changes in ours.' },
    ],
  },
  '1.6.1': {
    title: 'The canvas, completed',
    changes: [
      { type: 'new', text: 'A notification bell on Home \u2014 today\u2019s pick and recent release notes in one glass sheet. Onboarding opens with \u201cMusic tuned to you\u201d and closes with the promise: no account, no tracking, no ads.' },
      { type: 'improved', text: 'Listen Together shows a live pulse (\u201cLive session \u00b7 You\u2019re hosting\u201d, \u201cEnd for all\u201d), the 404 page got personality (\u201cThis track skipped itself\u201d), and the offline banner tells you exactly what still works.' },
    ],
  },
  '1.6.0': {
    title: 'Straight from the canvas',
    changes: [
      { type: 'new', text: 'Four screens rebuilt to the new design: Queue is now the AI DJ\u2019s home (tune chips, and every upcoming song explains WHY it\u2019s next), Your VinaX stats got the streak card, artist bars and language mix, Charts became a real discovery hub, and Karaoke gained on-screen controls with a Meaning button.' },
    ],
  },
  '1.5.1': {
    title: 'Cyan, everywhere',
    changes: [
      { type: 'improved', text: 'The new identity reached every last corner \u2014 a refreshed app icon, every deep gradient, and all the badges. One color story, no stragglers.' },
    ],
  },
  '1.5.0': {
    title: 'The cyan era',
    changes: [
      { type: 'new', text: 'VinaX wears a new identity \u2014 electric cyan flowing into ocean blue and soft violet, with brighter white-frost glass floating over the glow. Same app, new light.' },
      { type: 'new', text: 'Little equalizer bars now dance beside whatever\u2019s playing in the chat mini-player. The owner console wears the same colors.' },
    ],
  },
  '1.4.0': {
    title: 'A typeface of our own',
    changes: [
      { type: 'new', text: 'VinaX now speaks in Manrope \u2014 a warm, modern typeface served from our own servers (nothing loads from third parties). Buttons bloom softly when pressed, loading screens shimmer, and every control now has proper disabled, loading, success and error states.' },
      { type: 'improved', text: 'The design system is now written down \u2014 tokens, spacing, motion and accessibility rules \u2014 so every future screen stays consistent.' },
    ],
  },
  '1.3.3': {
    title: 'Glass, down to the details',
    changes: [
      { type: 'improved', text: 'Menus joined the glass \u2014 the sidebar\u2019s active page sits in a frosted pill, the mobile dock\u2019s tab pops with a spring, and the theme button\u2019s sun and moon now rotate past each other.' },
      { type: 'improved', text: 'A hundred small touches: home sections rise in one after another, search fields glow when focused, buttons lift and squash, sheets got deeper frost, slimmer scrollbars, and violet text selection \u2014 in both dark and light glass.' },
    ],
  },
  '1.3.2': {
    title: 'Through the glass',
    changes: [
      { type: 'new', text: 'A living glass redesign \u2014 four slow-drifting color blobs breathe behind everything (one tinted by whatever\u2019s playing), panels became deeper frosted glass with luminous edges, cards glow violet in the corner and lift when you hover.' },
      { type: 'improved', text: 'Light mode is now first-class glass \u2014 pastel blobs under white-frost panels \u2014 and switching themes cross-fades smoothly. VinaX AI shares the same living backdrop.' },
    ],
  },
  '1.3.1': {
    title: 'Bring your profile with you',
    changes: [
      { type: 'new', text: 'Already using VinaX on another device? The welcome screen can now import your exported profile (name, languages, favorites, history and taste) — export it from Settings → Your Data on the old device and import the file here.' },
    ],
  },
  '1.3.0': {
    title: 'New engine, same soul',
    changes: [
      { type: 'improved', text: 'VinaX now runs on React 19 \u2014 the newest core \u2014 with the whole quality gate green: faster internals, identical experience. Tooling moved to ESLint 10 alongside.' },
    ],
  },
  '1.2.2': {
    title: 'Tidy corners',
    changes: [
      { type: 'improved', text: 'The admin Activity Feed shows only real listener activity \u2014 system markers stay out of the way. Community top-searches never surface numbers, emails or links.' },
    ],
  },
  '1.2.1': {
    title: 'The big switch',
    changes: [
      { type: 'new', text: 'The console gets a Live / Maintenance switch \u2014 flip the whole site into a friendly \u201cbe right back\u201d screen (with your own message) and back, from the Technical tab. Takes effect within a minute, everywhere.' },
      { type: 'new', text: 'Every Monday the Overview greets you with a This-Week digest \u2014 listeners, new devices, plays, searches, errors, top song and top search.' },
    ],
  },
  '1.2.0': {
    title: 'Production ready',
    changes: [
      { type: 'improved', text: 'A full production audit passed end to end: security sweep (no exposed secrets, every admin endpoint authenticated, zero vulnerable dependencies), safer admin audit logging, and new release self-checks that keep the app, changelog and docs in lock-step.' },
    ],
  },
  '1.1.28': {
    title: 'Snappier, better tested',
    changes: [
      { type: 'improved', text: 'VinaX AI only auto-searches the web for genuinely current questions now, so everyday chats answer faster; the answer formatter also gained a test suite.' },
    ],
  },
  '1.1.27': {
    title: 'Kept promises',
    changes: [
      { type: 'improved', text: 'The daily song suggestion is now truly daily \u2014 one per evening at most, never every few hours. The app shows the same pick when it opens.' },
      { type: 'fixed', text: 'Push notifications now show the proper app icon on Android and Windows.' },
      { type: 'fixed', text: 'Help caught up with the app \u2014 the live mini-player in chat replaced voice chat everywhere in the docs.' },
    ],
  },
  '1.1.26': {
    title: 'Play it right in the chat',
    changes: [
      { type: 'new', text: 'Ask VinaX AI to play a song and the reply IS a player \u2014 artwork, play/pause and skip controls, a seekable progress bar, and the lyrics singing along line by line, live in the chat.' },
      { type: 'improved', text: 'Voice chat has been retired \u2014 the dictation mic in the message bar stays.' },
    ],
  },
  '1.1.25': {
    title: 'Steady voice, steady app',
    changes: [
      { type: 'fixed', text: 'The Android app no longer force-closes \u2014 its browser shell only pretends to support speech recognition, so voice chat now appears only in real browsers where it actually works. The fix reaches installed apps instantly.' },
      { type: 'fixed', text: 'Voice mode on Android phones \u2014 the level meter was holding the microphone and starving the recognizer. Listening is reliable now, and the wave bars dance with your speech activity.' },
    ],
  },
  '1.1.24': {
    title: 'Voice mode, production-grade',
    changes: [
      { type: 'new', text: 'Live sound waves \u2014 real microphone waveform bars dance while you talk, and pulse along while the assistant speaks.' },
      { type: 'fixed', text: 'Voice replies going silent \u2014 speech is now unlocked the moment you tap, stuck speech recovers itself, and one bad sentence can never freeze the conversation.' },
      { type: 'improved', text: 'Interrupting is airtight \u2014 a cancelled reply can\u2019t sneak back in, and the thinking state can never hang.' },
    ],
  },
  '1.1.23': {
    title: 'Voice chat goes live',
    changes: [
      { type: 'new', text: 'Voice chat in VinaX AI is now a real conversation \u2014 a full-screen orb that listens, thinks and speaks, starts talking while the reply is still being written, and reopens the mic by itself.' },
      { type: 'new', text: 'Tap the orb to interrupt mid-sentence, mute the mic anytime, and follow live captions of what you said and what it\u2019s saying.' },
      { type: 'improved', text: 'Speech no longer cuts off on long replies, and the listening loop recovers itself instead of silently dying.' },
    ],
  },
  '1.1.22': {
    title: 'Notifications that actually ask',
    changes: [
      { type: 'new', text: 'Home now asks once whether you want a ping when new music lands \u2014 one tap turns it on. Change your mind anytime in Settings \u2192 Notifications.' },
      { type: 'new', text: 'The Android app now asks for notification permission properly and shows announcements as real notifications when it opens \u2014 tap one to jump straight to the song.' },
      { type: 'improved', text: 'Notifications can now point at a specific song or album \u2014 picked with a built-in search instead of hand-typed links.' },
    ],
  },
  '1.1.21': {
    title: 'What everyone is searching',
    changes: [
      { type: 'new', text: 'The Search page now shows the community\u2019s top searches as tappable chips — one tap and you\u2019re listening to what everyone\u2019s finding.' },
    ],
  },
  '1.1.20': {
    title: 'Numbers with depth',
    changes: [
      { type: 'improved', text: 'Anonymous, opt-in usage signals grew smarter (searches, skips, completions, favorites) so recommendations and the catalog improve where it matters. Nothing identifies you — same privacy promise.' },
    ],
  },
  '1.1.19': {
    title: 'A proper manual',
    changes: [
      { type: 'new', text: 'Help grew into a real guide — step-by-step how-tos, a 16-question FAQ, a keyboard & gesture reference, and a plain-words copyright section. The admin console also dressed up in the app\u2019s look.' },
    ],
  },
  '1.1.18': {
    title: 'Knows your language, pops your lyrics',
    changes: [
      { type: 'new', text: 'VinaX now greets new listeners in their region\u2019s language automatically, and karaoke lines pop into view with a 3D flourish while cards lift in your song\u2019s colours.' },
    ],
  },
  '1.1.17': {
    title: 'Mission control, in 3D',
    changes: [
      { type: 'new', text: 'The admin dashboard gained a dozen tricks — a Live Rooms panel, an always-on pulse strip, sortable tables, one-click day reports, JSON export, fullscreen charts, error alerts, a light theme — all wrapped in tilting, rising 3D animations.' },
    ],
  },
  '1.1.16': {
    title: 'Engines in their right seats',
    changes: [
      { type: 'improved', text: 'The home screen and the music agent traded engines — each now runs where it performs best.' },
    ],
  },
  '1.1.15': {
    title: 'A mighty new music agent',
    changes: [
      { type: 'improved', text: 'The music agent moved to a large new engine with fresh credentials — chat, the assistant and AI playlists all ride on it.' },
    ],
  },
  '1.1.14': {
    title: 'The agent gets its engine',
    changes: [
      { type: 'improved', text: 'The music agent now runs on its intended engine with fresh credentials, with a big open-reasoning engine as the alternative — and if any engine naps, a strong default answers instantly instead.' },
    ],
  },
  '1.1.12': {
    title: 'Every engine answers',
    changes: [
      { type: 'improved', text: 'The music agent now runs on a big, fast engine that responds instantly, and every choice in the engine menu is verified working — no more silent stalls.' },
    ],
  },
  '1.1.11': {
    title: 'New engines, properly awake',
    changes: [
      { type: 'improved', text: 'Two chat engines were replaced with newer, faster ones that actually answer — the alternative engine and the music agent both upgraded.' },
    ],
  },
  '1.1.10': {
    title: 'Real web results',
    changes: [
      { type: 'improved', text: 'VinaX AI web search now pulls real ranked results from major search engines (page titles, snippets and source links) instead of only quick facts — so answers about current events, releases and prices are richer and better sourced. Still free, no API key.' },
    ],
  },
  '1.1.9': {
    title: 'Fresh engines under the hood',
    changes: [
      { type: 'improved', text: 'The alternative chat engine moved to a newer, faster model, and the music agent got fresh credentials — every engine verified working end to end.' },
    ],
  },
  '1.1.8': {
    title: 'No more hanging replies',
    changes: [
      { type: 'fixed', text: 'VinaX AI no longer gets stuck on the typing dots — web search and the model now time out quickly and fail over, so a slow source can never freeze the whole answer.' },
    ],
  },
  '1.1.7': {
    title: 'Sharper VinaX AI',
    changes: [
      { type: 'improved', text: 'VinaX AI now answers with cleaner structure — headings, comparison tables, numbered steps, tidy code blocks and clear citations — and automatically searches the web for time-sensitive questions (latest releases, prices, scores) so the facts are current.' },
    ],
  },
  '1.1.6': {
    title: 'Say play, and it plays',
    changes: [
      { type: 'new', text: 'Tell VinaX AI "play <any song>" — by voice or text — and it finds it and starts playing, with pause, resume, next and previous commands too. Preview any assistant voice with the new ▶ button before making it yours.' },
      { type: 'fixed', text: 'Two flaky engines no longer fail silently — if an engine is unavailable the chat answers via the strong default and notes which engine replied.' },
    ],
  },
  '1.1.5': {
    title: 'VinaX AI 2.0',
    changes: [
      { type: 'new', text: 'The chat grows up: search, rename, pin and date-grouped history; export any chat as text, Markdown or PDF; Regenerate and Continue buttons; double-tap your message to edit and resend; drag files straight into the chat.' },
      { type: 'new', text: 'Chat settings — default engine, text size, export or clear everything. All stored on your device only, as always.' },
    ],
  },
  '1.1.4': {
    title: 'Covers on first load',
    changes: [
      { type: 'fixed', text: 'Album art now shows on the very first visit and on mobile — the service worker no longer intercepts image requests (which was returning errors before covers were cached, so you had to refresh on desktop and never saw them on mobile).' },
    ],
  },
  '1.1.3': {
    title: 'A voice that stays with you',
    changes: [
      { type: 'improved', text: 'VinaX AI now speaks with a female voice and the voice picker lists female voices only.' },
      { type: 'fixed', text: 'Hands-free Voice chat keeps listening between turns instead of dropping out after a silent moment, and waits a beat after speaking so it does not hear itself.' },
    ],
  },
  '1.1.2': {
    title: 'Covers are back',
    changes: [
      { type: 'fixed', text: 'Album and song artwork shows again everywhere. A recent over-eager "degraded provider" filter was discarding valid covers and whole result pages — reverted to the trusted artwork logic.' },
    ],
  },
  '1.1.1': {
    title: 'A face for VinaX',
    changes: [
      { type: 'fixed', text: 'VinaX now ships real PNG app icons and a favicon — the logo shows in browser tabs, search results and when you install the app, instead of a blank globe.' },
    ],
  },
  '1.1.0': {
    title: 'VinaX 1.1',
    changes: [
      { type: 'new', text: 'VinaX AI — a full-screen AI assistant: Fast / Medium / Deep thinking, free keyless web search, photo & file understanding, voice input and hands-free voice chat, with rich answers (runnable code with copy + download, live HTML/SVG previews, Mermaid diagrams, LaTeX math, tables and CSV).' },
      { type: 'fixed', text: 'AI features now work inside the Android app — API calls stay same-origin instead of failing a cross-origin check.' },
      { type: 'improved', text: 'Album art recovers automatically when a catalog mirror returns degraded images, so covers stop falling back to the placeholder.' },
    ],
  },
  '16.96': {
    title: 'Back to the music',
    changes: [
      { type: 'fixed', text: 'After a phone call interrupts your song, VinaX now resumes by itself the moment you return — no hunting for the play button.' },
      { type: 'fixed', text: 'When a music source serves broken artwork, VinaX now switches sources automatically — real covers instead of placeholder waves, on Android too.' },
    ],
  },
  '16.95': {
    title: 'Covers that always show up',
    changes: [
      { type: 'fixed', text: 'Fixed the real cause of blank covers on a first visit: a flaky catalog source was sending empty artwork addresses. VinaX now rejects those and always shows real art or its own placeholder — never a blank box.' },
    ],
  },
  '16.94': {
    title: 'First impressions, fixed',
    changes: [
      { type: 'fixed', text: 'Artwork now appears on the very first visit — no refresh needed. Covers still stay available offline.' },
      { type: 'new', text: 'Pull down at the top of any page on your phone to refresh — a little spinner rides along.' },
    ],
  },
  '16.93': {
    title: 'A voice you choose',
    changes: [
      { type: 'new', text: 'VinaX AI\u2019s spoken replies now use the Ursa voice when your device has it — and a new voice picker next to Voice chat lets you choose any voice you prefer. Your pick is remembered.' },
    ],
  },
  '16.92': {
    title: 'The wrong note fixes itself',
    changes: [
      { type: 'fixed', text: 'If a page ever fails to load its code, VinaX now repairs and reloads by itself instead of showing an error screen that couldn\u2019t recover.' },
    ],
  },
  '16.91': {
    title: 'Self-healing, deeper',
    changes: [
      { type: 'fixed', text: 'Devices that cached a bad app file during last week\u2019s delivery incident now fix themselves automatically on the next visit — no cache clearing needed.' },
    ],
  },
  '16.90': {
    title: 'Lyrics in the corner of your eye',
    changes: [
      { type: 'new', text: 'The desktop Now Playing rail sings along — the current lyric line glows under the song title with the next line ghosted, right above the queue. Tap it for the full view.' },
    ],
  },
  '16.89': {
    title: 'Lyrics, right away',
    changes: [
      { type: 'fixed', text: 'Synced lyrics now appear the moment they\u2019re found — a slow catalog server can no longer hold them hostage for half a minute.' },
    ],
  },
  '16.88': {
    title: 'Liquid glass',
    changes: [
      { type: 'improved', text: 'Light mode is now real glass — transparent panes with a refractive edge that let the page glow through cards, the dock and the mini-player.' },
    ],
  },
  '16.87': {
    title: 'Production ready',
    changes: [
      { type: 'new', text: 'Your library now browses offline with artwork — covers are kept on-device (capped, oldest out first).' },
      { type: 'improved', text: 'The Movies page can sort Fresh or A\u2013Z by film name, and some internal spring cleaning made the app a little lighter.' },
    ],
  },
  '16.86': {
    title: 'Belt, braces, and a runbook',
    changes: [
      { type: 'fixed', text: 'Two safety nets that were silently switched off are now live: the boot self-repair (retries if an update loads mid-deploy) and link prefetching for instant page hops.' },
    ],
  },
  '16.85': {
    title: 'It tells you why',
    changes: [
      { type: 'new', text: 'The player now shows why the DJ chose the song you\u2019re hearing, and the Up Next badge is honest about its source — "AI DJ" when the AI curated it, "Instant picks" when it answered from your taste in a blink.' },
    ],
  },
  '16.84': {
    title: 'It hears, it glows',
    changes: [
      { type: 'new', text: 'Voice chat in VinaX AI now has a living orb — it breathes in your song\u2019s colours, ripples while it listens, spins while it thinks and pulses as it speaks.' },
      { type: 'improved', text: 'Long titles now pause to be read before gliding, with soft edges — and the Movies page finally says the film\u2019s name, not the album mouthful.' },
    ],
  },
  '16.83': {
    title: 'Engine room, certified',
    changes: [
      { type: 'improved', text: 'Lock-screen and headset ±10s seek buttons now work, the player chip names the actual movie (not the full album mouthful), and language hub pages scroll on forever.' },
    ],
  },
  '16.82': {
    title: 'Found in more searches',
    changes: [
      { type: 'improved', text: 'VinaX now publishes a live, self-updating site index — including a fresh film-soundtrack map across 12 languages — so searching a movie or song name finds VinaX pages faster.' },
    ],
  },
  '16.81': {
    title: 'Clean slate delivery',
    changes: [
      { type: 'fixed', text: 'Every app file now ships under fresh addresses, clearing out any stale copies delivery networks were still holding. The "wrong note" screen should be gone everywhere.' },
    ],
  },
  '16.80': {
    title: 'Stronger under the hood',
    changes: [
      { type: 'fixed', text: 'Fixed a rare condition where an app update could leave a page failing to load ("Something hit a wrong note") until caches cleared — it now recovers automatically.' },
    ],
  },
  '16.79': {
    title: 'Tune it again, differently',
    changes: [
      { type: 'fixed', text: '"Tune this queue" now deals fresh songs on every press — it remembers what it already offered and rotates through the pool instead of repeating the same picks.' },
    ],
  },
  '16.78': {
    title: 'Crisper chrome',
    changes: [
      { type: 'fixed', text: 'The home logo bar now stays pinned under a soft glass blur while you scroll, gradient buttons switched to clean white icons and text, and pill buttons no longer wrap onto two lines.' },
    ],
  },
  '16.77': {
    title: 'One assistant, one home',
    changes: [
      { type: 'improved', text: 'Settings is leaner — the assistant card moved out now that VinaX AI lives in the dock.' },
    ],
  },
  '16.76': {
    title: 'A whole new skin',
    changes: [
      { type: 'new', text: 'VinaX reborn: a deeper night canvas, bold editorial headlines, and living color — the app tints itself from the artwork of whatever you play. New floating dock with Home, Discover, Search, Library and VinaX AI, a haloed mini-player, and springy touches everywhere.' },
    ],
  },
  '16.75': {
    title: 'Fits your device, not just your window',
    changes: [
      { type: 'improved', text: 'VinaX now senses what it runs on — touch, mouse or TV — and adapts by capability: play buttons stay visible on any touch screen (tablets too), sliders get bigger touch targets, huge monitors get comfortably larger type, and TVs get big text with a bold focus ring.' },
    ],
  },
  '16.74': {
    title: 'A queue you build together',
    changes: [
      { type: 'new', text: 'Listen Together is now a real group session — everyone sees the live queue and everyone can add songs. Guest picks slide into the host\u2019s queue with "Added by" credit, and the session screen shows what\u2019s playing with artwork.' },
    ],
  },
  '16.73': {
    title: 'Together, actually together',
    changes: [
      { type: 'fixed', text: 'Listen Together now keeps everyone within about a second — sync no longer depends on device clocks, host seeks reach guests instantly, and joining starts playback reliably on phones.' },
      { type: 'fixed', text: 'Ending a session now ends it for everyone — guests are told instead of following a ghost room.' },
    ],
  },
  '16.72': {
    title: 'VinaX AI in your pocket',
    changes: [
      { type: 'new', text: 'VinaX AI now has its own tab in the bottom bar on phones and in the app — and the Search shortcut opens the full chat with web search, images and voice.' },
    ],
  },
  '16.71': {
    title: 'Never a frozen splash',
    changes: [
      { type: 'fixed', text: 'If an update rolls out while the app is loading, VinaX now retries and recovers by itself instead of sitting on the splash screen.' },
    ],
  },
  '16.70': {
    title: 'A tab that knows the topic',
    changes: [
      { type: 'improved', text: 'Open a VinaX AI chat and the browser tab takes its name. The welcome screen now deals four fresh starter ideas every visit — tuned to your pinned language.' },
    ],
  },
  '16.69': {
    title: 'VinaX AI, properly titled',
    changes: [
      { type: 'improved', text: 'The VinaX AI page now has its own browser-tab title and share preview — "VinaX AI — ask anything" instead of the generic site tagline.' },
    ],
  },
  '16.68': {
    title: 'Listen Together, now in your pocket',
    changes: [
      { type: 'new', text: 'Listen Together is now on mobile — open it from the player (the people icon) or the banner at the top of your Library. Invite links join the session automatically with one tap.' },
    ],
  },
  '16.67': {
    title: 'Every AI knows your taste',
    changes: [
      { type: 'improved', text: 'The chat assistant and AI Playlist now read the room like the DJ does — your languages, favourite artists, most-played songs and the time of day shape every recommendation, with the same no-repeat, mood-matching, era-blending rules everywhere.' },
    ],
  },
  '16.66': {
    title: 'Alive while it thinks',
    changes: [
      { type: 'improved', text: 'VinaX AI feels alive — a breathing avatar and typing caret while it answers, bouncing dots while it thinks, and messages that glide in. Answers render flawlessly from first token to last.' },
      { type: 'improved', text: 'Every AI feature moved onto the engine best suited to its job.' },
    ],
  },
  '16.65': {
    title: 'A proper engine menu',
    changes: [
      { type: 'improved', text: 'VinaX AI engines now live in a clean dropdown menu — pick by name, see what each is best at. Answers start cleanly and end tidily, too.' },
    ],
  },
  '16.64': {
    title: 'Pick your engine',
    changes: [
      { type: 'new', text: 'VinaX AI now lets you choose the engine per chat — five engines, from fastest to deepest — right above the composer.' },
      { type: 'improved', text: 'AI Monitoring now shows exactly which engine lane served every request, so routing is provable at a glance.' },
    ],
  },
  '16.63': {
    title: 'Lose yourself in the lyrics',
    changes: [
      { type: 'new', text: 'Tap the lyric line in the player and the whole screen becomes the song — big synced lyrics over the artwork, karaoke fill, and just the controls you need. Tap down to return.' },
    ],
  },
  '16.62': {
    title: 'Black is beautiful',
    changes: [
      { type: 'new', text: 'AMOLED theme — pure black for OLED screens, easy on the eyes and the battery. Settings → Theme.' },
      { type: 'improved', text: 'VinaX AI chats like a true general assistant now — it only talks about the app when you ask. The welcome tour was rewritten around everything new.' },
    ],
  },
  '16.61': {
    title: 'New brains at the decks',
    changes: [
      { type: 'improved', text: 'The AI DJ, playlists, home feed and VinaX AI each run on their own dedicated engine now — faster, and none of them can slow down another.' },
    ],
  },
  '16.60': {
    title: 'Four engines, one machine',
    changes: [
      { type: 'improved', text: 'Each AI now runs on its own dedicated key — VinaX AI, the DJ, the home builder and the tools can never starve each other, and all four back each other up automatically.' },
    ],
  },
  '16.59': {
    title: 'Answers that come alive',
    changes: [
      { type: 'new', text: 'VinaX AI now renders like the best assistants: copy-and-download code blocks, live HTML/SVG previews, Mermaid diagrams (flowcharts, timelines, mind maps), LaTeX math, tables, checklists and downloadable CSV — all detected automatically. Copy any reply with one tap.' },
    ],
  },
  '16.58': {
    title: 'Web search, no setup',
    changes: [
      { type: 'improved', text: 'VinaX AI web search needs no setup — it pulls live context from the open web, so the globe toggle just works with no API key to configure.' },
    ],
  },
  '16.57': {
    title: 'VinaX AI, full screen',
    changes: [
      { type: 'new', text: 'A dedicated VinaX AI page (open it from the sidebar) — a full-screen AI chat with Fast / Medium / Deep thinking, live web search, photo & file attachments, voice input and hands-free voice chat. Answers stream as they are written and chats stay on your device.' },
    ],
  },
  '16.56': {
    title: 'Assistant, full screen',
    changes: [
      { type: 'improved', text: 'The VinaX Assistant chat now opens full-screen — more room to read, a centered conversation and the composer pinned to the bottom.' },
    ],
  },
  '16.55': {
    title: 'A proper welcome',
    changes: [
      { type: 'improved', text: 'The first-launch tour now teaches everything — player gestures, karaoke lyrics, the AI DJ, chat assistant, downloads and privacy. Replay it any time from Help.' },
    ],
  },
  '16.54': {
    title: 'An assistant with range',
    changes: [
      { type: 'improved', text: 'The AI chat now answers anything — general questions, writing, translations — while staying the resident VinaX and music expert.' },
      { type: 'improved', text: 'Recommendations blend deliberately across new releases, trending hits and timeless classics, tuned to your history. Light mode surfaces gained crisper definition.' },
    ],
  },
  '16.53': {
    title: 'Stay on your speaker',
    changes: [
      { type: 'fixed', text: 'Switching output devices now sticks — the next song no longer jumps back to the default speaker, and Chrome permission hiccups are handled with a single retry.' },
    ],
  },
  '16.52': {
    title: 'Seven wishes',
    changes: [
      { type: 'fixed', text: 'Android downloads now stream straight to disk (big files no longer fail), and shared links always use the VinaX website address — never localhost.' },
      { type: 'new', text: 'Chat with AI from Search — find songs and talk music in a conversation. AI Playlist now thinks much deeper before answering.' },
      { type: 'improved', text: 'The song menu opens over a blurred, dimmed backdrop with a properly readable panel.' },
    ],
  },
  '16.51': {
    title: 'Never kept waiting',
    changes: [
      { type: 'fixed', text: 'The queue never waits on a slow AI — twelve seconds max, then instant local picks take this round while the DJ catches up next time.' },
      { type: 'improved', text: 'The full-screen player now opens straight to Lyrics when a song has them, and the browser bar finally matches light mode.' },
    ],
  },
  '16.50': {
    title: 'Faster DJ, fresher picks',
    changes: [
      { type: 'fixed', text: 'The AI DJ answers much faster (skips the warm-up round when your catalog pool is rich) and repeats are now blocked outright — not just discouraged.' },
      { type: 'fixed', text: 'Karaoke fill now paces itself to the singing, not the silence between lines.' },
      { type: 'new', text: 'Jump back in — a compact grid of your recent listens at the top of Home, and the player backdrop now glows with the album\'s own color.' },
    ],
  },
  '16.49': {
    title: 'Sing along, literally',
    changes: [
      { type: 'new', text: 'Karaoke and synced lyrics now fill the current line with color as the song moves through it — bold, smooth, and everywhere lyrics live: Karaoke, the Lyrics page and the player panel.' },
    ],
  },
  '16.48': {
    title: 'Ten small perfections',
    changes: [
      { type: 'improved', text: 'Player header no longer collides with the right panel on wide screens; the Up Next tab shows its count; the lyric strip steps aside when the Lyrics panel is open.' },
      { type: 'improved', text: 'Toasts and sheets joined the glass system (with a proper drag handle), the active nav tab glows in the accent, and even text selection wears the brand.' },
    ],
  },
  '16.47': {
    title: 'The full-screen stage, act two',
    changes: [
      { type: 'new', text: 'Lyrics now live beside the player on big screens — switch between Up Next and Lyrics right in the full-screen view.' },
      { type: 'new', text: 'Playing a film song? The movie name is now a chip under the title — one tap opens the full soundtrack.' },
      { type: 'improved', text: 'Titles only scroll when they actually overflow (no more doubled text), and the player action row got clean, premium pills.' },
    ],
  },
  '16.46': {
    title: 'Routing around the pothole',
    changes: [
      { type: 'fixed', text: 'One of the AI engines went down upstream — its jobs moved to healthy ones automatically, so nothing waits on a dead endpoint.' },
    ],
  },
  '16.45': {
    title: 'Seen and polished',
    changes: [
      { type: 'fixed', text: 'Home greeted you twice on desktop; the mini-player and AI DJ badge were hard to read in light mode; the empty queue now says what the DJ is doing.' },
    ],
  },
  '16.44': {
    title: 'Back at full power',
    changes: [
      { type: 'fixed', text: 'Fresh AI keys and a rebuilt analytics database — the DJ, playlists, home feed, assistant and admin dashboards are back in business.' },
    ],
  },
  '16.43': {
    title: 'A sharper brain for the feed',
    changes: [
      { type: 'improved', text: 'The home feed and song-push got a major reasoning upgrade, and the AI fallback chain was refreshed for reliability.' },
    ],
  },
  '16.42': {
    title: 'X-ray vision',
    changes: [
      { type: 'new', text: 'Admin Technical Monitoring opens with a live System Health check — every AI key is pinged and the database write freshness shown, so outages display their exact cause.' },
    ],
  },
  '16.41': {
    title: 'One button language',
    changes: [
      { type: 'improved', text: 'Every call-to-action across the app now speaks one premium language — accent pills that glow on hover, press with real depth, and focus visibly, in both themes.' },
    ],
  },
  '16.40': {
    title: 'AI reliability',
    changes: [
      { type: 'fixed', text: 'Reduced how many AI requests each feature makes so the AI DJ, playlists and home stay within the model rate limits and keep working.' },
    ],
  },
  '16.39': {
    title: 'AI that refuses to die',
    changes: [
      { type: 'fixed', text: 'If one AI key runs out of quota, every AI feature now fails over to the backup key automatically — the DJ, playlists, home feed and assistant keep working.' },
    ],
  },
  '16.38': {
    title: 'Mission control',
    changes: [
      { type: 'new', text: 'Admin Technical Monitoring grows up — real-world speed scores (Web Vitals p75 with good/poor split) and a "lyrics not found" leaderboard, powered by the new in-app reporting.' },
      { type: 'improved', text: 'AI Monitoring now tracks the in-app Assistant alongside the DJ, playlists and home feed.' },
    ],
  },
  '16.37': {
    title: 'Ask the app itself',
    changes: [
      { type: 'new', text: 'Meet VinaX Assistant — chat about features, gestures and privacy right from Settings. Answered by AI, nothing you type is stored.' },
      { type: 'fixed', text: 'Light mode gets its glass back — properly frosted, translucent surfaces instead of flat white.' },
    ],
  },
  '16.36': {
    title: 'Lyrics found, search obeys',
    changes: [
      { type: 'fixed', text: 'Lyrics find their way home more often — smarter matching by song length, and film songs now check the catalog copy first.' },
      { type: 'fixed', text: 'Scrolling past search suggestions no longer hijacks what you typed, and fast typing is never overwritten mid-search.' },
      { type: 'new', text: 'Ask AI for songs — right from Search: describe a mood, an era or a memory and get a playlist.' },
      { type: 'improved', text: 'The app now reports its own crashes and unhandled errors (and lyric misses) to Technical Monitoring — anonymously, consent-gated.' },
    ],
  },
  '16.35': {
    title: 'Glass, for real',
    changes: [
      { type: 'new', text: 'The whole app moves to Glass 2.0 — deep charcoal, true frosted surfaces, floating sidebar, dock-style player and a pill nav, with one calm cyan accent.' },
      { type: 'improved', text: 'Quieter backdrop, an imperceptible film grain, larger radii and slower, more deliberate motion — luxury is restraint.' },
    ],
  },
  '16.34': {
    title: 'The wide-screen stage',
    changes: [
      { type: 'new', text: 'On big screens a Now Playing rail sits beside your browsing — artwork, queue and one tap to the full player, like the premium desktop apps.' },
      { type: 'improved', text: 'Card titles now sit on the artwork itself, and Home greets you by name with quick search on desktop.' },
    ],
  },
  '16.33': {
    title: 'Flick to flow',
    changes: [
      { type: 'new', text: 'Flick the artwork up for the next song, down for the previous — the player now flows like a feed.' },
      { type: 'improved', text: 'The AI DJ thinks like a career musician now: tempo neighborhoods, emotional key, singer rotation and a deliberate energy arc — with segue-note reasons.' },
      { type: 'fixed', text: 'The play button loading spinner was nearly invisible in light mode.' },
    ],
  },
  '16.32': {
    title: 'Privacy, front and center',
    changes: [
      { type: 'new', text: 'Settings now opens with what makes VinaX different — Private by design: no login, your taste stays on your device, export or erase it any time.' },
      { type: 'improved', text: 'Empty screens now point you somewhere useful, and TV focus gets a gentle lift as you move around.' },
    ],
  },
  '16.31': {
    title: 'Measured in the wild',
    changes: [
      { type: 'new', text: 'VinaX now measures its real-world speed — the three industry Core Web Vitals — from consenting listeners, visible in Admin → Technical Monitoring.' },
      { type: 'improved', text: 'The Trending shelf on Home now opens the hub page for your language.' },
      { type: 'fixed', text: 'Unknown links now tell search engines not to index the 404 page.' },
    ],
  },
  '16.30': {
    title: 'Trails and guardrails',
    changes: [
      { type: 'new', text: 'Every song, album and artist page now shows search engines its full trail — Home › Telugu Songs › album › song.' },
      { type: 'improved', text: 'Every release is now guarded by the full test suite and a JavaScript size budget in CI, keeping VinaX fast on budget phones.' },
      { type: 'fixed', text: 'The AI-crawler guide (llms.txt) pointed at old www addresses and was missing the new language hubs.' },
    ],
  },
  '16.29': {
    title: 'Lighter, faster',
    changes: [
      { type: 'improved', text: 'Artwork now downloads at the right size for its spot on your screen — faster pages and kinder to your data plan, especially on budget phones.' },
      { type: 'improved', text: 'Likely next pages are quietly prefetched, so moving around VinaX feels instant.' },
    ],
  },
  '16.28': {
    title: 'Language hubs',
    changes: [
      { type: 'new', text: 'Every major language now has its own home — Telugu Songs, Hindi Songs, Tamil Songs and nine more — with trending hits and fresh releases, updated daily.' },
      { type: 'improved', text: 'Hubs cross-link languages, moods, movies and charts, and every song page points back to them — a proper map for you and for search engines.' },
    ],
  },
  '16.27': {
    title: 'Found by search, part 2',
    changes: [
      { type: 'improved', text: 'Artist links shared anywhere now unfurl with art and info, and artist pages render real content for search engines at the edge.' },
      { type: 'improved', text: 'Songs, albums, artists and playlists all agree on one clean link form — and tell search engines exactly how they connect to each other.' },
      { type: 'new', text: 'Charts, Moods, Movies, Languages and About carry structured data, and all schema output is now covered by automated tests.' },
    ],
  },
  '16.26': {
    title: 'Links that speak',
    changes: [
      { type: 'new', text: 'Song, album, artist and playlist links now carry readable names in the URL — friendlier to share, and search engines finally understand them.' },
      { type: 'improved', text: 'Old links keep working and quietly upgrade to the new form when opened.' },
      { type: 'improved', text: 'Every song, album and artist page now describes itself to search engines with rich structured data — groundwork for rich results.' },
    ],
  },
  '16.25': {
    title: 'The Aura mark',
    changes: [
      { type: 'improved', text: 'The VinaX logo now wears Aura — an electric-lime V with an aurora violet-to-cyan soundwave, on the app icon, boot screen, placeholders and avatars.' },
      { type: 'fixed', text: 'Install splash screen now matches the midnight theme instead of flashing gray.' },
    ],
  },
  '16.24': {
    title: 'Search that meets you halfway',
    changes: [
      { type: 'new', text: 'Open Search and the good stuff is already there — mood chips (Romance, Party, Chill…) and a Trending Now list in your languages, before you type a letter.' },
      { type: 'improved', text: 'The search field now glows softly with the Aura accent while you type.' },
    ],
  },
  '16.23': {
    title: 'Now Playing, Aura edition',
    changes: [
      { type: 'improved', text: 'Now Playing glows with your music — a living aura halo, tinted by the album art, breathes behind the artwork while a song plays.' },
      { type: 'improved', text: 'The live lyric line now glows softly, and Up Next shows an AI DJ badge when the queue is being steered for you.' },
      { type: 'new', text: 'On desktop, Now Playing becomes a two-column stage — artwork and controls on the left, queue tuning and Up Next on the right.' },
    ],
  },
  '16.22': {
    title: 'Your Aura Mix',
    changes: [
      { type: 'new', text: 'Home now opens with an Aura Mix hero — one tap and the AI DJ builds a fresh mix from your taste, mood and languages.' },
    ],
  },
  '16.21': {
    title: 'VinaX Aura',
    changes: [
      { type: 'new', text: 'A fresh look: a deep-midnight theme with an electric-lime accent and a subtle aurora glow across the app.' },
    ],
  },
  '16.20': {
    title: 'Cleaner Now Playing',
    changes: [
      { type: 'improved', text: 'The lyric strip on Now Playing now opens the full lyrics page in one tap, and the long inline lyrics panel was removed for a cleaner screen.' },
    ],
  },
  '16.19': {
    title: 'Mood-aware queue',
    changes: [
      { type: 'improved', text: 'The auto-queue now keeps the mood flowing — romantic, energetic, chill, melancholy or devotional — so the vibe stays consistent as it builds.' },
    ],
  },
  '16.18': {
    title: 'What the song means',
    changes: [
      { type: 'new', text: 'Tap ✨ Meaning on the lyrics page for a short AI explanation of what a song is about, its mood and themes.' },
    ],
  },
  '16.17': {
    title: 'Offline awareness',
    changes: [
      { type: 'new', text: 'A subtle banner now lets you know when you go offline, with a quick link to your downloads.' },
    ],
  },
  '16.16': {
    title: 'Tidier home',
    changes: [
      { type: 'improved', text: 'The home screen no longer repeats the same song across different shelves — each pick shows once, in the most relevant shelf.' },
    ],
  },
  '16.15': {
    title: 'Tune this queue',
    changes: [
      { type: 'new', text: 'From Now Playing you can reshape the queue on the fly — more energetic, chill, romantic, classics, new, same/different language, or surprise me — and see why each upcoming song was picked.' },
    ],
  },
  '16.14': {
    title: 'Queue never runs dry',
    changes: [
      { type: 'fixed', text: 'The Up Next queue now always fills with fresh on-language picks, even for brand-new songs the catalog has no related tracks for.' },
    ],
  },
  '16.13': {
    title: 'AI queue + endless home',
    changes: [
      { type: 'improved', text: 'Playing any song now builds a fresh AI queue instead of following a fixed list, the home feed scrolls endlessly with new picks, refreshes for a new home each visit, and never repeats songs.' },
    ],
  },
  '16.12': {
    title: 'Three-model AI engine',
    changes: [
      { type: 'improved', text: 'AI DJ, playlists and home now combine three AI models — two gather a wide pool of ideas and a stronger one curates the best, more personal picks by language, mood and vibe.' },
    ],
  },
  '16.11': {
    title: 'AI DJ grounded in real songs',
    changes: [
      { type: 'fixed', text: 'The AI DJ now builds the queue from real catalog tracks it can actually play, so Up Next fills reliably — especially for regional music.' },
    ],
  },
  '16.10': {
    title: 'AI DJ reliability',
    changes: [
      { type: 'fixed', text: 'The AI DJ now sticks to real, well-known songs so the Up Next queue reliably fills instead of coming up empty.' },
    ],
  },
  '16.9': {
    title: 'Smarter AI DJ',
    changes: [
      { type: 'improved', text: 'The AI DJ now uses a two-stage engine — a fast model gathers a wide pool of candidates and a deeper model curates a smoothly flowing, varied queue that blends new and classic and avoids repeating artists.' },
    ],
  },
  '16.8': {
    title: 'Cleaner app',
    changes: [
      { type: 'improved', text: 'Removed the in-app announcements banner for a tidier experience.' },
    ],
  },
  '16.7': {
    title: 'DJ & broadcast fixes',
    changes: [
      { type: 'fixed', text: 'The AI DJ now reaches its engine reliably on the app and thinks harder about language, mood and a blend of new and classic picks.' },
      { type: 'fixed', text: 'Admin: composing a broadcast no longer gets wiped by the live auto-refresh, and sending a push now reports how many devices received it.' },
    ],
  },
  '16.6': {
    title: 'Faster, steadier AI',
    changes: [
      { type: 'improved', text: 'AI DJ, playlists, lyrics and home now use guided JSON and tighter limits — fewer empty results and quicker replies.' },
    ],
  },
  '16.5': {
    title: 'Language & AI tuning',
    changes: [
      { type: 'fixed', text: 'Your selected languages now properly fill Home, and muted languages are hidden across Home and Search.' },
      { type: 'improved', text: 'The AI DJ runs on the previous engine again, and all AI features fail over faster so you wait less.' },
    ],
  },
  '16.4': {
    title: 'Smoother lyrics',
    changes: [
      { type: 'fixed', text: 'Fixed a rare case where lyrics could keep retrying in the background; lyrics lookups are now cached and rate-limited.' },
    ],
  },
  '16.3': {
    title: 'Push notifications',
    changes: [
      { type: 'new', text: 'Turn on notifications in Settings to get a fresh song pick and announcements delivered to your device.' },
    ],
  },
  '16.2': {
    title: 'Logo on startup',
    changes: [
      { type: 'improved', text: 'The launch screen now shows the official VinaX logo.' },
    ],
  },
  '16.1': {
    title: 'TV remote navigation',
    changes: [
      { type: 'new', text: 'On smart TVs and set-top boxes, you can now navigate the whole app with your remote\u2019s arrow keys, with clear focus highlights.' },
    ],
  },
  '16.0': {
    title: 'A whole new look',
    changes: [
      { type: 'new', text: 'A fresh flat dark theme with a vivid green accent and black navigation. Light mode refreshed to match. Big, clear focus highlights for TV remotes and keyboards.' },
    ],
  },
  '15.4': {
    title: 'Polished link previews',
    changes: [
      { type: 'new', text: 'Shared links now show a branded preview image on social apps and chats.' },
    ],
  },
  '15.3': {
    title: 'Extra polish',
    changes: [
      { type: 'improved', text: 'Inputs respond to hover and interactive cards now have a subtle press, for a more refined, professional feel.' },
    ],
  },
  '15.2': {
    title: 'Bolder, more tactile buttons',
    changes: [
      { type: 'improved', text: 'Buttons across the app now feel stronger and more premium — subtle elevation, a glow on the main actions, hover lift and a satisfying press.' },
    ],
  },
  '15.1': {
    title: 'Casting + sync fixes',
    changes: [
      { type: 'fixed', text: 'Casting now sends the correct audio format, so more songs play on cast devices.' },
      { type: 'fixed', text: 'In Listen Together, guests stay locked to the host instead of drifting onto their own recommendations.' },
    ],
  },
  '15.0': {
    title: 'Better offline playback',
    changes: [
      { type: 'improved', text: 'Playing a download now queues all your downloads in order, so offline listening keeps going without a connection.' },
      { type: 'fixed', text: 'Downloaded songs are saved in their original audio format for more reliable offline playback.' },
    ],
  },
  '14.9': {
    title: 'Listen Together fixes',
    changes: [
      { type: 'fixed', text: 'The listener count is now accurate and leaving a session works reliably (a stable device identity is used per device).' },
    ],
  },
  '14.8': {
    title: 'Endless shuffle',
    changes: [
      { type: 'fixed', text: 'With shuffle on, the player now brings in fresh recommendations instead of looping the same songs once it has played through the queue.' },
    ],
  },
  '14.7': {
    title: 'Polish & accessibility',
    changes: [
      { type: 'improved', text: 'Friendlier in-app message for invalid imports, calmer animations when Reduce Motion is on, and tidier diagnostics.' },
    ],
  },
  '14.6': {
    title: 'No repeats + playlists play in full',
    changes: [
      { type: 'fixed', text: 'The same song no longer appears twice in Up Next.' },
      { type: 'fixed', text: 'Playing a playlist or album now plays the whole list, with the AI DJ taking over only after the last track.' },
    ],
  },
  '14.5': {
    title: 'Rich song pages & sharing',
    changes: [
      { type: 'new', text: 'Songs, artists and albums now have clean shareable links with proper titles, cover-art previews and details — better for sharing and search.' },
      { type: 'new', text: 'Added a Copyright / DMCA page.' },
    ],
  },
  '14.4': {
    title: 'Popular songs on Home',
    changes: [
      { type: 'new', text: 'Added a “Popular” shelf on Home — the most-played songs in your languages, refreshed every time you open Home.' },
    ],
  },
  '14.3': {
    title: 'Queue stays in your language',
    changes: [
      { type: 'fixed', text: 'The Up Next queue now stays strictly in the playing song\u2019s language (or your single pinned language) \u2014 no more stray songs in other languages.' },
    ],
  },
  '14.2': {
    title: 'Lyrics follow the song',
    changes: [
      { type: 'fixed', text: 'The lyrics page now switches to the next song automatically when the track changes (instead of staying on the finished song).' },
    ],
  },
  '14.1': {
    title: 'Fresh home + steadier AI',
    changes: [
      { type: 'improved', text: 'Your Home rebuilds each time you open the Home tab.' },
      { type: 'fixed', text: 'AI DJ, playlists, lyrics and recommendations now reliably produce results (with an automatic fallback) and better match language, mood and vibe.' },
    ],
  },
  '14.0': {
    title: 'AI tuning',
    changes: [
      { type: 'improved', text: 'Re-tuned which AI model powers each part of the app for better recommendations, DJ, playlists, lyrics and home.' },
    ],
  },
  '13.8': {
    title: 'Report broken tracks',
    changes: [
      { type: 'new', text: 'A song’s ⋯ menu now has “Report broken track” so you can flag songs that won’t play or are mislabelled.' },
    ],
  },
  '13.7': {
    title: 'Steadier playback',
    changes: [
      { type: 'improved', text: 'On slow or dropped connections the player now moves on instead of hanging, and tells you when the browser blocks autoplay.' },
    ],
  },
  '13.6': {
    title: 'Accessibility polish',
    changes: [
      { type: 'improved', text: 'Screen readers now announce the current song and play state as it changes.' },
    ],
  },
  '13.5': {
    title: 'Rich previews for albums & artists',
    changes: [
      { type: 'improved', text: 'Album, artist, playlist and song links now show real titles, cover art and details in search results and shared link previews.' },
    ],
  },
  '13.4': {
    title: 'Discoverability & trust',
    changes: [
      { type: 'new', text: 'Added Privacy, Terms and Contact pages.' },
      { type: 'improved', text: 'Search engines now see real page content and titles, with cleaner indexing rules.' },
      { type: 'improved', text: 'Added a keyboard skip-to-content link for accessibility.' },
    ],
  },
  '13.3': {
    title: 'Fresher auto-queue',
    changes: [
      { type: 'fixed', text: 'The auto-queue no longer repeats the same songs — it remembers what it recently suggested and keeps the lineup varied each time.' },
    ],
  },
  '13.2': {
    title: 'Polished settings',
    changes: [
      { type: 'improved', text: 'Redesigned the Settings page with clean grouped sections, section icons, and a tidier layout.' },
    ],
  },
  '13.1': {
    title: 'Tidier settings',
    changes: [
      { type: 'improved', text: 'Removed the accent colour picker — the app now uses its single signature look.' },
    ],
  },
  '13.0': {
    title: 'Refined new design',
    changes: [
      { type: 'new', text: 'A cleaner, more refined look — a vivid red accent, frosted translucent navigation and player, white text on buttons, and a crisp light & dark mode. Every feature is right where you left it.' },
    ],
  },
  '12.0': {
    title: 'A brand-new look',
    changes: [
      { type: 'new', text: 'A completely refreshed design — a warm gold accent on a deep slate canvas, with softly elevated cards and a subtle ambient glow. Light mode refreshed to match. Every feature is right where you left it.' },
    ],
  },
  '11.2': {
    title: 'Drive Mode & Karaoke fixed',
    changes: [
      { type: 'fixed', text: 'Drive Mode and Karaoke now open as true full-screen views instead of being squeezed into the page, so controls and lyrics show correctly.' },
    ],
  },
  '11.1': {
    title: 'Readable text in every mode',
    changes: [
      { type: 'fixed', text: 'Button labels and player controls now keep proper contrast when switching between light and dark modes and accent themes.' },
    ],
  },
  '11.0': {
    title: 'Consistent theme + automatic updates',
    changes: [
      { type: 'improved', text: 'The accent now stays a consistent green everywhere (artwork-based tinting is off by default — re-enable it under Settings → Dynamic theme).' },
      { type: 'new', text: 'Updates now arrive automatically — no reinstalling to get new features.' },
      { type: 'improved', text: 'Settings now only show options relevant to your platform.' },
    ],
  },
  '10.3': {
    title: 'Cleaner search',
    changes: [
      { type: 'fixed', text: 'The search box now shows a clean neutral focus border instead of a coloured glow, and the suggestions list sits on a clearer floating panel.' },
    ],
  },
  '10.2': {
    title: 'Flat backdrop & full-bleed header',
    changes: [
      { type: 'improved', text: 'A calmer flat background and a full-width colour wash behind the home greeting that fades into the page.' },
    ],
  },
  '10.1': {
    title: 'Cleaner navigation & buttons',
    changes: [
      { type: 'improved', text: 'Flatter full-width bottom navigation, and round green play buttons with a crisp black icon.' },
    ],
  },
  '10.0': {
    title: 'A whole new look',
    changes: [
      { type: 'new', text: 'A clean, flat dark theme with a fresh green accent — solid surfaces, crisp type, no frosted glass. Light mode refreshed to match.' },
    ],
  },
  '9.7': {
    title: 'Streak records on your Stats',
    changes: [
      { type: 'improved', text: 'Your listening streak now keeps a personal best, and both current and longest streak show on your Stats page.' },
    ],
  },
  '9.6': {
    title: 'Music Quiz — Guess the Song',
    changes: [
      { type: 'new', text: 'A new game: a song plays and you guess its title from four options. Build a streak; picks come from your recent plays and the charts. Find it in Explore.' },
    ],
  },
  '9.5': {
    title: 'Refined tokens & desktop app CTA',
    changes: [
      { type: 'improved', text: 'Adopted the full design-token scale (radii, shadows, transitions) for a more consistent, premium feel across every surface.' },
      { type: 'new', text: 'Desktop visitors now see a "Get the app" card on Home with a glowing button.' },
    ],
  },
  '9.4': {
    title: 'Animated splash & onboarding',
    changes: [
      { type: 'new', text: 'A music-wave animation now plays on the launch splash, and the welcome screen got a premium gradient title and glowing button.' },
    ],
  },
  '9.3': {
    title: 'Vibrant equalizer',
    changes: [
      { type: 'improved', text: 'The now-playing equalizer bars now pulse in a vibrant gradient — a livelier signal of what is playing.' },
    ],
  },
  '9.2': {
    title: 'Immersive player',
    changes: [
      { type: 'new', text: 'The full-screen player now glows with a soft, blurred version of the album art behind it — a richer, more immersive now-playing experience.' },
    ],
  },
  '9.1': {
    title: 'Glowing controls',
    changes: [
      { type: 'new', text: 'A floating glass bottom bar with a glowing gradient highlight, premium gradient play buttons, and a satisfying heart-pop when you like a song.' },
    ],
  },
  '9.0': {
    title: 'Premium redesign',
    changes: [
      { type: 'new', text: 'A bolder premium look: a deep navy canvas with vibrant red, orange, purple and blue gradient glows behind the frosted glass, and stronger glowing buttons.' },
    ],
  },
  '8.3': {
    title: 'Premium light glass',
    changes: [
      { type: 'improved', text: 'Light mode now has a soft, premium frosted-glass look — warm and cool tones glow through airy translucent panels.' },
    ],
  },
  '8.2': {
    title: 'Strict language Home',
    changes: [
      { type: 'fixed', text: 'Home no longer shows sections in languages you have not selected — every section now strictly matches your chosen languages.' },
    ],
  },
  '8.1': {
    title: 'Liquid Glass in Light mode',
    changes: [
      { type: 'improved', text: 'Light mode now has a true Liquid Glass feel — a soft colourful backdrop glows through more transparent frosted surfaces.' },
    ],
  },
  '8.0': {
    title: 'Liquid Glass redesign',
    changes: [
      { type: 'new', text: 'A brand-new Apple-style Liquid Glass look — frosted translucent panels, a vibrant gradient glowing through, softer shadows and rounder corners, across light and dark.' },
    ],
  },
  '7.1': {
    title: 'Language-locked everywhere',
    changes: [
      { type: 'fixed', text: 'Trending, New Releases, Daily Mix, AI Home and the auto-queue now strictly stay in your selected language(s) — other-language songs are filtered out across the app.' },
    ],
  },
  '7.0': {
    title: 'On-language queues',
    changes: [
      { type: 'fixed', text: 'The auto-queue now stays in the language of the song you are playing (or your selected language) — no more random other-language tracks slipping in.' },
    ],
  },
  '6.9': {
    title: 'Crisper & more polished',
    changes: [
      { type: 'fixed', text: 'Sharper, high-resolution artwork on cards (no more blur).' },
      { type: 'improved', text: 'Smoother, more premium card animations — artwork gently zooms and lifts on hover, with tactile press feedback in both light and dark themes.' },
    ],
  },
  '6.8': {
    title: 'Leaner & cleaner',
    changes: [
      { type: 'improved', text: 'Lighter pages — casting now loads only when you use it, smaller artwork on lists, and fewer background connections. Faster and tidier.' },
    ],
  },
  '6.7': {
    title: 'Sharper personalization',
    changes: [
      { type: 'improved', text: 'Recommendations and your AI Home now anchor on the specific songs you play most and steer clear of artists you keep skipping — noticeably more "you".' },
    ],
  },
  '6.6': {
    title: 'Instant first paint',
    changes: [
      { type: 'improved', text: 'A branded splash now appears instantly on launch while the app loads — faster perceived load, especially on slower mobile connections.' },
    ],
  },
  '6.5': {
    title: 'Snappier loading',
    changes: [
      { type: 'improved', text: 'Faster first load on mobile and a steadier layout while content fills in — lighter visual effects and reserved space for each section.' },
    ],
  },
  '6.4': {
    title: 'Faster & cleaner',
    changes: [
      { type: 'improved', text: 'Performance and security tuning: the app loads faster (especially on mobile), with stronger security headers and richer metadata.' },
    ],
  },
  '6.3': {
    title: 'Fresh Home every visit',
    changes: [
      { type: 'improved', text: 'Your AI-personalized Home now refreshes each time you open or reload the app (and as the day, your taste or languages change) — new sections every visit.' },
    ],
  },
  '6.2': {
    title: 'Faster AI',
    changes: [
      { type: 'fixed', text: 'The AI engine now responds much faster and reliably returns results instead of occasionally coming back empty.' },
    ],
  },
  '6.1': {
    title: 'Fresher & language-aware',
    changes: [
      { type: 'fixed', text: 'Recommendations now dig deeper for genuinely different songs instead of repeating the same hits, and your Preferred Languages now update Home, Trending, New Releases and the weekly mix everywhere.' },
    ],
  },
  '6.0': {
    title: 'Dual AI engines',
    changes: [
      { type: 'improved', text: 'The app now uses the best-suited AI engine for each feature — sharper recommendations and a smarter, more personal Home.' },
    ],
  },
  '5.9': {
    title: 'AI-personalized Home',
    changes: [
      { type: 'new', text: 'Your Home is now arranged by AI — personalized sections with their own titles (by your artists, languages, moods and the time of day) that change through the day.' },
    ],
  },
  '5.8': {
    title: 'New Releases & Trending',
    changes: [
      { type: 'new', text: 'Home now has “Trending Now” and “New Releases” rows in your languages, so the latest and hottest songs are always one tap away.' },
    ],
  },
  '5.7': {
    title: 'Multi-language',
    changes: [
      { type: 'new', text: 'Choose your app language — English, తెలుగు, हिन्दी or தமிழ் — in Settings. Navigation and key screens now follow your choice.' },
    ],
  },
  '5.6': {
    title: 'Connect to a device',
    changes: [
      { type: 'new', text: 'New “Connect to a device” option in the full-screen player — send audio to another speaker/output or cast to a TV.' },
    ],
  },
  '5.5': {
    title: 'For You This Week',
    changes: [
      { type: 'new', text: 'A personalized weekly mix built from your taste — find it on Home or in the sidebar. It refreshes automatically every Monday.' },
    ],
  },
  '5.4': {
    title: 'Reliability',
    changes: [
      { type: 'improved', text: 'Behind-the-scenes monitoring so AI features stay fast and reliable.' },
    ],
  },
  '5.3': {
    title: 'Cleaner, refined design',
    changes: [
      { type: 'new', text: 'A calmer, more refined look — softer background, cleaner cards, simpler navigation and more breathing room throughout.' },
    ],
  },
  '5.2': {
    title: 'Fresher recommendations',
    changes: [
      { type: 'improved', text: 'Home shelves and the auto-queue now rotate and refresh each session instead of repeating the same songs — more variety across languages, moods and vibes.' },
    ],
  },
  '5.1': {
    title: 'Polish',
    changes: [
      { type: 'improved', text: 'Tidied up wording across the app.' },
    ],
  },
  '5.0': {
    title: 'Smarter AI engine',
    changes: [
      { type: 'improved', text: 'AI now runs on a more powerful engine — the website uses a larger model and the app a faster one, for snappier results.' },
    ],
  },
  '4.9': {
    title: 'New AI engine',
    changes: [
      { type: 'improved', text: 'The AI DJ, AI Playlist and lyric romanize/translate now run on a new, more powerful and multilingual AI engine.' },
    ],
  },
  '4.8': {
    title: 'Sidebar fix',
    changes: [
      { type: 'fixed', text: 'The lower sidebar items (Settings, etc.) are no longer hidden behind the now-playing bar while a song is playing.' },
    ],
  },
  '4.7': {
    title: 'Premium look',
    changes: [
      { type: 'new', text: 'A vibrant new look: a slow-drifting aurora gradient glows behind the app, and navigation is now bigger and more immersive with glowing gradient highlights.' },
    ],
  },
  '4.6': {
    title: 'No more repeats',
    changes: [
      { type: 'fixed', text: 'The auto-queue no longer loops the same songs — it now skips anything you played in the last ~60 tracks and pulls from a wider pool, so the flow stays fresh.' },
    ],
  },
  '4.5': {
    title: 'Smoother playback',
    changes: [
      { type: 'fixed', text: 'Fixed songs glitching or restarting shortly after they began — removed an over-eager mid-song quality switch. Playback is stable again, still at the best available bitrate.' },
    ],
  },
  '4.4': {
    title: 'Live quality indicator',
    changes: [
      { type: 'new', text: 'The Now Playing screen now shows the exact streaming bitrate (e.g. "HD · 320 kbps") so you can see the real audio quality at a glance' },
    ],
  },
  '4.3': {
    title: 'Audio clarity',
    changes: [
      { type: 'fixed', text: 'More aggressively upgrades every track to its full 320 kbps stream, and forces a fresh app shell so the high-quality fix reaches all devices. Clearer sound on headphones and Bluetooth.' },
    ],
  },
  '4.2': {
    title: 'Smarter, explainable DJ',
    changes: [
      { type: 'improved', text: 'The AI DJ now follows a fuller recommendation rulebook (vibe, mood, energy, taste, skip-avoidance, scoring) and tells you why each upcoming song was picked — see the reason under tracks in your Queue' },
    ],
  },
  '4.1': {
    title: 'Higher audio quality',
    changes: [
      { type: 'fixed', text: 'Fixed a bug that could stream low-bitrate audio even on "High" — the player now always picks the highest available bitrate and upgrades to full quality on the fly. Much better on headphones and Bluetooth.' },
    ],
  },
  '4.0': {
    title: 'AI Playlist',
    changes: [
      { type: 'new', text: 'Describe a vibe in plain words — "rainy-day Telugu melodies" — and the new AI Playlist screen builds a playlist you can play and save instantly' },
    ],
  },
  '3.9': {
    title: 'Sharper AI DJ',
    changes: [
      { type: 'improved', text: 'The AI DJ now reads more of your taste (songs you finish, your top artists and languages, time of day), filters out muted languages, and re-ranks its picks against your on-device taste model so the auto-queue flows better' },
    ],
  },
  '3.8': {
    title: 'Smarter recommendations',
    changes: [
      { type: 'improved', text: 'Deeper on-device taste model: learns what you play at different times of day, leans away from what you skip, and the auto-queue now spreads out artists so it flows better' },
    ],
  },
  '3.7': {
    title: 'Fine-tune lyric sync',
    changes: [
      { type: 'new', text: 'Lyrics out of time? Nudge the sync (−/+) on the lyrics page — the per-song adjustment saves and applies in the player and karaoke too' },
    ],
  },
  '3.6': {
    title: 'Adjustable lyrics size',
    changes: [
      { type: 'new', text: 'Choose your lyrics text size (Small → Huge) in Settings — it now sticks across the player, karaoke, and lyrics page' },
    ],
  },
  '3.5': {
    title: 'Download whole playlists',
    changes: [
      { type: 'new', text: 'New “Download” button on playlists and Favorites saves the entire list for offline playback in one tap (Android) — with live progress' },
    ],
  },
  '3.4': {
    title: 'Reduce motion',
    changes: [
      { type: 'improved', text: 'New “Reduce motion” option in Settings minimises animations and transitions — gentler on motion sensitivity and older devices' },
    ],
  },
  '3.3': {
    title: 'Share what you play',
    changes: [
      { type: 'new', text: 'Share a beautiful “now playing” card (cover art + song) from any song’s ⋯ menu → Share as image' },
    ],
  },
  '3.2': {
    title: 'Crossfade length',
    changes: [
      { type: 'improved', text: 'Choose how long crossfade lasts (3, 5, 8 or 12 seconds) in Settings' },
    ],
  },
  '3.1': {
    title: 'Liquid Glass everywhere',
    changes: [
      { type: 'improved', text: 'Brought the Liquid Glass treatment to dark mode too — softer specular edges and a gentle sheen across cards, the player and sheets' },
    ],
  },
  '3.0': {
    title: 'Karaoke mode',
    changes: [
      { type: 'new', text: 'New immersive full-screen Karaoke view — big synced lyrics over the artwork, tap a line to jump. Open it from the lyrics screen while a song plays' },
    ],
  },
  '2.9': {
    title: 'Wake-up alarm',
    changes: [
      { type: 'new', text: 'Set a wake-up alarm in Settings — VinaX starts your music at the time you choose (shuffle favorites or resume)' },
    ],
  },
  '2.8': {
    title: 'Lyrics, your way',
    changes: [
      { type: 'new', text: 'On the lyrics screen, switch between Original, Romanized (English letters), and English translation — synced highlighting still follows along' },
    ],
  },
  '2.7': {
    title: 'Your playlists',
    changes: [
      { type: 'new', text: 'Build your own playlists — open one to play, shuffle, rename, reorder, and remove songs; create a new playlist straight from a song’s ⋯ menu' },
    ],
  },
  '2.6': {
    title: 'Liquid Glass light mode',
    changes: [
      { type: 'improved', text: 'Reimagined the light theme as Apple-style “Liquid Glass” — airy translucent surfaces, bright specular edges, and soft floating depth' },
    ],
  },
  '2.5': {
    title: 'A fresh new look',
    changes: [
      { type: 'improved', text: 'Refreshed the whole app — a deeper obsidian theme, crisper frosted-glass surfaces, richer depth, and two new accent themes (Gold, Azure)' },
    ],
  },
  '2.4': {
    title: 'Listen Together',
    changes: [
      { type: 'new', text: 'Start a Listen Together session and share the code — friends hear the same music in sync as you play' },
    ],
  },
  '2.3': {
    title: 'Offline downloads',
    changes: [
      { type: 'new', text: 'Download songs for offline listening (Android) — open a song’s ⋯ menu and tap Download, then find them under Downloads' },
    ],
  },
  '2.2': {
    title: 'News & announcements',
    changes: [
      { type: 'new', text: 'Important updates from the VinaX team now appear as a dismissible banner in the app' },
    ],
  },
  '2.1': {
    title: 'Shareable lyric cards',
    changes: [
      { type: 'new', text: 'On the lyrics screen, tap “Share lyrics”, pick your favourite lines, and share a beautiful card' },
    ],
  },
  '2.0': {
    title: 'Your VinaX',
    changes: [
      { type: 'new', text: 'New “Your VinaX” screen — your minutes, top songs, artists and languages, with a card you can share' },
    ],
  },
  '1.9': {
    title: 'Under-the-hood improvements',
    changes: [
      { type: 'improved', text: 'Reliability and behind-the-scenes improvements' },
    ],
  },
  '1.8': {
    title: 'Better lyrics & polish',
    changes: [
      { type: 'improved', text: 'Lyrics now match many more songs — including Telugu and film tracks with “(From …)” titles' },
      { type: 'improved', text: 'Smoother first-run setup, including the notification permission for lock-screen lyrics' },
    ],
  },
  '1.7': {
    title: 'Help & feedback',
    changes: [
      { type: 'new', text: 'New Help & Feedback screen (in Settings) with FAQs, tips, a replayable tour, and a way to report bugs or share ideas' },
    ],
  },
  '1.6': {
    title: 'Faster & smoother',
    changes: [
      { type: 'improved', text: 'Quicker startup and a snappier first interaction — non-essential work now loads in the background' },
    ],
  },
  '1.5': {
    title: 'Lyrics everywhere',
    changes: [
      { type: 'improved', text: 'Lock-screen lyrics now work on the web player too, and Settings makes it easy to enable notifications if they are off' },
    ],
  },
  '1.4': {
    title: 'Recommendations in your language',
    changes: [
      { type: 'improved', text: 'The auto DJ now keeps recommendations in the language of the song you are playing — Telugu stays Telugu, Hindi stays Hindi, and so on' },
    ],
  },
  '1.3': {
    title: 'Smoother player',
    changes: [
      { type: 'improved', text: 'The full-screen player now slides up smoothly and you can swipe it down to dismiss — just like your favorite music apps' },
    ],
  },
  '1.2': {
    title: 'Lock screen lyrics',
    changes: [
      { type: 'new', text: 'Synced lyrics now follow along on your lock screen and notification as a song plays — turn it off anytime in Settings' },
    ],
  },
  '1.1': {
    title: 'VinaX 1.1',
    changes: [
      { type: 'improved', text: 'In-app updates now work reliably — you’re prompted as soon as a new version is available, and it installs in one tap' },
    ],
  },
  // Historical entries from the old standalone Android app's numbering — the
  // web app's own line reached 3.3.0 (Voice everywhere) in 2026, so these
  // legacy keys carry an -android suffix to avoid colliding (same treatment
  // as 3.2.0-android below).
  '3.4.0-android': {
    title: 'Reliability & quality',
    changes: [
      { type: 'improved', text: 'Behind-the-scenes reliability improvements and faster fixes when something goes wrong' },
      { type: 'improved', text: 'Content-quality controls keep flagged tracks out of your results' },
    ],
  },
  '3.3.0-android': {
    title: 'A more personal VinaX',
    changes: [
      { type: 'new', text: 'VinaX now asks your name on first open to personalize your experience' },
      { type: 'new', text: 'Optional, anonymous usage insights help us improve VinaX — you can decline during setup' },
    ],
  },
  '3.2.6': {
    title: 'Smarter auto DJ',
    changes: [
      { type: 'improved', text: 'Upgraded the automatic DJ engine for smarter, smoother queues' },
    ],
  },
  '3.2.5': {
    title: 'Reliable update prompt',
    changes: [
      { type: 'fixed', text: 'The Android update prompt now reliably appears when a new version is out, and re-checks each time you reopen the app' },
    ],
  },
  '3.2.4': {
    title: 'Background playback controls fixed',
    changes: [
      { type: 'fixed', text: 'Play/Pause from the notification now works while the app is in the background — no need to reopen the app to resume' },
    ],
  },
  '3.2.3': {
    title: 'Smarter search suggestions',
    changes: [
      { type: 'improved', text: 'Search now suggests song-name completions you can tap to search (e.g. type \'rara\' \u2192 \'Ra Ra Rakkamma\'), instead of jumping straight to a song' },
    ],
  },
  '3.2.2': {
    title: 'Search, Movies & SEO',
    changes: [
      { type: 'fixed', text: 'Search suggestions now sit on a solid panel instead of bleeding into the page' },
      { type: 'new', text: 'Movies: a search box and endless scrolling to load more' },
      { type: 'improved', text: 'Per-song page titles, descriptions and share previews; refreshed sitemap for search engines' },
    ],
  },
  '3.2.1': {
    title: 'Explore tab & full-screen player',
    changes: [
      { type: 'new', text: 'New Explore tab in the mobile nav — reach Discover, Charts, Movies, Moods, Languages and Regions in one tap' },
      { type: 'improved', text: 'Swipe up on the mini-player to go full screen; swipe down on the full player to close it' },
    ],
  },
  // Suffixed like the '3.0.x-android' blocks below: the modern line reached
  // 3.2.0 (Production ready), so this historical key must not collide with it.
  '3.2.0-android': {
    title: 'Search suggestions, Movies & a collapsible sidebar',
    changes: [
      { type: 'new', text: 'Live search suggestions appear as you type' },
      { type: 'new', text: 'New Movies section — browse film soundtracks by language; album results in search are filterable by language too' },
      { type: 'new', text: 'The desktop sidebar collapses to icons-only and back — your choice is remembered' },
    ],
  },
  '3.1.5': {
    title: 'Polish & privacy',
    changes: [
      { type: 'improved', text: 'Richer frosted-glass look across the app, especially in light mode' },
      { type: 'improved', text: 'Cleaner, more private wording throughout' },
    ],
  },
  '3.1.4': {
    title: 'AI builds every queue',
    changes: [
      { type: 'new', text: 'Play any song, album, or playlist anywhere and the AI DJ now builds the whole queue from it (local fallback if AI is offline)' },
    ],
  },
  '3.1.3': {
    title: 'QA stability pass',
    changes: [
      { type: 'fixed', text: 'Removing the song that is currently playing now switches audio to the correct track instead of desyncing' },
      { type: 'fixed', text: 'The "Up next" card no longer shows the current song; queue auto-extend no longer double-fetches' },
      { type: 'fixed', text: 'Added the Rose accent to Settings and tidied dynamic-theme colour handling' },
    ],
  },
  '3.1.2': {
    title: 'Up Next preview',
    changes: [
      { type: 'new', text: 'A floating "Up next" card slides in during the last 30 seconds of a song so you can see (and tap to jump to) what plays next' },
    ],
  },
  // Suffixed like the '3.0.x-android' block below: the modern line reached
  // 3.1.1, so the historical keys must not collide with it.
  '3.1.1-android': {
    title: 'AI DJ — now actually playing',
    changes: [
      { type: 'fixed', text: 'AI DJ now builds your Up Next automatically as you listen (and works in the Android app, not just the web)' },
    ],
  },
  '3.1.0-android': {
    title: 'AI DJ',
    changes: [
      { type: 'new', text: 'A built-in AI DJ automatically builds your queue and next song from your taste — kicks in when available, and quietly falls back to local picks otherwise' },
    ],
  },
  // Historical Android-era releases — keyed '3.0.x' in the old numbering
  // scheme; suffixed so they can't collide with the modern 3.0.x line.
  '3.0.4-android': {
    title: 'Update Conflict Fixed (for real)',
    changes: [
      { type: 'fixed', text: 'Every build is now signed with one key via build.gradle, so updates install over the top — no more "package conflicts" error' },
    ],
  },
  '3.0.3-android': {
    title: 'Update Installs Fixed',
    changes: [
      { type: 'fixed', text: 'App updates now install over the top — every build is signed with one stable key (fixes "package conflicts with an existing package")' },
    ],
  },
  '3.0.2-android': {
    title: 'Playback Notification Fix',
    changes: [
      { type: 'fixed', text: 'Android playback notification & lockscreen controls now work (native media plugin registered)' },
      { type: 'fixed', text: 'Bluetooth/headset buttons control playback through the media session' },
    ],
  },
  '3.0.1-android': {
    title: 'Reliability & Updates Fix',
    changes: [
      { type: 'fixed', text: 'In-app update check now correctly detects new builds' },
      { type: 'fixed', text: 'App updates verify a real SHA-256 hash before installing' },
      { type: 'fixed', text: 'Android update install permission now declared in the manifest' },
      { type: 'improved', text: 'Web app is now installable and works offline (app shell)' },
      { type: 'improved', text: 'Hardened Cast startup against a load-order race' },
    ],
  },
  // Historical Android-era release — keyed '3.0.0' in the old numbering
  // scheme; suffixed so it can't collide with the modern 3.0.0 (VinaX V1).
  '3.0.0-android': {
    title: 'The Glass UI Update',
    changes: [
      { type: 'new', text: 'Stunning new Glassmorphism UI with a modern aesthetic' },
      { type: 'improved', text: 'In-app updater now fetches directly and securely from GitHub Releases' },
      { type: 'improved', text: 'Stabilized continuous integration (CI) and build workflows' },
      { type: 'fixed', text: 'Resolved issues with app updates and missing URLs' }
    ],
  },
  '2.0.0': {
    title: 'The Big Upgrade',
    changes: [
      { type: 'new', text: 'Auto-release builds — APK now published to GitHub Releases automatically' },
      { type: 'new', text: "Enhanced What's New experience with categorized updates" },
      { type: 'new', text: 'SHA-256 integrity verification for app updates' },
      { type: 'new', text: 'Profile import validation with size limits' },
      { type: 'improved', text: 'Blazing fast favorites — O(1) lookup replaces linear scan' },
      { type: 'improved', text: 'Smarter cache management — LRU eviction prevents memory leaks' },
      { type: 'improved', text: 'Smoother playback — fixed localStorage thrashing during playback' },
      { type: 'improved', text: 'Better keyboard accessibility — Escape to close menus, focus traps' },
      { type: 'improved', text: 'Screen reader support — proper ARIA labels on navigation' },
      { type: 'fixed', text: 'Sleep timer no longer fires after clearing queue' },
      { type: 'fixed', text: 'Back button no longer exits the app unexpectedly' },
      { type: 'fixed', text: 'Radio mode now shows a toast when similar tracks fail to load' },
      { type: 'fixed', text: 'Audio preload element properly cleaned up to free resources' },
      { type: 'fixed', text: 'Media session listeners no longer accumulate on re-init' },
      { type: 'fixed', text: 'Profile save race condition resolved — no more lost listening data' },
    ],
  },
};

/** Legacy plain-string changelog for older versions. */
export const CHANGELOG: Record<string, string[]> = {
  '1.16.6': [
    '🖼 Share-as-image is back',
  ],
  '1.16.5': [
    '🧹 Removed the Share-as-image feature',
  ],
  '1.16.3': [
    '🖼 Share-as-image fixed for good — falls back gracefully and always produces a card',
    '🌐 10 more languages: Odia, Assamese, Rajasthani, Konkani, Maithili, Nepali, Sanskrit, Tulu, Dogri, Kashmiri',
  ],
  '1.16.2': [
    '🖼 Share-as-image now embeds real album art (via a CORS-safe image proxy)',
  ],
  '1.16.1': [
    '🖼 Fixed "Share as image" — now works reliably on web and Android',
    '🔍 Search box and tabs stay pinned while results scroll',
    '🎙 Voice search shows a clear listening animation',
  ],
  '1.16.0': [
    '✨ New Aurora look — living ambient background + 4 new accent themes (Sunset, Aurora, Mono…)',
    '🚗 Drive Mode — huge, simple controls for the road',
    '⏯ Resume playback — long tracks pick up where you left off',
    '🔥 Listening streaks, 📊 on-screen visualizer, double-tap artwork to favorite',
    '🪶 Density & haptics controls, Recently Added shelf, refined glass surfaces',
  ],
  '1.15.0': [
    '💾 Save albums & playlists and follow artists — all in your Library',
    '🙈 "Not interested" on any song to tune your recommendations',
    '📚 New "Saved & Following" shelf in Library',
  ],
  '1.14.0': [
    '🎚 Crossfade — songs blend smoothly into each other (toggle in Settings)',
    '😴 Sleep timer now fades out gently instead of cutting off',
    '🖼 Share any song as a beautiful image card',
    '📅 VinaX Daily — a fresh personalized mix every morning, on Home',
  ],
  '1.12.0': [
    '🔔 Rebuilt the playback notification from scratch — VinaX\'s own native media service',
    '🎛 Lockscreen + Bluetooth/headset controls, Play/Pause/Prev/Next/Stop',
    '📱 Works across Android 8, 12, and 13+',
  ],
  '1.11.0': [
    '🔔 Playback notification fix for Xiaomi/HyperOS devices (main-thread media updates)',
    '🎨 New look: deep violet-black surfaces with a hot crimson accent, lyric-forward player',
    '🌐 Language selection in Settings rebuilt — all languages, clean layout',
    '🛟 The app now tells you on-screen if the notification bridge misbehaves',
  ],
  '1.10.2': [
    '🔔 Rebuilt the Android build pipeline for reliable playback notifications',
    '🧪 Deeper notification diagnostics in Settings',
  ],
  '1.10.1': [
    '🔔 Notification now always shows song title, artist, and artwork',
    '🛠 Hardened the native media layer against artwork download failures',
  ],
  '1.10.0': [
    '🏠 Home feed now scrolls forever — endless picks across your languages',
    '🔔 Playback notification reliability pass for Android',
    '🌗 Light theme fully reworked — clean, readable, instant switching',
    '🧭 Smoother scrolling and pages always open at the top',
    '🎓 New user tour + this What\'s New screen',
  ],
};

/** Newest shipped version with structured notes — drives the What's New sheet. */
import { LATEST_VERSION } from './version';

export { LATEST_VERSION };

/** Strip build metadata so "3.0.1+99" or "v3.0.1-build99" both match "3.0.1". */
function baseVersion(v: string): string {
  return v.replace(/^v/, '').split(/[+-]/)[0];
}

/** The FIRST key in CHANGELOG_V2 — objects preserve insertion order, so this
 *  is always the newest entry. Deriving the "latest" from the changelog
 *  itself means whoever adds a new entry above the previous top automatically
 *  gets What's New to fire, without needing to remember to bump
 *  version.ts too. (Historical bug: LATEST_VERSION was left at 3.8.0 across a
 *  dozen builds → no listener saw a What's New for any of them.) */
function latestVersionKey(): string {
  const keys = Object.keys(CHANGELOG_V2);
  return keys[0] ?? LATEST_VERSION;
}

/** The lines listeners see: every change that is not admin-only. */
export function listenerChanges(changes: ChangeEntry[]): ChangeEntry[] {
  return changes.filter((c) => c.audience !== 'admin');
}

/** A release as listeners see it, or null when every change in it is admin-only. */
export function forListeners(info: VersionInfo | undefined): VersionInfo | null {
  if (!info) return null;
  const changes = listenerChanges(info.changes);
  return changes.length ? { ...info, changes } : null;
}

/** The newest V2 release with at least one change for listeners. */
function latestListenerKey(): string {
  for (const key of Object.keys(CHANGELOG_V2)) if (forListeners(CHANGELOG_V2[key])) return key;
  return latestVersionKey();
}

export function notesFor(version: string): string[] | VersionInfo {
  const base = baseVersion(version);
  if (base in CHANGELOG_V2) return forListeners(CHANGELOG_V2[base]) ?? latestNotes();
  if (base in CHANGELOG_CLASSIC) return CHANGELOG_CLASSIC[base];
  if (base in CHANGELOG) return CHANGELOG[base];
  // Unknown or newer build number: show the latest real notes, never a stub.
  return latestNotes();
}

/** Notes for the newest release listeners have something in (what the What's New sheet renders), admin lines left out. */
export function latestNotes(): VersionInfo {
  const key = latestListenerKey();
  return forListeners(CHANGELOG_V2[key]) ?? CHANGELOG_V2[key];
}

/** Stable fingerprint of the latest listener release — the What's New sheet
 *  compares the stored value against this, so ANY substantive change to the
 *  top entry (new title, new change lines) triggers the sheet on next launch.
 *  A release with only admin lines leaves it alone, so listeners never get an
 *  empty or admin-only card. Robust against LATEST_VERSION never being bumped. */
export function latestNotesFingerprint(): string {
  const key = latestListenerKey();
  const info = forListeners(CHANGELOG_V2[key]);
  if (!info) return key;
  const head = (info.title ?? '') + '|' + info.changes.slice(0, 3).map((c) => c.type + ':' + c.text.slice(0, 80)).join('\n');
  // Lightweight FNV-1a 32-bit — deterministic across builds, tiny.
  let h = 0x811c9dc5 >>> 0;
  for (let i = 0; i < head.length; i += 1) {
    h ^= head.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return `${key}#${h.toString(16).padStart(8, '0')}`;
}
