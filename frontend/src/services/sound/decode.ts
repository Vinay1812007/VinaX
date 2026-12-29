import { RATE } from './measure';

/** The sound in an audio file, one channel at RATE samples a second. Decoding runs off the page's thread. */
export async function decodeSound(file: ArrayBuffer): Promise<Float32Array> {
  return (await new OfflineAudioContext(1, 1, RATE).decodeAudioData(file)).getChannelData(0);
}

export const canDecode = (): boolean => typeof OfflineAudioContext !== 'undefined';
