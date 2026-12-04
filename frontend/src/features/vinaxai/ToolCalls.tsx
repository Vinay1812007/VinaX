/**
 * VinaX AI — the connector tool calls a reply made, above its text the way
 * Claude shows its tool use: one row per call ("Searched VinaX Music ·
 * search_songs", a spinner while it runs, a tick or a cross when it ends),
 * each opening to the input it sent and the answer it got back.
 */
import { useState, type ReactNode } from 'react';
import { CheckIcon, ChevronDownSmallIcon, CloseIcon, PlugIcon, SkillIcon } from './icons';
import type { ToolCall } from './types';

/** "Searching VinaX Music" / "Searched VinaX Music" style line for a call. */
export function toolLine(call: ToolCall): string {
  const verb = (base: string, done: string) => (call.status === 'calling' ? base : done);
  // A skill the reply followed (skills.ts), listed like Claude lists the SKILL.md it read.
  if (call.connector === 'skills') return `${verb('Using', 'Used')} the ${call.connectorName} skill`;
  const n = call.name.toLowerCase();
  if (/search|lookup|find|query/.test(n)) return `${verb('Searching', 'Searched')} ${call.connectorName}`;
  if (/read|fetch|get|open/.test(n)) return `${verb('Reading from', 'Read from')} ${call.connectorName}`;
  if (/play|pause|resume|next|previous|skip/.test(n)) return `${verb('Asking', 'Asked')} ${call.connectorName} to ${call.name.replace(/_/g, ' ')}`;
  return `${verb('Using', 'Used')} ${call.connectorName} · ${call.name}`;
}

function Row({ call }: { call: ToolCall }): ReactNode {
  const [open, setOpen] = useState(false);
  const live = call.status === 'calling';
  return (
    <li className={`vx-ai-tool${live ? ' is-live' : ''}${call.status === 'error' ? ' is-error' : ''}`}>
      <button type="button" className="vx-ai-tool-head" aria-expanded={open} onClick={() => setOpen((o) => !o)} disabled={live}>
        <span className="vx-ai-tool-icon" aria-hidden>
          {live ? <span className="vx-ai-tool-spin" /> : call.status === 'error' ? <CloseIcon className="w-3.5 h-3.5" /> : <CheckIcon className="w-3.5 h-3.5" />}
        </span>
        <span className={`vx-ai-tool-line${live ? ' vx-ai-shimmer' : ''}`}>{toolLine(call)}{live ? '…' : ''}</span>
        {!live && call.ms > 0 && <span className="vx-ai-tool-ms">{call.ms < 1000 ? `${call.ms} ms` : `${(call.ms / 1000).toFixed(1)} s`}</span>}
        {!live && <ChevronDownSmallIcon className="vx-ai-tool-chev w-4 h-4" />}
      </button>
      {open && !live && (
        <div className="vx-ai-tool-body">
          <div className="vx-ai-tool-k">{call.name}</div>
          {call.input && call.input !== '{}' && <pre className="vx-ai-tool-pre"><code>{call.input}</code></pre>}
          <div className="vx-ai-tool-k">{call.status === 'error' ? 'Problem' : 'Answer'}</div>
          <pre className="vx-ai-tool-pre"><code>{call.output || '(nothing)'}</code></pre>
        </div>
      )}
    </li>
  );
}

export function ToolCalls({ calls }: { calls: ToolCall[] }): ReactNode {
  if (!calls.length) return null;
  const running = calls.filter((c) => c.status === 'calling').length;
  const skills = calls.filter((c) => c.connector === 'skills').length;
  const tools = calls.length - skills;
  const heading = [skills ? (skills === 1 ? 'Skill' : `${skills} skills`) : '', tools ? (tools === 1 ? '1 tool call' : `${tools} tool calls`) : ''].filter(Boolean).join(' · ');
  return (
    <section className="vx-ai-tools" aria-label={`Tool calls${running ? ', some still running' : ''}`}>
      <h3 className="vx-ai-tools-h">{tools ? <PlugIcon className="w-3.5 h-3.5" /> : <SkillIcon className="w-3.5 h-3.5" />} {heading}</h3>
      <ul>
        {calls.map((c) => <Row key={c.id} call={c} />)}
      </ul>
    </section>
  );
}
