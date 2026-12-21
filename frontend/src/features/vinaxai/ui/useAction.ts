/**
 * VinaX AI — a one-shot request with its pending and error state, the shape
 * of react-query's useMutation without it: its mutation code would land in
 * the app's first-load chunk, which holds all of react-query
 * (README.md (VinaX AI) "The page").
 */
import { useCallback, useRef, useState } from 'react';

/** `onMutate` may return a context (an optimistic update's undo) that `onError` and `onSuccess` receive. */
export interface ActionOptions<V, R, C = unknown> {
  mutationFn: (v: V) => Promise<R>;
  onMutate?: (v: V) => C | Promise<C>;
  onSuccess?: (r: R, v: V, ctx: C | undefined) => unknown;
  onError?: (e: unknown, v: V, ctx: C | undefined) => unknown;
  onSettled?: () => unknown;
}

/** Callbacks for one call, after the hook's own. */
export interface CallOptions<R> { onSuccess?: (r: R) => unknown; onError?: (e: Error) => unknown }

export interface Action<V, R = unknown> {
  mutate: (v: V, call?: CallOptions<R>) => void;
  isPending: boolean;
  isError: boolean;
  error: Error | null;
  variables: V | undefined;
}

export function useAction<V = void, R = unknown, C = unknown>(o: ActionOptions<V, R, C>): Action<V, R> {
  const [state, setState] = useState<{ pending: boolean; error: Error | null; variables?: V }>({ pending: false, error: null });
  const opts = useRef(o);
  opts.current = o;
  const mutate = useCallback((v: V, call?: CallOptions<R>) => {
    setState({ pending: true, error: null, variables: v });
    void (async () => {
      let error: Error | null = null;
      let ctx: C | undefined;
      try {
        ctx = await opts.current.onMutate?.(v);
        const r = await opts.current.mutationFn(v);
        await opts.current.onSuccess?.(r, v, ctx);
        await call?.onSuccess?.(r);
      } catch (e) {
        error = e instanceof Error ? e : new Error(String(e ?? 'failed'));
        opts.current.onError?.(e, v, ctx);
        call?.onError?.(error);
      } finally {
        opts.current.onSettled?.();
        setState({ pending: false, error, variables: v });
      }
    })();
  }, []);
  return { mutate, isPending: state.pending, isError: state.error != null, error: state.error, variables: state.variables };
}
