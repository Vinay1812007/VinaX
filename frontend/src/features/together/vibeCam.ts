/**
 * Listen Together — the vibe cam (1.37).
 *
 * People in a room can turn their CAMERA on and see each other while the
 * music plays. There is no sound: the microphone is never asked for, and no
 * audio track exists anywhere in it, so the only thing anyone hears is the
 * song.
 *
 * The pictures go straight phone to phone (plain WebRTC, no Cloudflare or
 * other media service in between). The room's live line (live.ts)
 * carries the handshakes, as `cam` messages:
 *
 *   who               "I just opened the room: whose camera is on?"
 *   on    (to?)       "my camera is on" — said when it starts, to a `who`,
 *                     and every 15 s, so nobody misses it
 *   want  to          "send me your picture"
 *   offer to, sdp     the sender's side of a connection (video, send only)
 *   answer to, sdp    the viewer's side
 *   ice   to, c, k    a way to reach me (k: o = for the sender's connection
 *                     as the viewer holds it, i = for the viewer's)
 *   off               "my camera is off"
 *   bye               "I left the room page": close both ways
 *
 * Every phone with its camera on holds one SEND-ONLY connection per viewer;
 * every viewer holds one receive-only connection per camera. Two people with
 * both cameras on therefore have two connections between them, which keeps
 * each one simple: it never changes direction, so nothing is renegotiated.
 * A room is a handful of friends, and both sides are capped.
 *
 * Anyone with the room code can join the room and so see a camera that is
 * on, exactly as they can read the chat. The person whose camera is on sees
 * who is watching ("Seen by …").
 */
import { create } from 'zustand';

export type Facing = 'user' | 'environment';

export interface CamTile {
  peer: string;
  name: string;
  stream: MediaStream | null;
  state: 'connecting' | 'live' | 'lost';
}

export interface CamView {
  /** This phone's camera is on. */
  on: boolean;
  starting: boolean;
  error: string | null;
  local: MediaStream | null;
  facing: Facing;
  /** Everyone else whose camera is on. */
  tiles: CamTile[];
  /** Who is watching this phone's camera right now. */
  viewers: string[];
}

export const EMPTY_VIEW: CamView = { on: false, starting: false, error: null, local: null, facing: 'user', tiles: [], viewers: [] };

export const useVibeCam = create<CamView>(() => ({ ...EMPTY_VIEW }));

/** The most people one camera sends to, and the most cameras one phone shows. */
export const MAX_PEERS = 8;
/** How often a camera that is on says so again (ms). */
export const ANNOUNCE_MS = 15_000;
/** A viewer whose connection failed asks again after this (ms), this many times. */
const RETRY_MS = 3000;
/** Within this (ms) a second ask for the same picture is the first one again. */
const ASK_AGAIN_MS = 4000;
const RETRIES = 3;
/** Small and light: a face and a vibe, not a film. */
const VIDEO_BITRATE = 350_000;
export const STUN_ONLY: RTCIceServer[] = [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] }];

export function cameraConstraints(facing: Facing): MediaStreamConstraints {
  return {
    audio: false,
    video: { facingMode: facing, width: { ideal: 480 }, height: { ideal: 360 }, frameRate: { ideal: 15, max: 24 } },
  };
}

// --------------------------------------------------------------- messages

export interface CamMsg {
  t: 'who' | 'on' | 'want' | 'offer' | 'answer' | 'ice' | 'off' | 'bye';
  /** Who said it: a random id per open room page. */
  f: string;
  to?: string;
  n?: string;
  sdp?: string;
  c?: RTCIceCandidateInit;
  k?: 'o' | 'i';
}

const PEER = /^[a-z0-9]{8,16}$/;
const KINDS: readonly CamMsg['t'][] = ['who', 'on', 'want', 'offer', 'answer', 'ice', 'off', 'bye'];
const SDP_MAX = 14_000;

/** A `cam` message from the line, checked like any stranger's input; null when it is not one. */
export function cleanCam(raw: unknown): CamMsg | null {
  if (!raw || typeof raw !== 'object') return null;
  const o = raw as Record<string, unknown>;
  if (typeof o.t !== 'string' || !(KINDS as readonly string[]).includes(o.t)) return null;
  if (typeof o.f !== 'string' || !PEER.test(o.f)) return null;
  const m: CamMsg = { t: o.t as CamMsg['t'], f: o.f };
  if (o.to !== undefined) {
    if (typeof o.to !== 'string' || !PEER.test(o.to)) return null;
    m.to = o.to;
  }
  if (typeof o.n === 'string') m.n = o.n.trim().slice(0, 40);
  if (m.t === 'offer' || m.t === 'answer') {
    if (typeof o.sdp !== 'string' || !o.sdp.startsWith('v=0') || o.sdp.length > SDP_MAX || !m.to) return null;
    m.sdp = o.sdp;
  }
  if (m.t === 'ice') {
    const c = o.c as Record<string, unknown> | null;
    if (!c || typeof c !== 'object' || typeof c.candidate !== 'string' || c.candidate.length > 600 || !m.to) return null;
    if (o.k !== 'o' && o.k !== 'i') return null;
    m.k = o.k;
    m.c = {
      candidate: c.candidate,
      sdpMid: typeof c.sdpMid === 'string' ? c.sdpMid.slice(0, 32) : null,
      sdpMLineIndex: typeof c.sdpMLineIndex === 'number' && Number.isInteger(c.sdpMLineIndex) ? c.sdpMLineIndex : null,
    };
  }
  if (m.t === 'want' && !m.to) return null;
  return m;
}

/** ICE servers as the server gave them, kept to what RTCPeerConnection takes. */
export function cleanIceServers(raw: unknown): RTCIceServer[] | null {
  if (!Array.isArray(raw)) return null;
  const out: RTCIceServer[] = [];
  for (const x of raw.slice(0, 6)) {
    const o = x as { urls?: unknown; username?: unknown; credential?: unknown } | null;
    if (!o || typeof o !== 'object') continue;
    const urls = (Array.isArray(o.urls) ? o.urls : [o.urls]).filter((u): u is string => typeof u === 'string' && /^(stun|turns?):\S{1,200}$/.test(u));
    if (!urls.length) continue;
    out.push(typeof o.username === 'string' && typeof o.credential === 'string' ? { urls, username: o.username, credential: o.credential } : { urls });
  }
  return out.length ? out : null;
}

/** What to tell someone when their camera will not start. */
export function cameraError(e: unknown): string {
  const name = (e as { name?: unknown } | null)?.name;
  if (name === 'NotAllowedError' || name === 'SecurityError') return 'Camera access was refused. Allow the camera for VinaX in your browser or phone settings, then try again.';
  if (name === 'NotFoundError' || name === 'OverconstrainedError') return 'No camera was found on this device.';
  if (name === 'NotReadableError' || name === 'AbortError') return 'The camera is busy in another app. Close it there and try again.';
  return 'The camera could not start.';
}

export function newPeerId(): string {
  const a = new Uint8Array(8);
  crypto.getRandomValues(a);
  return Array.from(a, (b) => (b % 36).toString(36)).join('') + Date.now().toString(36).slice(-4);
}

// ------------------------------------------------------------- the engine

/** What the vibe cam needs from the outside: real ones in the app, fakes in tests. */
export interface CamDeps {
  /** Says a `cam` message on the room's live line; false when the line is down. */
  send(msg: CamMsg): boolean;
  makePc(config: RTCConfiguration): RTCPeerConnection;
  getMedia(c: MediaStreamConstraints): Promise<MediaStream>;
  name(): string;
  /** Where the state goes (the store, in the app). */
  publish(view: Partial<CamView>): void;
  view(): CamView;
}

interface Link {
  pc: RTCPeerConnection;
  name: string;
  /** When it was made (ms). */
  made: number;
  /** Ways in that arrived before the other side's description. */
  early: RTCIceCandidateInit[];
}

export class VibeCam {
  readonly me: string;
  private ice: RTCIceServer[] = STUN_ONLY;
  /** Connections that send my picture, by viewer. */
  private readonly out = new Map<string, Link>();
  /** Connections that bring someone's picture, by camera. */
  private readonly inc = new Map<string, Link>();
  /** Ways in for a connection not made yet, by peer. */
  private readonly waiting = new Map<string, RTCIceCandidateInit[]>();
  private readonly tries = new Map<string, number>();
  /** When this viewer last asked each camera for its picture (ms). */
  private readonly asked = new Map<string, number>();
  private readonly timers = new Set<ReturnType<typeof setTimeout>>();
  private announce: ReturnType<typeof setInterval> | null = null;
  private active = false;

  constructor(private readonly d: CamDeps, me = newPeerId()) {
    this.me = me;
  }

  /** The room page opened: listen, and ask whose camera is on. */
  enter(): void {
    if (this.active) return;
    this.active = true;
    this.say({ t: 'who' });
    this.announce = setInterval(() => {
      if (this.d.view().on) this.say({ t: 'on', n: this.d.name() });
    }, ANNOUNCE_MS);
  }

  /** The live line came (back) up: ask again, and say mine is on. */
  lineUp(): void {
    if (!this.active) return;
    this.say({ t: 'who' });
    if (this.d.view().on) this.say({ t: 'on', n: this.d.name() });
  }

  setIce(servers: RTCIceServer[] | null): void {
    if (servers?.length) this.ice = servers;
  }

  /** The room page closed: camera off, every connection closed, everyone told. */
  leave(): void {
    if (!this.active) return;
    this.stop();
    this.say({ t: 'bye' });
    for (const peer of [...this.inc.keys()]) this.closeIn(peer);
    if (this.announce) clearInterval(this.announce);
    this.announce = null;
    this.timers.forEach((t) => clearTimeout(t));
    this.timers.clear();
    this.waiting.clear();
    this.tries.clear();
    this.asked.clear();
    this.active = false;
    this.d.publish({ ...EMPTY_VIEW });
  }

  /** Turns this phone's camera on (never the microphone). */
  async start(facing: Facing = this.d.view().facing): Promise<boolean> {
    const v = this.d.view();
    if (v.on || v.starting || !this.active) return v.on;
    this.d.publish({ starting: true, error: null });
    let stream: MediaStream;
    try {
      stream = await this.d.getMedia(cameraConstraints(facing));
    } catch (e) {
      this.d.publish({ starting: false, error: cameraError(e) });
      return false;
    }
    // Only pictures leave this phone, whatever the device handed back.
    stream.getAudioTracks().forEach((t) => {
      t.stop();
      stream.removeTrack(t);
    });
    if (!this.active) {
      stream.getTracks().forEach((t) => t.stop());
      return false;
    }
    this.d.publish({ on: true, starting: false, local: stream, facing, viewers: [] });
    this.say({ t: 'on', n: this.d.name() });
    return true;
  }

  /** Turns the camera off: the light goes out, viewers are told. */
  stop(): void {
    const v = this.d.view();
    v.local?.getTracks().forEach((t) => t.stop());
    for (const peer of [...this.out.keys()]) this.closeOut(peer);
    if (v.on) this.say({ t: 'off' });
    this.d.publish({ on: false, starting: false, local: null, viewers: [] });
  }

  /** Front camera to back and back: the new picture replaces the old one on every connection. */
  async flip(): Promise<void> {
    const v = this.d.view();
    if (!v.on || !v.local) return;
    const facing: Facing = v.facing === 'user' ? 'environment' : 'user';
    let next: MediaStream;
    try {
      next = await this.d.getMedia(cameraConstraints(facing));
    } catch {
      this.d.publish({ error: 'This device has no other camera to switch to.' });
      return;
    }
    next.getAudioTracks().forEach((t) => {
      t.stop();
      next.removeTrack(t);
    });
    const track = next.getVideoTracks()[0];
    if (!track || !this.d.view().on) {
      next.getTracks().forEach((t) => t.stop());
      return;
    }
    for (const link of this.out.values()) {
      for (const s of link.pc.getSenders()) {
        if (s.track?.kind === 'video' || !s.track) void s.replaceTrack(track).catch(() => undefined);
      }
    }
    v.local.getTracks().forEach((t) => t.stop());
    this.d.publish({ local: next, facing, error: null });
  }

  /** One message from someone else in the room. */
  handle(raw: unknown): void {
    if (!this.active) return;
    const m = cleanCam(raw);
    if (!m || m.f === this.me || (m.to && m.to !== this.me)) return;
    switch (m.t) {
      case 'who':
        if (this.d.view().on) this.say({ t: 'on', to: m.f, n: this.d.name() });
        break;
      case 'on':
        this.seen(m.f, m.n);
        break;
      case 'want':
        void this.send(m.f, m.n ?? 'Someone');
        break;
      case 'offer':
        void this.accept(m.f, m.sdp!, m.n);
        break;
      case 'answer':
        void this.answered(m.f, m.sdp!);
        break;
      case 'ice':
        this.candidate(m.k === 'o' ? this.inc.get(m.f) : this.out.get(m.f), m.f, m.c!);
        break;
      case 'off':
        this.closeIn(m.f);
        break;
      case 'bye':
        this.closeIn(m.f);
        this.closeOut(m.f);
        break;
    }
  }

  // ---- as a viewer

  /** Someone's camera is on: ask for their picture, unless it is already coming. */
  private seen(peer: string, name?: string): void {
    const have = this.inc.get(peer);
    const tile = this.d.view().tiles.find((t) => t.peer === peer);
    if (have && have.pc.connectionState !== 'failed' && have.pc.connectionState !== 'closed') {
      if (name && tile && tile.name !== name) this.tile(peer, { name });
      return;
    }
    if (!tile && this.d.view().tiles.length >= MAX_PEERS) return;
    this.tile(peer, { name: name || tile?.name || 'Someone', state: 'connecting' });
    // A "who" answer and a repeat can land together: one ask is enough while it is answered.
    if (!have && Date.now() - (this.asked.get(peer) ?? 0) < ASK_AGAIN_MS) return;
    this.want(peer);
  }

  private want(peer: string): void {
    this.asked.set(peer, Date.now());
    this.say({ t: 'want', to: peer, n: this.d.name() });
  }

  private async accept(peer: string, sdp: string, name?: string): Promise<void> {
    if (!this.inc.has(peer) && this.inc.size >= MAX_PEERS) return;
    const early = this.waiting.get(peer) ?? [];
    this.closeIn(peer, true);
    let pc: RTCPeerConnection;
    try {
      pc = this.d.makePc({ iceServers: this.ice });
    } catch {
      return;
    }
    const link: Link = { pc, name: name || this.d.view().tiles.find((t) => t.peer === peer)?.name || 'Someone', made: Date.now(), early };
    this.inc.set(peer, link);
    this.tile(peer, { name: link.name, state: 'connecting' });
    pc.ontrack = (e) => {
      if (this.inc.get(peer) !== link) return;
      // Pictures only: a stray audio track is never played.
      if (e.track.kind !== 'video') return;
      this.tile(peer, { stream: e.streams[0] ?? new MediaStream([e.track]), state: 'live' });
    };
    pc.onicecandidate = (e) => {
      if (e.candidate) this.say({ t: 'ice', to: peer, k: 'i', c: e.candidate.toJSON() });
    };
    pc.onconnectionstatechange = () => {
      if (this.inc.get(peer) !== link) return;
      const s = pc.connectionState;
      if (s === 'connected') {
        this.tries.delete(peer);
        this.tile(peer, { state: 'live' });
      } else if (s === 'failed') {
        this.closeIn(peer, true);
        this.tile(peer, { state: 'lost', stream: null });
        this.retry(peer);
      }
    };
    try {
      await pc.setRemoteDescription({ type: 'offer', sdp });
      this.flush(link);
      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);
      if (this.inc.get(peer) !== link) return;
      this.say({ t: 'answer', to: peer, sdp: pc.localDescription?.sdp ?? answer.sdp ?? '' });
    } catch {
      if (this.inc.get(peer) === link) {
        this.closeIn(peer, true);
        this.tile(peer, { state: 'lost' });
        this.retry(peer);
      }
    }
  }

  private retry(peer: string): void {
    const n = (this.tries.get(peer) ?? 0) + 1;
    this.tries.set(peer, n);
    if (n > RETRIES) return;
    const t = setTimeout(() => {
      this.timers.delete(t);
      if (this.active && !this.inc.has(peer) && this.d.view().tiles.some((x) => x.peer === peer)) this.want(peer);
    }, RETRY_MS * n);
    this.timers.add(t);
  }

  private closeIn(peer: string, keepTile = false): void {
    const link = this.inc.get(peer);
    this.inc.delete(peer);
    this.waiting.delete(peer);
    try {
      link?.pc.close();
    } catch {
      /* closed */
    }
    if (!keepTile) {
      this.tries.delete(peer);
      this.asked.delete(peer);
      const tiles = this.d.view().tiles;
      if (tiles.some((t) => t.peer === peer)) this.d.publish({ tiles: tiles.filter((t) => t.peer !== peer) });
    }
  }

  private tile(peer: string, patch: Partial<CamTile>): void {
    const tiles = this.d.view().tiles;
    const at = tiles.findIndex((t) => t.peer === peer);
    if (at < 0) {
      this.d.publish({ tiles: [...tiles, { peer, name: 'Someone', stream: null, state: 'connecting', ...patch }] });
    } else {
      const next = tiles.slice();
      next[at] = { ...tiles[at], ...patch };
      this.d.publish({ tiles: next });
    }
  }

  // ---- as a camera

  /** Someone asked for my picture: one send-only connection to them. */
  private async send(peer: string, name: string): Promise<void> {
    const v = this.d.view();
    if (!v.on || !v.local) {
      this.say({ t: 'off', to: peer });
      return;
    }
    const old = this.out.get(peer);
    if (!old && this.out.size >= MAX_PEERS) return;
    // The same ask twice in a moment: the connection just made answers it.
    if (old && Date.now() - old.made < ASK_AGAIN_MS && old.pc.connectionState !== 'failed') return;
    this.closeOut(peer);
    let pc: RTCPeerConnection;
    try {
      pc = this.d.makePc({ iceServers: this.ice });
    } catch {
      return;
    }
    const link: Link = { pc, name, made: Date.now(), early: this.waiting.get(peer) ?? [] };
    this.waiting.delete(peer);
    this.out.set(peer, link);
    for (const track of v.local.getVideoTracks()) {
      try {
        pc.addTransceiver(track, { direction: 'sendonly', streams: [v.local], sendEncodings: [{ maxBitrate: VIDEO_BITRATE, maxFramerate: 24 }] });
      } catch {
        pc.addTrack(track, v.local);
      }
    }
    pc.onicecandidate = (e) => {
      if (e.candidate) this.say({ t: 'ice', to: peer, k: 'o', c: e.candidate.toJSON() });
    };
    pc.onconnectionstatechange = () => {
      if (this.out.get(peer) !== link) return;
      if (pc.connectionState === 'failed' || pc.connectionState === 'closed') this.closeOut(peer);
      else this.viewers();
    };
    try {
      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      if (this.out.get(peer) !== link) return;
      this.say({ t: 'offer', to: peer, n: this.d.name(), sdp: pc.localDescription?.sdp ?? offer.sdp ?? '' });
    } catch {
      this.closeOut(peer);
    }
  }

  private async answered(peer: string, sdp: string): Promise<void> {
    const link = this.out.get(peer);
    if (!link || link.pc.signalingState !== 'have-local-offer') return;
    try {
      await link.pc.setRemoteDescription({ type: 'answer', sdp });
      this.flush(link);
    } catch {
      this.closeOut(peer);
    }
  }

  private closeOut(peer: string): void {
    const link = this.out.get(peer);
    if (!link) return;
    this.out.delete(peer);
    try {
      link.pc.close();
    } catch {
      /* closed */
    }
    this.viewers();
  }

  private viewers(): void {
    const names = [...this.out.values()].filter((l) => l.pc.connectionState === 'connected').map((l) => l.name);
    const now = this.d.view().viewers;
    if (names.length !== now.length || names.some((n, i) => n !== now[i])) this.d.publish({ viewers: names });
  }

  // ---- both

  private candidate(link: Link | undefined, peer: string, c: RTCIceCandidateInit): void {
    if (!link) {
      // Before the connection exists: kept for it (a few, for a little while).
      const list = this.waiting.get(peer) ?? [];
      if (list.length < 30) this.waiting.set(peer, [...list, c]);
      return;
    }
    if (!link.pc.remoteDescription) {
      if (link.early.length < 30) link.early.push(c);
      return;
    }
    void link.pc.addIceCandidate(c).catch(() => undefined);
  }

  private flush(link: Link): void {
    const early = link.early.splice(0);
    for (const c of early) void link.pc.addIceCandidate(c).catch(() => undefined);
  }

  private say(m: Omit<CamMsg, 'f'>): boolean {
    return this.d.send({ ...m, f: this.me });
  }
}
