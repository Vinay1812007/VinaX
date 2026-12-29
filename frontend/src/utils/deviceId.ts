import { KEYS } from '@/constants/storage-keys';
import { getLocal, setLocal } from '@/services/storage/local';

/** This device's own random id, made once and kept on it. */
export function deviceId(): string {
  let id = getLocal<string>(KEYS.deviceId, '');
  if (!id) {
    id = globalThis.crypto?.randomUUID?.() ?? `g_${Date.now()}_${Math.random().toString(36).slice(2)}`;
    setLocal(KEYS.deviceId, id);
  }
  return id;
}

/** FNV-1a, 32 bits: even enough to deal devices into 100 places. */
export function fnv1a(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i += 1) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193);
  return h >>> 0;
}
