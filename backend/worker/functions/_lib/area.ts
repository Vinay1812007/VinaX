/**
 * The area a connection seems to come from, finer than the city: "Boduppal"
 * or "Uppal, Rangareddy". Cloudflare names a postal code for the connection
 * (the "Add visitor location headers" setting; cfFromHeaders), and India
 * Post's public PIN code list says which area and district that code is.
 *
 * Only the six digits are ever asked about: nothing about the listener goes
 * out, and each code is asked once and remembered (env.AREAS, a file on the
 * server). The first listener from a new code gets no area on that request;
 * the answer is there for the next one, so nobody waits for the look-up.
 *
 * It is as approximate as its source: many connections are placed at their
 * provider's exchange, not where the person is. India only.
 */
export interface AreaStore {
  get(key: string): Promise<string | null>;
  put(key: string, value: string, opts?: { expirationTtl?: number }): Promise<void>;
}
export interface AreaEnv { AREAS?: AreaStore }

const PIN = /^[1-9]\d{5}$/;
export const PIN_URL = 'https://api.postalpincode.in/pincode/';
const DAY_S = 86_400;
const KEEP_S = 365 * DAY_S;
/** A code the list does not have is asked again after this. */
const KEEP_NONE_S = 14 * DAY_S;
const RETRY_MS = 10 * 60_000;
const AT_ONCE = 3;

interface Office { Name?: unknown; BranchType?: unknown; DeliveryStatus?: unknown; District?: unknown }

/** "Uppal (K.V.Rangareddy)" → "Uppal"; "K.V.Rangareddy" → "Rangareddy". */
function clean(v: unknown): string {
  if (typeof v !== 'string') return '';
  const s = v.replace(/\(.*?\)/g, ' ').replace(/\b(?:[A-Z]\.){1,3}(?=[A-Z][a-z]{3})/g, '').replace(/\s+/g, ' ').trim();
  return s.length <= 40 && /^[\p{L}][\p{L}\p{M} .'’-]*$/u.test(s) ? s : '';
}

/** The area and district of a PIN code, from its post offices: the office that delivers there, a main one before a branch. */
export function areaFrom(offices: Office[]): { name: string; district: string } | null {
  const rank = (o: Office): number => (o.DeliveryStatus === 'Delivery' ? 0 : 2) + (/^(Head|Sub)/.test(String(o.BranchType)) ? 0 : 1);
  const best = offices.filter((o) => clean(o.Name)).sort((a, b) => rank(a) - rank(b))[0];
  return best ? { name: clean(best.Name), district: clean(best.District) } : null;
}

const asking = new Set<string>();
const waitTill = new Map<string, number>();

async function look(store: AreaStore, pin: string): Promise<void> {
  if (asking.has(pin) || asking.size >= AT_ONCE || (waitTill.get(pin) ?? 0) > Date.now()) return;
  asking.add(pin);
  try {
    const res = await fetch(`${PIN_URL}${pin}`, { signal: AbortSignal.timeout(8000), headers: { accept: 'application/json' } });
    if (!res.ok) throw new Error(`http ${res.status}`);
    const body = (await res.json()) as Array<{ Status?: string; PostOffice?: Office[] | null }>;
    if (!Array.isArray(body) || !body[0]?.Status) throw new Error('not the answer expected');
    const area = areaFrom(Array.isArray(body[0].PostOffice) ? body[0].PostOffice : []);
    await store.put(pin, area ? JSON.stringify(area) : '-', { expirationTtl: area ? KEEP_S : KEEP_NONE_S });
    waitTill.delete(pin);
  } catch (e) {
    if (waitTill.size > 500) waitTill.clear();
    waitTill.set(pin, Date.now() + RETRY_MS);
    console.warn(`[area] PIN look-up failed (${e instanceof Error ? e.message : 'error'})`);
  } finally {
    asking.delete(pin);
  }
}

/**
 * The connection's area, or null when there is none to know; undefined when
 * it is not known YET (being looked up): keep what was stored before.
 */
export async function areaOf(env: AreaEnv, request: Request, waitUntil?: (p: Promise<unknown>) => void): Promise<string | null | undefined> {
  const cf = (request as Request & { cf?: { country?: string; city?: string; postalCode?: string } }).cf ?? {};
  const pin = cf.postalCode?.replace(/\s/g, '') ?? '';
  if (cf.country !== 'IN' || !PIN.test(pin)) return null;
  const store = env.AREAS;
  if (!store) return undefined;
  const had = await store.get(pin);
  if (had === null) {
    const p = look(store, pin);
    if (waitUntil) waitUntil(p);
    return undefined;
  }
  if (had === '-') return null;
  try {
    const a = JSON.parse(had) as { name: string; district: string };
    const city = (cf.city ?? '').toLowerCase();
    const parts = [a.name, a.district].filter((x, i, all) => x && x.toLowerCase() !== city && all.indexOf(x) === i);
    return parts.length ? parts.join(', ').slice(0, 80) : null;
  } catch {
    return null;
  }
}
