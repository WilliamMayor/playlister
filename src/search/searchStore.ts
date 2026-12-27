import type { MusicFailure } from '../music/errors.ts';
import type { MusicService } from '../music/service.ts';
import type { SearchResults } from '../music/types.ts';
import { createStore, type ReadableStore } from '../store.ts';
import { failureFrom } from '../ui/failureWords.ts';
import { count } from '../ui/words.ts';

const TYPING_PAUSE_MS = 400;
/** Before each retry of a refused search. After the last, it is up to her. */
const RETRY_SECONDS = [30, 120, 300];

export type SearchFilter = 'all' | 'artists' | 'albums' | 'songs';

export type SearchProblem =
  | { kind: 'failed'; failure: MusicFailure }
  /** Apple refused. It will be tried again after about this long. */
  | { kind: 'waiting'; seconds: number }
  /** Apple refused every retry. */
  | { kind: 'stopped' };

export interface SearchState {
  /** What is in the box. */
  term: string;
  /** The last words she stopped typing at, without spaces around them. */
  settledTerm: string;
  filter: SearchFilter;
  /** May be from an earlier search than `settledTerm`. */
  results: { term: string; found: SearchResults } | undefined;
  searching: boolean;
  problem: SearchProblem | undefined;
}

export interface SearchStore extends ReadableStore<SearchState> {
  type(term: string): void;
  /** Searches without waiting for the typing pause. */
  submit(): void;
  tryAgain(): void;
  setFilter(filter: SearchFilter): void;
  /** The search screen has opened, with the words in its address. */
  enter(term: string): void;
  leave(): void;
  /** Whether the tab can be seen. */
  setVisible(visible: boolean): void;
}

export function createSearchStore(
  service: Pick<MusicService, 'search'>,
  {
    announce,
    onSettle,
  }: {
    announce: (text: string) => void;
    /** She has stopped typing, so the address can be updated. */
    onSettle: (term: string) => void;
  },
): SearchStore {
  const store = createStore<SearchState>({
    term: '',
    settledTerm: '',
    filter: 'all',
    results: undefined,
    searching: false,
    problem: undefined,
  });
  let request: AbortController | undefined;
  let typingTimer: ReturnType<typeof setTimeout> | undefined;
  let retryTimer: ReturnType<typeof setTimeout> | undefined;
  /** When the next retry is due. Nothing is sent before then. */
  let retryAt: number | undefined;
  let refusals = 0;
  let entered = false;
  let visible = true;

  const update = (changes: Partial<SearchState>) =>
    store.set({ ...store.get(), ...changes });

  function settle() {
    clearTimeout(typingTimer);
    const { term, settledTerm } = store.get();
    const wanted = term.trim();
    if (wanted === settledTerm) return;
    update({ settledTerm: wanted });
    onSettle(wanted);
    search();
  }

  function search() {
    const { settledTerm, results, problem } = store.get();
    request?.abort();
    request = undefined;
    if (!settledTerm) {
      // A wait still holds: clearing the box must not get round it.
      const kept = problem?.kind === 'waiting' ? problem : undefined;
      update({ results: undefined, searching: false, problem: kept });
      return;
    }
    if (retryAt !== undefined) return;
    if (results?.term === settledTerm) {
      update({ searching: false, problem: undefined });
      return;
    }
    void send(settledTerm);
  }

  async function send(term: string) {
    const mine = new AbortController();
    request = mine;
    update({ searching: true, problem: undefined });
    announce('Searching…');
    try {
      const found = await service.search(term, { signal: mine.signal });
      // Checked as well as aborted, in case the reply was already on its way.
      if (request !== mine) return;
      refusals = 0;
      update({ results: { term, found }, searching: false });
      // On another screen it would be out of place.
      if (entered) announce(describe(term, found));
    } catch (error) {
      if (request !== mine) return;
      update({ searching: false, problem: problemFrom(failureFrom(error)) });
    }
  }

  function problemFrom(failure: MusicFailure): SearchProblem {
    if (failure.kind !== 'rate-limited') return { kind: 'failed', failure };
    const wait = RETRY_SECONDS[refusals];
    refusals++;
    if (wait === undefined) return { kind: 'stopped' };
    const seconds = Math.max(wait, failure.retryAfterSeconds ?? 0);
    retryAt = Date.now() + seconds * 1000;
    scheduleRetry();
    return { kind: 'waiting', seconds };
  }

  /** Uses the clock, so time spent on another screen or tab counts. */
  function scheduleRetry() {
    clearTimeout(retryTimer);
    if (retryAt === undefined || !entered || !visible) return;
    const left = retryAt - Date.now();
    if (left > 0) retryTimer = setTimeout(scheduleRetry, left);
    else retry();
  }

  function retry() {
    retryAt = undefined;
    update({ problem: undefined });
    const { term, settledTerm } = store.get();
    if (term.trim() === settledTerm) search();
    else settle();
  }

  return {
    get: store.get,
    subscribe: store.subscribe,

    type(term) {
      update({ term });
      clearTimeout(typingTimer);
      if (term.trim()) typingTimer = setTimeout(settle, TYPING_PAUSE_MS);
      else settle();
    },
    submit() {
      const { term, settledTerm, problem } = store.get();
      if (term.trim() !== settledTerm) settle();
      else if (problem) search();
    },
    tryAgain() {
      search();
    },
    setFilter(filter) {
      update({ filter });
    },
    enter(term) {
      entered = true;
      const { settledTerm } = store.get();
      if (term.trim() === settledTerm) settle();
      else {
        clearTimeout(typingTimer);
        update({ term, settledTerm: term.trim(), filter: 'all' });
        search();
      }
      scheduleRetry();
    },
    leave() {
      entered = false;
      clearTimeout(typingTimer);
      clearTimeout(retryTimer);
    },
    setVisible(next) {
      visible = next;
      scheduleRetry();
    },
  };
}

function describe(term: string, { artists, albums, songs }: SearchResults) {
  if (artists.length + albums.length + songs.length === 0) {
    return `Nothing found for “${term}”`;
  }
  return [
    count(artists.length, 'artist'),
    count(albums.length, 'album'),
    count(songs.length, 'song'),
  ].join(', ');
}
