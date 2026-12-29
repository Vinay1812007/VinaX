/** The area within the city: PIN code → name, asked once, never in the listener's way. */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { areaFrom, areaOf, PIN_URL, type AreaStore } from '../functions/_lib/area';
import { onRequestGet } from '../functions/api/geo';

const memory = (): AreaStore & { all: Map<string, string> } => {
  const all = new Map<string, string>();
  return { all, get: async (k) => all.get(k) ?? null, put: async (k, v) => { all.set(k, v); } };
};
const from = (cf: Record<string, string>): Request => Object.assign(new Request('https://www.vinaxmusic.online/api/geo'), { cf });
const office = (Name: string, BranchType: string, DeliveryStatus: string, District: string) => ({ Name, BranchType, DeliveryStatus, District });
const answers = (offices: unknown[] | null) => vi.fn(async (_url: RequestInfo | URL) => new Response(JSON.stringify([{ Status: offices ? 'Success' : 'Error', PostOffice: offices }])));

afterEach(() => vi.unstubAllGlobals());

describe('areaFrom', () => {
  it('takes the office that delivers there, and plain names', () => {
    expect(areaFrom([office('Ramanthapur', 'Sub Post Office', 'Non-Delivery', 'Hyderabad'), office('Uppal (K.V.Rangareddy)', 'Sub Post Office', 'Delivery', 'K.V.Rangareddy')])).toEqual({ name: 'Uppal', district: 'Rangareddy' });
    expect(areaFrom([office('Edulabad', 'Branch Post Office', 'Delivery', 'K.V.Rangareddy'), office('Ghatkesar', 'Sub Post Office', 'Delivery', 'K.V.Rangareddy')])?.name).toBe('Ghatkesar');
  });
  it('is null without a usable name', () => {
    expect(areaFrom([])).toBeNull();
    expect(areaFrom([office('<b>x</b>', 'Head Post Office', 'Delivery', 'X')])).toBeNull();
  });
});

describe('areaOf', () => {
  it('asks once per code with the six digits only, and has the answer the next time', async () => {
    const f = answers([office('Uppal (K.V.Rangareddy)', 'Sub Post Office', 'Delivery', 'K.V.Rangareddy')]);
    vi.stubGlobal('fetch', f);
    const env = { AREAS: memory() };
    const later: Promise<unknown>[] = [];
    const req = from({ country: 'IN', postalCode: '500039', city: 'Hyderabad' });
    expect(await areaOf(env, req, (p) => later.push(p))).toBeUndefined();
    expect(await areaOf(env, req, (p) => later.push(p))).toBeUndefined(); // still asking
    await Promise.all(later);
    expect(f).toHaveBeenCalledTimes(1);
    expect(f.mock.calls[0]![0]).toBe(`${PIN_URL}500039`);
    expect(await areaOf(env, req)).toBe('Uppal, Rangareddy');
    expect(f).toHaveBeenCalledTimes(1);
  });
  it('does not repeat the city', async () => {
    const AREAS = memory();
    AREAS.all.set('500092', JSON.stringify({ name: 'Boduppal', district: 'Hyderabad' }));
    AREAS.all.set('560001', JSON.stringify({ name: 'Bangalore', district: 'Bangalore' }));
    expect(await areaOf({ AREAS }, from({ country: 'IN', postalCode: '500092', city: 'Hyderabad' }))).toBe('Boduppal');
    expect(await areaOf({ AREAS }, from({ country: 'IN', postalCode: '560001', city: 'Bangalore' }))).toBeNull();
  });
  it('remembers a code that is on no list; a failed look-up is not stored', async () => {
    const env = { AREAS: memory() };
    vi.stubGlobal('fetch', answers(null));
    await new Promise<void>((done) => { void areaOf(env, from({ country: 'IN', postalCode: '999999' }), (p) => void p.then(() => done())); });
    expect(await areaOf(env, from({ country: 'IN', postalCode: '999999' }))).toBeNull();
    vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('down'); }));
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    await new Promise<void>((done) => { void areaOf(env, from({ country: 'IN', postalCode: '500001' }), (p) => void p.then(() => done())); });
    expect(env.AREAS.all.has('500001')).toBe(false);
  });
  it('asks nothing outside India or without a PIN code', async () => {
    const f = answers([]);
    vi.stubGlobal('fetch', f);
    expect(await areaOf({ AREAS: memory() }, from({ country: 'US', postalCode: '100010' }))).toBeNull();
    expect(await areaOf({ AREAS: memory() }, from({ country: 'IN' }))).toBeNull();
    expect(f).not.toHaveBeenCalled();
  });
  it('/api/geo says it, and never the PIN code', async () => {
    const AREAS = memory();
    AREAS.all.set('500092', JSON.stringify({ name: 'Boduppal', district: 'Hyderabad' }));
    const r = await onRequestGet({ request: from({ country: 'IN', city: 'Hyderabad', postalCode: '500092' }), env: { AREAS } });
    const text = await r.text();
    expect(JSON.parse(text)).toMatchObject({ country: 'IN', city: 'Hyderabad', area: 'Boduppal' });
    expect(text).not.toContain('500092');
  });
});
