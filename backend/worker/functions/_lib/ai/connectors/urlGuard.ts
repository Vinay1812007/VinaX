/**
 * VinaX AI — which addresses a connector or the Web tool may reach from the
 * server: https only, a real host name (no IP literal, no localhost, no
 * `.internal`/`.local`), nothing on this site's own API. The server sits on
 * a private network, so a listener's URL must never point back into it.
 */

const PRIVATE_HOST = /^(localhost|.*\.localhost|.*\.local|.*\.internal|.*\.lan|.*\.home|.*\.arpa|ip6-localhost|metadata\.google\.internal|169\.254\.169\.254)$/i;
const IP_V4 = /^\d{1,3}(\.\d{1,3}){3}$/;

/** True for an address the server may call. */
export function allowedUrl(raw: string, opts: { allowHttp?: boolean } = {}): URL | null {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return null;
  }
  if (url.protocol !== 'https:' && !(opts.allowHttp && url.protocol === 'http:')) return null;
  if (url.username || url.password) return null;
  const host = url.hostname.toLowerCase();
  if (!host || PRIVATE_HOST.test(host)) return null;
  // IP literals: never (private ranges, link-local, the metadata service…), IPv6 included.
  if (IP_V4.test(host) || host.includes(':') || host.startsWith('[')) return null;
  if (!host.includes('.')) return null;
  // This site's own API and console: never through a connector.
  if (/(^|\.)vinaxmusic\.online$/.test(host) && (url.pathname.startsWith('/api/') || host.startsWith('admin.') || host.startsWith('api.') || host.startsWith('db.'))) return null;
  if (raw.length > 500) return null;
  return url;
}
