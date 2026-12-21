/**
 * VinaX AI projects and sharing — small helpers the views share: the error
 * code of a failed request, a clipboard write that never throws, starting a
 * new chat inside a project, and the query keys.
 */
import { useCallback, useRef, useState } from 'react';
import { AiError } from '../../engine/api';
import { resetChat, useChatStore } from '../../engine/store';
import type { Project } from '../../engine/types';

export const projectKey = (id: string) => ['vinaxai', 'project', id] as const;
export const sharesKey = (conversationId?: string) => ['vinaxai', 'shares', conversationId ?? 'all'] as const;

/** A request that never reached the server (no AiError) is a connection problem. */
export const codeOf = (e: unknown): string => (e instanceof AiError ? e.code : 'network');

/** Copies text; false when the clipboard is not available here. */
export async function copyToClipboard(text: string): Promise<boolean> {
  try {
    if (typeof navigator === 'undefined' || !navigator.clipboard?.writeText) return false;
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

/** "New chat in this project": an empty chat whose first message starts it in the project. */
export function startChatInProject(projectId: string): void {
  resetChat();
  useChatStore.getState().dispatch({ type: 'project', projectId });
}

/** File sizes the short way: 820 B, 14 KB, 2.4 MB. */
export function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/** Starred first, then the most recently changed. */
export function sortProjects(items: readonly Project[]): Project[] {
  return [...items].sort((a, b) => Number(b.starred) - Number(a.starred) || b.updatedAt.localeCompare(a.updatedAt));
}

interface ActionOptions<V, R> {
  mutationFn: (v: V) => Promise<R>;
  onMutate?: (v: V) => unknown;
  onSuccess?: (r: R, v: V) => unknown;
  onError?: (e: unknown, v: V) => unknown;
  onSettled?: () => unknown;
}

/**
 * A one-shot request with its pending state (the shape of react-query's
 * useMutation, without it: its mutation code would land in the app's
 * first-load chunk, which holds all of react-query).
 */
export function useAction<V = void, R = unknown>(o: ActionOptions<V, R>): { mutate: (v: V) => void; isPending: boolean; variables: V | undefined } {
  const [state, setState] = useState<{ pending: boolean; variables?: V }>({ pending: false });
  const opts = useRef(o);
  opts.current = o;
  const mutate = useCallback((v: V) => {
    setState({ pending: true, variables: v });
    void (async () => {
      try {
        await opts.current.onMutate?.(v);
        const r = await opts.current.mutationFn(v);
        await opts.current.onSuccess?.(r, v);
      } catch (e) {
        opts.current.onError?.(e, v);
      } finally {
        opts.current.onSettled?.();
        setState({ pending: false, variables: v });
      }
    })();
  }, []);
  return { mutate, isPending: state.pending, variables: state.variables };
}
