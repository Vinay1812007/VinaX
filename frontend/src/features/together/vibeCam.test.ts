/**
 * 1.37 — the vibe cam: two phones in a room, joined by a fake live line and
 * fake peer connections, find each other's camera, see it, and let go of it;
 * no microphone is ever asked for; strangers' messages are checked.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { cameraConstraints, cameraError, cleanCam, cleanIceServers, EMPTY_VIEW, VibeCam, type CamMsg, type CamView } from './vibeCam';

const tick = () => new Promise((r) => setTimeout(r, 0));
async function settle(n = 12): Promise<void> {
  for (let i = 0; i < n; i += 1) await tick();
}

class FakeTrack {
  stopped = false;
  constructor(readonly kind: 'audio' | 'video') {}
  stop(): void {
    this.stopped = true;
  }
}
class FakeStream {
  constructor(public tracks: FakeTrack[]) {}
  getTracks = () => this.tracks;
  getAudioTracks = () => this.tracks.filter((t) => t.kind === 'audio');
  getVideoTracks = () => this.tracks.filter((t) => t.kind === 'video');
  removeTrack = (t: FakeTrack) => {
    this.tracks = this.tracks.filter((x) => x !== t);
  };
}

const pcs: FakePc[] = [];
class FakePc {
  connectionState: RTCPeerConnectionState = 'new';
  signalingState: RTCSignalingState = 'stable';
  localDescription: RTCSessionDescriptionInit | null = null;
  remoteDescription: RTCSessionDescriptionInit | null = null;
  ontrack: ((e: { track: { kind: string }; streams: unknown[] }) => void) | null = null;
  onicecandidate: ((e: { candidate: { toJSON(): RTCIceCandidateInit } | null }) => void) | null = null;
  onconnectionstatechange: (() => void) | null = null;
  sent: Array<{ track: FakeTrack; init?: RTCRtpTransceiverInit }> = [];
  added: RTCIceCandidateInit[] = [];
  constructor(readonly config: RTCConfiguration) {
    pcs.push(this);
  }
  addTransceiver(track: FakeTrack, init?: RTCRtpTransceiverInit): void {
    this.sent.push({ track, init });
  }
  addTrack(track: FakeTrack): void {
    this.sent.push({ track });
  }
  getSenders() {
    return this.sent.map((s) => ({ track: s.track, replaceTrack: async (t: FakeTrack) => { s.track = t; } }));
  }
  async createOffer() {
    return { type: 'offer' as const, sdp: 'v=0\r\no=offer' };
  }
  async createAnswer() {
    return { type: 'answer' as const, sdp: 'v=0\r\no=answer' };
  }
  async setLocalDescription(d: RTCSessionDescriptionInit) {
    this.localDescription = d;
    this.signalingState = d.type === 'offer' ? 'have-local-offer' : 'stable';
    setTimeout(() => this.onicecandidate?.({ candidate: { toJSON: () => ({ candidate: `candidate:${d.type}`, sdpMid: '0', sdpMLineIndex: 0 }) } }), 0);
  }
  async setRemoteDescription(d: RTCSessionDescriptionInit) {
    this.remoteDescription = d;
    if (d.type === 'offer') setTimeout(() => this.ontrack?.({ track: { kind: 'video' }, streams: [{ id: 'remote' }] }), 0);
    else this.signalingState = 'stable';
  }
  async addIceCandidate(c: RTCIceCandidateInit) {
    this.added.push(c);
  }
  close(): void {
    this.connectionState = 'closed';
  }
}
/** Every connection that both sides have described is up. */
function connectAll(): void {
  for (const pc of pcs) {
    if (pc.connectionState !== 'closed' && pc.localDescription && pc.remoteDescription) {
      pc.connectionState = 'connected';
      pc.onconnectionstatechange?.();
    }
  }
}

interface Phone {
  cam: VibeCam;
  view: () => CamView;
  said: CamMsg[];
  asked: MediaStreamConstraints[];
  streams: FakeStream[];
}

/** Two (or more) phones on one live line: what one says reaches the others. */
function room(names: string[]): Phone[] {
  const phones: Phone[] = [];
  names.forEach((name, i) => {
    let view: CamView = { ...EMPTY_VIEW };
    const said: CamMsg[] = [];
    const asked: MediaStreamConstraints[] = [];
    const streams: FakeStream[] = [];
    const cam = new VibeCam(
      {
        send: (m) => {
          said.push(m);
          // Not back to the sender (the line is joined with self: false).
          setTimeout(() => phones.forEach((p) => p !== phone && p.cam.handle(JSON.parse(JSON.stringify(m)))), 0);
          return true;
        },
        makePc: (c) => new FakePc(c) as unknown as RTCPeerConnection,
        getMedia: async (c) => {
          asked.push(c);
          const s = new FakeStream([new FakeTrack('video'), new FakeTrack('audio')]);
          streams.push(s);
          return s as unknown as MediaStream;
        },
        name: () => name,
        publish: (v) => {
          view = { ...view, ...v };
        },
        view: () => view,
      },
      `phone${i}abcdefg`,
    );
    const phone: Phone = { cam, view: () => view, said, asked, streams };
    phones.push(phone);
  });
  return phones;
}

let open: Phone[] = [];
afterEach(() => {
  open.forEach((p) => p.cam.leave());
  open = [];
  pcs.length = 0;
});

describe('the vibe cam between two phones', () => {
  it('a camera already on is found by someone who opens the room, and seen', async () => {
    const [asha, ravi] = (open = room(['Asha', 'Ravi']));
    asha.cam.enter();
    expect(await asha.cam.start()).toBe(true);
    ravi.cam.enter();
    await settle();
    connectAll();
    await settle();

    expect(ravi.view().tiles).toEqual([{ peer: asha.cam.me, name: 'Asha', stream: { id: 'remote' }, state: 'live' }]);
    expect(asha.view().viewers).toEqual(['Ravi']);
    // Only video leaves Asha's phone: one send-only video transceiver, capped.
    const out = pcs.find((p) => p.sent.length)!;
    expect(out.sent.map((s) => s.track.kind)).toEqual(['video']);
    expect(out.sent[0].init?.direction).toBe('sendonly');
    expect(out.sent[0].init?.sendEncodings?.[0].maxBitrate).toBeLessThanOrEqual(500_000);
    // Each side received the other's way in.
    expect(pcs.every((p) => p.added.length === 1)).toBe(true);
  });

  it('never asks for the microphone, and drops any audio a device hands back', async () => {
    const [asha] = (open = room(['Asha']));
    asha.cam.enter();
    await asha.cam.start();
    expect(asha.asked[0].audio).toBe(false);
    expect(cameraConstraints('environment').audio).toBe(false);
    const s = asha.streams[0];
    expect(s.getAudioTracks()).toEqual([]);
    expect(s.getVideoTracks()).toHaveLength(1);
  });

  it('a camera turned on later reaches everyone already in the room; turned off, it disappears', async () => {
    const [asha, ravi, meera] = (open = room(['Asha', 'Ravi', 'Meera']));
    [asha, ravi, meera].forEach((p) => p.cam.enter());
    await settle();
    expect(ravi.view().tiles).toEqual([]);

    await ravi.cam.start();
    await settle();
    connectAll();
    await settle();
    expect(asha.view().tiles.map((t) => [t.name, t.state])).toEqual([['Ravi', 'live']]);
    expect(meera.view().tiles.map((t) => [t.name, t.state])).toEqual([['Ravi', 'live']]);
    expect([...ravi.view().viewers].sort()).toEqual(['Asha', 'Meera']);

    ravi.cam.stop();
    await settle();
    expect(asha.view().tiles).toEqual([]);
    expect(meera.view().tiles).toEqual([]);
    expect(ravi.view().viewers).toEqual([]);
    expect(ravi.streams[0].tracks.every((t) => t.stopped)).toBe(true);
    expect(pcs.every((p) => p.connectionState === 'closed')).toBe(true);
  });

  it('a viewer who leaves the room page is let go of by the camera', async () => {
    const [asha, ravi] = (open = room(['Asha', 'Ravi']));
    asha.cam.enter();
    ravi.cam.enter();
    await asha.cam.start();
    await settle();
    connectAll();
    await settle();
    expect(asha.view().viewers).toEqual(['Ravi']);
    ravi.cam.leave();
    await settle();
    expect(asha.view().viewers).toEqual([]);
    expect(asha.view().on).toBe(true);
  });

  it('two asks in a moment make one connection, not two', async () => {
    const [asha, ravi] = (open = room(['Asha', 'Ravi']));
    asha.cam.enter();
    await asha.cam.start();
    ravi.cam.enter();
    // Asha's regular "on" lands together with her answer to Ravi's "who".
    ravi.cam.handle({ t: 'on', f: asha.cam.me, n: 'Asha' });
    ravi.cam.handle({ t: 'on', f: asha.cam.me, n: 'Asha' });
    await settle();
    expect(ravi.said.filter((m) => m.t === 'want')).toHaveLength(1);
    expect(pcs.filter((p) => p.sent.length)).toHaveLength(1);
  });

  it('ignores what is said to someone else, by itself, or by a closed page', async () => {
    const [asha] = (open = room(['Asha']));
    asha.cam.handle({ t: 'on', f: 'strangerabc1', n: 'X' });
    expect(asha.view().tiles).toEqual([]); // not entered yet
    asha.cam.enter();
    asha.cam.handle({ t: 'want', f: 'strangerabc1', to: 'someoneelse1' });
    asha.cam.handle({ t: 'on', f: asha.cam.me, n: 'me' });
    await settle();
    expect(pcs).toHaveLength(0);
    expect(asha.view().tiles).toEqual([]);
    // Asked for a picture while the camera is off: says so, makes nothing.
    asha.cam.handle({ t: 'want', f: 'strangerabc1', to: asha.cam.me });
    await settle();
    expect(pcs).toHaveLength(0);
    expect(asha.said[asha.said.length - 1]).toMatchObject({ t: 'off', to: 'strangerabc1' });
  });
});

describe('vibe cam messages', () => {
  it('cleanCam keeps only well-formed messages', () => {
    expect(cleanCam({ t: 'who', f: 'abcdefgh' })).toEqual({ t: 'who', f: 'abcdefgh' });
    expect(cleanCam({ t: 'on', f: 'abcdefgh', n: '  Asha  ' })).toEqual({ t: 'on', f: 'abcdefgh', n: 'Asha' });
    expect(cleanCam({ t: 'nope', f: 'abcdefgh' })).toBeNull();
    expect(cleanCam({ t: 'who', f: 'BAD ID' })).toBeNull();
    expect(cleanCam({ t: 'who', f: 'abcdefgh', to: '<x>' })).toBeNull();
    expect(cleanCam({ t: 'want', f: 'abcdefgh' })).toBeNull();
    expect(cleanCam({ t: 'offer', f: 'abcdefgh', to: 'ijklmnop', sdp: 'nope' })).toBeNull();
    expect(cleanCam({ t: 'offer', f: 'abcdefgh', to: 'ijklmnop', sdp: `v=0${'x'.repeat(20_000)}` })).toBeNull();
    expect(cleanCam({ t: 'offer', f: 'abcdefgh', to: 'ijklmnop', sdp: 'v=0\r\n' })).toMatchObject({ t: 'offer', sdp: 'v=0\r\n' });
    expect(cleanCam({ t: 'ice', f: 'abcdefgh', to: 'ijklmnop', k: 'o', c: { candidate: 'candidate:1', sdpMid: '0', sdpMLineIndex: 0, extra: 1 } })).toEqual({
      t: 'ice', f: 'abcdefgh', to: 'ijklmnop', k: 'o', c: { candidate: 'candidate:1', sdpMid: '0', sdpMLineIndex: 0 },
    });
    expect(cleanCam({ t: 'ice', f: 'abcdefgh', to: 'ijklmnop', k: 'x', c: { candidate: 'c' } })).toBeNull();
    expect(cleanCam(null)).toBeNull();
    expect(cleanCam('who')).toBeNull();
  });

  it('cleanIceServers keeps stun and turn addresses only', () => {
    expect(cleanIceServers([{ urls: 'stun:a.example:3478' }, { urls: ['turn:b.example:3478', 'http://x'], username: 'u', credential: 'c' }, null])).toEqual([
      { urls: ['stun:a.example:3478'] },
      { urls: ['turn:b.example:3478'], username: 'u', credential: 'c' },
    ]);
    expect(cleanIceServers([{ urls: 'http://x' }])).toBeNull();
    expect(cleanIceServers('x')).toBeNull();
  });

  it('says plainly why a camera would not start', () => {
    expect(cameraError({ name: 'NotAllowedError' })).toMatch(/refused/);
    expect(cameraError({ name: 'NotFoundError' })).toMatch(/No camera/);
    expect(cameraError({ name: 'NotReadableError' })).toMatch(/busy/);
    expect(cameraError(new Error('x'))).toBe('The camera could not start.');
  });
});
