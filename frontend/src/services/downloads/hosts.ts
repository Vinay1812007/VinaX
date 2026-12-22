/** Hosts the page may fetch audio and covers from: the CSP's connect-src (public/_headers)
 *  allows these (`https://*.saavncdn.com`, `https://*.vinaxmusic.online`: a
 *  subdomain, never the bare name), so any other host would be blocked before
 *  it answers. */
const SAVE_HOSTS = /\.(saavncdn\.com|vinaxmusic\.online)$/i;

export function savableUrl(url: string, origin: string = location.origin): boolean {
  try {
    const u = new URL(url, origin);
    if (u.origin === origin) return true;
    return u.protocol === 'https:' && SAVE_HOSTS.test(u.hostname);
  } catch {
    return false;
  }
}
