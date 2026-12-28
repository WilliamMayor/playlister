import { createContext, useContext, useSyncExternalStore } from 'react';
import { createMixStore, type MixStore } from './mix/mixStore.ts';
import {
  createReshuffleStore,
  type ReshuffleStore,
} from './mix/reshuffleStore.ts';
import type { MusicService } from './music/service.ts';
import type { Album, Artist, Song } from './music/types.ts';
import { createPicksStore, type PicksStore } from './picks/picksStore.ts';
import { isAppleMobile } from './player/device.ts';
import { createPlayerStore, type PlayerStore } from './player/playerStore.ts';
import type { Router } from './router.ts';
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
  /** The shuffled order, and saving it. */
  mix: MixStore;
  /** Playing the mix. */
  player: PlayerStore;
  /** Making a mix straight from a playlist. */
  reshuffle: ReshuffleStore;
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
  /** Stops everything still running, because other stores will replace these. */
  close(): void;
}

export function createStores(
  service: MusicService,
  router: Router,
  /** A save worked after `close`, so the stores that took over should know. */
  onLateSave: (name: string) => void,
): Stores {
  const announcement = createStore<Announcement>({ text: '' });
  // A new object each time, so that the same words are spoken again.
  const announce = (text: string) => announcement.set({ text });
  const storage = browserStorage();
  const picks = createPicksStore(service, storage, announce);
  const mix = createMixStore(service, picks, {
    storage,
    announce,
    onSaved: () => router.go({ screen: 'saved' }),
    onLateSave,
  });
  const reshuffle = createReshuffleStore(service, picks, mix, {
    announce,
    onReady: () => router.go({ screen: 'shuffle' }),
    // Takes the place of Shuffle, or Back would show the earlier mix there.
    onUndo: () => router.replace({ screen: 'playlists' }),
  });
  const player = createPlayerStore(service, mix, {
    announce,
    isAppleMobile: isAppleMobile(navigator),
    // A hint: some browsers say they are online when they aren't.
    isOnline: () => navigator.onLine,
  });
  // Before any screen hears of the change, so that Shuffle has a mix to draw.
  const followRoute = () => {
    const { screen } = router.get();
    if (screen === 'shuffle') mix.open();
    else mix.close();
    if (screen === 'saved' && !mix.get().failure) mix.dismissNews();
    // The controls aren't on other screens. A save opens Saved by itself, so
    // stopping there would seem like a fault.
    const { mix: current, lastSave } = mix.get();
    const isSaved = screen === 'saved' && lastSave?.songs === current?.songs;
    if (screen !== 'shuffle' && !isSaved) player.pause();
  };
  followRoute();
  const stopFollowing = router.subscribe(followRoute);
  return {
    service,
    router,
    announcement,
    announce,
    picks,
    mix,
    player,
    reshuffle,
    search: createSearchStore(service, {
      announce,
      onSettle: (term) => router.replace({ screen: 'search', term }),
    }),
    opened: { artists: new Map(), albums: new Map() },
    loaded: { artistAlbums: new Map(), albumSongs: new Map() },
    close() {
      stopFollowing();
      player.close();
      mix.stop();
      reshuffle.close();
      picks.stopAddingAll();
    },
  };
}

/** Even reading `localStorage` throws if the browser blocks it. */
export function browserStorage(): Storage | undefined {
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
