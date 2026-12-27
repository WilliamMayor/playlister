import { createStore, type ReadableStore } from './store.ts';

/**
 * Screens live after the # because a static host has no page for any other
 * path, and would answer a reload with a 404.
 */
export type Route =
  | { screen: 'search'; term: string }
  | { screen: 'artist' | 'album'; id: string }
  | { screen: 'welcome' | 'picks' | 'playlists' | 'shuffle' | 'saved' };

export function parseHash(hash: string): Route {
  const [, screen, rest = ''] = /^#([^/]*)(?:\/(.*))?$/s.exec(hash) ?? [];
  switch (screen) {
    case 'welcome':
    case 'picks':
    case 'playlists':
    case 'shuffle':
    case 'saved':
      return { screen };
    case 'artist':
    case 'album': {
      const id = decode(rest);
      if (id) return { screen, id };
      break;
    }
    case 'search':
      return { screen, term: decode(rest) ?? rest };
  }
  return { screen: 'search', term: '' };
}

/** Undefined if it isn't valid, such as "100%". */
function decode(text: string): string | undefined {
  try {
    return decodeURIComponent(text);
  } catch {
    return undefined;
  }
}

export function hashFor(route: Route): string {
  switch (route.screen) {
    case 'search':
      return route.term
        ? `#search/${encodeURIComponent(route.term)}`
        : '#search';
    case 'artist':
    case 'album':
      return `#${route.screen}/${encodeURIComponent(route.id)}`;
    default:
      return `#${route.screen}`;
  }
}

export interface Router extends ReadableStore<Route> {
  go(route: Route): void;
  /** Changes the address without adding a step for the Back button. */
  replace(route: Route): void;
  /** Where this step in the history was scrolled to. 0 for a new one. */
  savedScroll(): number;
}

export function createRouter(): Router {
  const store = createStore(parseHash(location.hash));
  const scrolls = new Map<string, number>();
  let step = nameStep();
  // The browser would restore it before React has drawn the screen.
  history.scrollRestoration = 'manual';

  /** Marks this step in the history, so Back can be told from a new visit. */
  function nameStep(): string {
    const state: unknown = history.state;
    if (typeof state === 'string') return state;
    const name = `${Date.now()}-${Math.random()}`;
    history.replaceState(name, '');
    return name;
  }

  addEventListener('hashchange', () => {
    scrolls.set(step, scrollY);
    step = nameStep();
    store.set(parseHash(location.hash));
  });

  return {
    get: store.get,
    subscribe: store.subscribe,
    go(route) {
      location.hash = hashFor(route);
    },
    replace(route) {
      history.replaceState(history.state, '', hashFor(route));
      store.set(route);
    },
    savedScroll: () => scrolls.get(step) ?? 0,
  };
}
