/**
 * 1.35.1 — is this an address inside VinaX? One rule for every link that
 * comes from outside the page: a notification, an announcement, a shared or
 * opened link, `?next=` after signing in.
 *
 * "//host" and "/\host" both leave the site in a browser (a backslash counts
 * as a slash), and the router passes them on, so a path starts with exactly
 * one "/", and holds no backslash or control character (browsers drop a tab
 * or a line break, which turns "/<tab>/host" into "//host").
 * public/sw.js, VinaxPushService.java and MainActivity (patch-android.js)
 * apply the same rule; they cannot import this.
 */
export function isAppPath(raw: unknown): raw is string {
  // eslint-disable-next-line no-control-regex
  return typeof raw === 'string' && raw.length <= 2000 && /^\/(?!\/)[^\\\u0000-\u001f\u007f]*$/.test(raw);
}
