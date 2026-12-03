/**
 * VinaX AI — Settings → Connectors, the way Claude's Connectors page works:
 * the built-in connectors (VinaX Music, the Web) with a switch each, the
 * listener's own MCP servers (name, address, tools, a switch, Refresh,
 * Remove), and "Add custom connector" (name, https address, an optional key
 * as a bearer token or a named header). The switches decide what the + menu
 * has on; the servers are kept with the account (GET /api/ai/connectors).
 */
import { useState, type FormEvent, type ReactNode } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from '@/store/toastStore';
import { addConnector, AiError, connectorNotice, CONNECTORS_KEY, deleteConnector, listConnectors, patchConnector, refreshConnector } from './api';
import { ConfirmDialog } from './ConfirmDialog';
import { PlugIcon, RetryIcon, TrashIcon } from './icons';
import { usePrefs } from './prefs';
import type { BuiltinConnector, Connector } from './types';

/** Switch a connector on or off for new messages (prefs.connectors). */
export function toggleConnector(id: string, on: boolean): void {
  const prefs = usePrefs.getState();
  const next = prefs.connectors.filter((c) => c !== id);
  prefs.set({ connectors: on ? [...next, id] : next });
}

function Switch({ on, label, sub, disabled, onToggle }: { on: boolean; label: string; sub?: string; disabled?: boolean; onToggle(): void }): ReactNode {
  return (
    <button type="button" role="switch" aria-checked={on} disabled={disabled} className="vx-ai-setting-switch" onClick={onToggle}>
      <span className="vx-ai-menu-text">
        <span>{label}</span>
        {sub && <span className="vx-ai-opt-sub">{sub}</span>}
      </span>
      <span className={`vx-ai-switch${on ? ' is-on' : ''}`} aria-hidden />
    </button>
  );
}

function BuiltinRow({ c }: { c: BuiltinConnector }): ReactNode {
  const on = usePrefs((p) => p.connectors.includes(c.id));
  return <Switch on={on} label={c.name} sub={`${c.description} Tools: ${c.tools.join(', ')}.`} onToggle={() => toggleConnector(c.id, !on)} />;
}

function CustomRow({ c, onRemove }: { c: Connector; onRemove(): void }): ReactNode {
  const qc = useQueryClient();
  const on = usePrefs((p) => p.connectors.includes(c.id));
  const refresh = () => qc.invalidateQueries({ queryKey: CONNECTORS_KEY });
  const enable = useMutation({ mutationFn: (enabled: boolean) => patchConnector(c.id, { enabled }), onSuccess: refresh, onError: (e) => toast(connectorNotice(e instanceof AiError ? e.code : 'x')) });
  const reload = useMutation({
    mutationFn: () => refreshConnector(c.id),
    onSuccess: (r) => { refresh(); toast(`${r.connector.tools.length === 1 ? '1 tool' : `${r.connector.tools.length} tools`} on ${c.name}`); },
    onError: (e) => toast(connectorNotice(e instanceof AiError ? e.code : 'x', e instanceof AiError ? e.reason : undefined)),
  });
  const host = (() => { try { return new URL(c.url).host; } catch { return c.url; } })();
  return (
    <li className={`vx-ai-conn${c.enabled ? '' : ' is-off'}`}>
      <div className="vx-ai-conn-main">
        <PlugIcon className="w-4 h-4 vx-ai-conn-icon" />
        <div className="vx-ai-conn-text">
          <span className="vx-ai-conn-name">{c.name}</span>
          <span className="vx-ai-conn-sub">{host}{c.hasAuth ? ' · key set' : ''} · {c.tools.length === 1 ? '1 tool' : `${c.tools.length} tools`}{c.tools.length ? `: ${c.tools.slice(0, 4).map((t) => t.name).join(', ')}${c.tools.length > 4 ? '…' : ''}` : ''}</span>
          {c.lastError && <span className="vx-ai-conn-err" role="status">Last problem: {connectorNotice('cannot_connect', c.lastError)}</span>}
        </div>
      </div>
      <div className="vx-ai-conn-row">
        <Switch on={on && c.enabled} disabled={!c.enabled} label="Use in new chats" onToggle={() => toggleConnector(c.id, !on)} />
        <div className="vx-ai-conn-actions">
          <button type="button" className="vx-ai-chip" onClick={() => enable.mutate(!c.enabled)} disabled={enable.isPending}>{c.enabled ? 'Disable' : 'Enable'}</button>
          <button type="button" className="vx-ai-chip" onClick={() => reload.mutate()} disabled={reload.isPending} aria-label={`Refresh the tools of ${c.name}`}><RetryIcon className="w-4 h-4" /> {reload.isPending ? 'Connecting…' : 'Refresh'}</button>
          <button type="button" className="vx-ai-chip vx-ai-settings-danger" onClick={onRemove} aria-label={`Remove ${c.name}`}><TrashIcon className="w-4 h-4" /> Remove</button>
        </div>
      </div>
    </li>
  );
}

/** The Add custom connector form: name, address, an optional key. */
export function AddConnector({ onAdded }: { onAdded(c: Connector): void }): ReactNode {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const [url, setUrl] = useState('');
  const [authKind, setAuthKind] = useState<'none' | 'token' | 'header'>('none');
  const [token, setToken] = useState('');
  const [header, setHeader] = useState('');
  const [value, setValue] = useState('');
  const [error, setError] = useState<string | null>(null);
  const add = useMutation({
    mutationFn: () => addConnector({ ...(name.trim() ? { name: name.trim() } : {}), url: url.trim(), ...(authKind === 'token' && token.trim() ? { auth: { token: token.trim() } } : authKind === 'header' && header.trim() && value.trim() ? { auth: { header: header.trim(), value: value.trim() } } : {}) }),
    onSuccess: (r) => {
      onAdded(r.connector);
      toggleConnector(r.connector.id, true);
      setOpen(false); setName(''); setUrl(''); setToken(''); setHeader(''); setValue(''); setAuthKind('none'); setError(null);
      toast(`${r.connector.name} connected: ${r.connector.tools.length === 1 ? '1 tool' : `${r.connector.tools.length} tools`}`);
    },
    onError: (e) => setError(connectorNotice(e instanceof AiError ? e.code : 'x', e instanceof AiError ? e.reason : undefined)),
  });
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!/^https:\/\/.+/.test(url.trim())) { setError('Enter the server’s https address.'); return; }
    setError(null);
    add.mutate();
  };
  if (!open) {
    return (
      <button type="button" className="vx-ai-chip is-primary vx-ai-conn-add" onClick={() => setOpen(true)}>
        <PlugIcon className="w-4 h-4" /> Add custom connector
      </button>
    );
  }
  return (
    <form className="vx-ai-conn-form" onSubmit={submit} aria-label="Add custom connector">
      <div className="vx-ai-field">
        <label htmlFor="vx-ai-conn-name">Name</label>
        <input id="vx-ai-conn-name" type="text" maxLength={60} value={name} onChange={(e) => setName(e.target.value)} placeholder="My notes" autoComplete="off" />
      </div>
      <div className="vx-ai-field">
        <label htmlFor="vx-ai-conn-url">Remote MCP server URL</label>
        <input id="vx-ai-conn-url" type="url" required inputMode="url" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://example.com/mcp" autoComplete="off" aria-describedby="vx-ai-conn-url-hint" />
        <small id="vx-ai-conn-url-hint">A public https address that speaks MCP (Streamable HTTP). VinaX connects to it and lists its tools before keeping it.</small>
      </div>
      <div className="vx-ai-field">
        <label htmlFor="vx-ai-conn-auth">Authentication</label>
        <select id="vx-ai-conn-auth" value={authKind} onChange={(e) => setAuthKind(e.target.value as typeof authKind)}>
          <option value="none">None</option>
          <option value="token">Bearer token (API key)</option>
          <option value="header">Custom header</option>
        </select>
      </div>
      {authKind === 'token' && (
        <div className="vx-ai-field">
          <label htmlFor="vx-ai-conn-token">Token</label>
          <input id="vx-ai-conn-token" type="password" value={token} onChange={(e) => setToken(e.target.value)} autoComplete="off" aria-describedby="vx-ai-conn-token-hint" />
          <small id="vx-ai-conn-token-hint">Sent as “Authorization: Bearer …”. Stored sealed; never shown again.</small>
        </div>
      )}
      {authKind === 'header' && (
        <div className="vx-ai-conn-two">
          <div className="vx-ai-field">
            <label htmlFor="vx-ai-conn-header">Header name</label>
            <input id="vx-ai-conn-header" type="text" value={header} onChange={(e) => setHeader(e.target.value)} placeholder="X-API-Key" autoComplete="off" />
          </div>
          <div className="vx-ai-field">
            <label htmlFor="vx-ai-conn-value">Value</label>
            <input id="vx-ai-conn-value" type="password" value={value} onChange={(e) => setValue(e.target.value)} autoComplete="off" />
          </div>
        </div>
      )}
      {error && <p className="vx-ai-conn-err" role="alert">{error}</p>}
      <div className="vx-ai-dialog-row">
        <button type="button" className="vx-ai-chip" onClick={() => { setOpen(false); setError(null); }} disabled={add.isPending}>Cancel</button>
        <button type="submit" className="vx-ai-chip is-primary" disabled={add.isPending}>{add.isPending ? 'Connecting…' : 'Add'}</button>
      </div>
    </form>
  );
}

export function ConnectorsSettings(): ReactNode {
  const qc = useQueryClient();
  const list = useQuery({ queryKey: CONNECTORS_KEY, queryFn: listConnectors, staleTime: 30_000 });
  const [toRemove, setToRemove] = useState<Connector | null>(null);
  const remove = useMutation({
    mutationFn: (c: Connector) => deleteConnector(c.id),
    onSuccess: (_r, c) => { toggleConnector(c.id, false); void qc.invalidateQueries({ queryKey: CONNECTORS_KEY }); toast(`${c.name} removed`); },
    onError: (e) => toast(connectorNotice(e instanceof AiError ? e.code : 'x')),
  });
  if (list.isPending) return <p className="vx-ai-settings-note">Loading connectors…</p>;
  if (list.isError || !list.data) return <p className="vx-ai-settings-note">Couldn’t load your connectors right now.</p>;
  const d = list.data;
  if (!d.enabled) return <p className="vx-ai-settings-note">Connectors are switched off right now.</p>;
  return (
    <>
      <p className="vx-ai-settings-note">Connectors give VinaX AI tools: search the catalogue, play music, search the web, or anything your own MCP server offers. Switch one on and it is available in every new message; the + menu in the chat has the same switches.</p>
      {d.builtin.map((c) => <BuiltinRow key={c.id} c={c} />)}
      {d.custom && (
        <>
          <h4 className="vx-ai-conn-h">Your connectors</h4>
          {d.items.length ? (
            <ul className="vx-ai-conn-list">
              {d.items.map((c) => <CustomRow key={c.id} c={c} onRemove={() => setToRemove(c)} />)}
            </ul>
          ) : <p className="vx-ai-settings-note">No connectors of your own yet. Add a remote MCP server below: a notes app, a to-do list, a database, anything that speaks MCP.</p>}
          {d.items.length < d.max && <AddConnector onAdded={() => void qc.invalidateQueries({ queryKey: CONNECTORS_KEY })} />}
        </>
      )}
      {toRemove && (
        <ConfirmDialog
          title={`Remove ${toRemove.name}?`}
          body="VinaX AI will no longer be able to use its tools. Its key is deleted with it."
          confirm="Remove"
          onCancel={() => setToRemove(null)}
          onConfirm={() => { const c = toRemove; setToRemove(null); remove.mutate(c); }}
        />
      )}
    </>
  );
}
