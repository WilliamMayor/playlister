import { useEffect, useState } from 'react';
import type { MusicFailure } from '../music/errors.ts';
import { failureFrom } from './failureWords.ts';

export interface Loaded<T> {
  /** Neither this nor `failure` is set while loading. */
  data?: T;
  failure?: MusicFailure;
  retry: () => void;
}

/**
 * Loads when shown, and again if `load` changes, so wrap it in useCallback.
 * Remembers the result under `id` in `known`, and doesn't load that again.
 */
export function useLoad<T>(
  load: (signal: AbortSignal) => Promise<T>,
  known: Map<string, T>,
  id: string,
): Loaded<T> {
  const [state, setState] = useState<Omit<Loaded<T>, 'retry'>>(() => recall());
  const [attempt, setAttempt] = useState(0);

  // biome-ignore lint/correctness/useExhaustiveDependencies: a new attempt loads again.
  useEffect(() => {
    const recalled = recall();
    setState(recalled);
    if (recalled.data) return;
    const request = new AbortController();
    const { signal } = request;
    load(signal).then(
      (data) => {
        if (signal.aborted) return;
        known.set(id, data);
        setState({ data });
      },
      (error) => signal.aborted || setState({ failure: failureFrom(error) }),
    );
    return () => request.abort();
  }, [load, known, id, attempt]);

  return { ...state, retry: () => setAttempt((count) => count + 1) };

  function recall(): { data?: T } {
    const data = known.get(id);
    return data ? { data } : {};
  }
}
