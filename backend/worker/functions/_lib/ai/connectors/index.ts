/**
 * VinaX AI — connectors (README.md (VinaX AI) "Connectors"): the built-in
 * ones (VinaX Music, the Web), the listener's own MCP servers, and the
 * tool loop that lets a reply call them.
 *
 *   builtin.ts   the two built-in connectors and their tools
 *   store.ts     the listener's connectors (ai_connectors) and their tool lists
 *   mcp.ts       the MCP client (Streamable HTTP)
 *   secret.ts    a connector's key, sealed at rest
 *   urlGuard.ts  which addresses the server may call
 *   toolLoop.ts  the reply loop: ask, call tools, ask again
 */
export * from './types';
export * from './builtin';
export * from './store';
export * from './mcp';
export * from './secret';
export * from './urlGuard';
export * from './toolLoop';

import type { AuthEnv } from '../../googleAuth';
import type { DbEnv } from '../../db';
import type { AiEnv } from '../types';
import { BUILTIN_IDS, builtinConnectors, type BuiltinSettings } from './builtin';
import { activeCustomConnectors } from './store';
import type { ActiveConnector } from './types';

export interface ConnectorSettings extends BuiltinSettings {
  /** Connectors at all. */
  enabled: boolean;
  /** Listeners may add their own MCP servers. */
  custom: boolean;
  maxPerAccount: number;
}

export const DEFAULT_CONNECTOR_SETTINGS: ConnectorSettings = Object.freeze({ enabled: true, custom: true, maxPerAccount: 10, music: true, web: true });

export function sanitizeConnectorSettings(raw: unknown): ConnectorSettings {
  const v = raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  const n = Number(v.maxPerAccount);
  return {
    enabled: v.enabled !== false,
    custom: v.custom !== false,
    maxPerAccount: Number.isFinite(n) && n >= 0 ? Math.min(50, Math.round(n)) : DEFAULT_CONNECTOR_SETTINGS.maxPerAccount,
    music: v.music !== false,
    web: v.web !== false,
  };
}

/** The ids a chat request may name: at most 20, built-in names or uuids, once each. */
export function cleanConnectorIds(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const out: string[] = [];
  for (const v of raw) {
    if (typeof v !== 'string') continue;
    const id = v.trim();
    if (!(BUILTIN_IDS.includes(id) || /^[0-9a-f-]{36}$/i.test(id)) || out.includes(id)) continue;
    out.push(id);
    if (out.length >= 20) break;
  }
  return out;
}

/** The connectors a reply may use: the built-in ones named, then the listener's own, tools and all. */
export async function activeConnectors(env: AiEnv & DbEnv & AuthEnv, accountId: string, ids: readonly string[], s: ConnectorSettings, opts: { fetcher?: typeof fetch; now?: number } = {}): Promise<ActiveConnector[]> {
  if (!s.enabled || !ids.length) return [];
  const builtin = builtinConnectors(env, s).filter((c) => ids.includes(c.id));
  const taken = new Set(builtin.map((c) => c.slug));
  const custom = s.custom ? await activeCustomConnectors(env, accountId, ids.filter((id) => !BUILTIN_IDS.includes(id)), taken, opts) : [];
  return [...builtin, ...custom];
}
