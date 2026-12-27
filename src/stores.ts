import { createContext, useContext, useSyncExternalStore } from 'react';
import type { MusicService } from './music/service.ts';
import type { Album, Artist, Song } from './music/types.ts';
import { createPicksStore, type PicksStore } from './picks/picksStore.ts';
import { createRouter, type Router } from './router.ts';
import { createSearchStore, type SearchStore } from './search/searchStore.ts';
import { createStore, type ReadableStore } from './store.ts';

export interface Announcement {
  text: string;
}

/** Everything the screens share. */
export interface Stores {
  service: MusicService;
  router: Router;
  picks: PicksStore;
  search: SearchStore;
  /** Spoken by screen readers, and not shown. */
  announcement: ReadableStore<Announcement>;
  announce(text: string): void;
  /**
   * What she has opened, by ID. The service can't look up a name from an ID, so
   * without an entry here an artist or album can't be shown.
   */
  opened: { artists: Map<string, Artist>; albums: Map<string, Album> };
  /**
   * What those screens loaded, by the same IDs. Going back draws it at once, so
   * the page is tall enough to return to her place.
   */
  loaded: {
    artistAlbums: Map<string, readonly Album[]>;
    albumSongs: Map<string, readonly Song[]>;
  };
}

export function createStores(service: MusicService): Stores {
  const router = createRouter();
  const announcement = createStore<Announcement>({ text: '' });
  // A new object each time, so that the same words are spoken again.
  const announce = (text: string) => announcement.set({ text });
  return {
    service,
    router,
    announcement,
    announce,
    picks: createPicksStore(service, browserStorage(), announce),
    search: createSearchStore(service, {
      announce,
      onSettle: (term) => router.replace({ screen: 'search', term }),
    }),
    opened: { artists: new Map(), albums: new Map() },
    loaded: { artistAlbums: new Map(), albumSongs: new Map() },
  };
}

/** Even reading `localStorage` throws if the browser blocks it. */
function browserStorage(): Storage | undefined {
  try {
    return localStorage;
  } catch {
    return undefined;
  }
}

export const StoresContext = createContext<Stores | undefined>(undefined);

export function useStores(): Stores {
  const stores = useContext(StoresContext);
  if (!stores) throw new Error('useStores needs a StoresContext around it.');
  return stores;
}

export function useStore<T>(store: ReadableStore<T>): T {
  return useSyncExternalStore(store.subscribe, store.get);
}
