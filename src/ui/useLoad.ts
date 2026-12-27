import { useEffect, useState } from 'react';
import type { MusicFailure } from '../music/errors.ts';
import { failureFrom } from './failureWords.ts';

export interface Loaded<T> {
  /** Neither this nor `failure` is set while loading. */
  data?: T;
  failure?: MusicFailure;
  retry: () => void;
}

/** Loads when shown, and again if `load` changes, so wrap it in useCallback. */
export function useLoad<T>(
  load: (signal: AbortSignal) => Promise<T>,
): Loaded<T> {
  const [state, setState] = useState<Omit<Loaded<T>, 'retry'>>({});
  const [attempt, setAttempt] = useState(0);

  // biome-ignore lint/correctness/useExhaustiveDependencies: a new attempt loads again.
  useEffect(() => {
    const request = new AbortController();
    const { signal } = request;
    setState({});
    load(signal).then(
      (data) => signal.aborted || setState({ data }),
      (error) => signal.aborted || setState({ failure: failureFrom(error) }),
    );
    return () => request.abort();
  }, [load, attempt]);

  return { ...state, retry: () => setAttempt((count) => count + 1) };
}
