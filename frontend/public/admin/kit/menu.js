/* VinaX console — the menu.
 *
 * Every page has one job, and there are many pages. The menu shows jobs, not
 * pages: each item is one line, always in view, and opens the first page of
 * its list; the other pages of that list are tabs under the page title. So
 * any page is at most two clicks away and nothing is folded shut.
 * A page that is missing here still shows up, under "More"
 * (adminConsole.test.ts asks for every page to have its place).
 */
(function () {
  'use strict';
  window.VX.MENU = [
    { label: '', items: [
      { title: 'Dashboard', icon: 'grid', pages: ['dashboard'] },
      { title: 'Live', icon: 'live', pages: ['listening-now', 'recent-activity', 'listen-together', 'room-reports'] },
      { title: 'Smart Alerts', icon: 'bell', pages: ['alerts'] }
    ] },
    { label: 'People', items: [
      { title: 'Users', icon: 'users', pages: ['users', 'top-listeners', 'at-risk'] },
      { title: 'Feedback', icon: 'message', pages: ['feedback'] },
      { title: 'Habits & Places', icon: 'growth', pages: ['where-users-are', 'listening-time', 'listening-hours', 'coming-back', 'signup-journey', 'phones-browsers', 'feature-use'] }
    ] },
    { label: 'Music', items: [
      { title: 'Charts', icon: 'music', pages: ['top-songs', 'rising-songs', 'top-artists', 'languages', 'trending'] },
      { title: 'Song Problems', icon: 'alert', pages: ['song-problems', 'skipped-songs'] },
      { title: 'Searches', icon: 'search', pages: ['search-overview', 'search-no-results', 'search-pins'] },
      { title: 'Find & Block', icon: 'lock', pages: ['find-music', 'blocked-music'] }
    ] },
    { label: 'Messages', items: [
      { title: 'Notifications', icon: 'send', pages: ['send-notification', 'sent-notifications', 'saved-audiences', 'automatic-notifications'] },
      { title: 'Email', icon: 'mail', pages: ['send-email', 'email-results'] },
      { title: 'Rules & Setup', icon: 'check', pages: ['notification-rules', 'notification-setup'] }
    ] },
    { label: 'App', items: [
      { title: 'App Settings', icon: 'settings', pages: ['app-settings/home-screen', 'app-settings/features', 'app-settings/updates', 'app-settings/maintenance', 'app-settings/search', 'app-settings/help-center', 'app-settings/privacy'] },
      { title: 'Google Search', icon: 'globe', pages: ['google-search', 'page-check', 'search-console'] },
      { title: 'A/B Tests', icon: 'flask', pages: ['ab-tests'] }
    ] },
    { label: 'System', items: [
      { title: 'App Errors', icon: 'flame', pages: ['app-errors'] },
      { title: 'Health Checks', icon: 'pulse', pages: ['server-checks', 'music-sources', 'app-versions', 'api-keys'] },
      { title: 'Database', icon: 'database', pages: ['db-tables', 'scheduled-jobs', 'db-maintenance'] },
      { title: 'Admins & Log', icon: 'shield', pages: ['admins', 'change-log'] }
    ] }
  ];
})();
