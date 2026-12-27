import { createContext, useContext } from 'react';
import { createMusicService, defaultMode } from './music/createMusicService.ts';
import type { MusicMode, MusicService } from './music/service.ts';
import { createRouter } from './router.ts';
import { createStore, type ReadableStore } from './store.ts';
import { browserStorage, createStores, type Stores } from './stores.ts';

const DEMO_KEY = 'playlister:in-demo';

export interface VisitState {
  /** For the demo or for Apple Music, never both. */
  stores: Stores;
  /**
   * Past the Welcome page. Only `leave` undoes it, so when Apple ends her
   * sign-in she stays where she is and can sign in again there.
   */
  entered: boolean;
}

export interface Visit extends ReadableStore<VisitState> {
  /** False if the build has no Apple token, which leaves only the demo. */
  readonly canSignIn: boolean;
  tryDemo(): void;
  /** Ends the demo, or follows signing out. Picks stay in the browser. */
  leave(): void;
}

/** Decides whether she sees Welcome, the demo or the real thing. */
export function createVisit(developerToken: string | undefined): Visit {
  const storage = browserStorage();
  const router = createRouter();
  const usualMode = defaultMode(developerToken);
  // Kept, because MusicKit should only be set up once.
  const services = new Map<MusicMode, MusicService>();

  const store = createStore(
    isInDemo() ? { stores: open('demo'), entered: true } : arrive(),
  );

  function isInDemo(): boolean {
    try {
      return storage?.getItem(DEMO_KEY) === 'true';
    } catch {
      return false;
    }
  }

  /** Remembered so that a reload doesn't end the demo. */
  function setInDemo(inDemo: boolean) {
    try {
      if (inDemo) storage?.setItem(DEMO_KEY, 'true');
      else storage?.removeItem(DEMO_KEY);
    } catch {
      // Full or blocked. The demo still works until the page closes.
    }
  }

  function getService(mode: MusicMode): MusicService {
    const known = services.get(mode);
    if (known) return known;
    const service = createMusicService(mode, developerToken);
    services.set(mode, service);
    service.onSignInStateChange(() => {
      const { stores, entered } = store.get();
      if (entered || stores.service !== service) return;
      if (service.getSignInState() !== 'signed-in') return;
      store.set({ stores, entered: true });
    });
    return service;
  }

  /** New stores each time: IDs, and what was loaded, belong to one service. */
  function open(mode: MusicMode): Stores {
    return createStores(getService(mode), router, (name) => {
      const { stores } = store.get();
      if (stores.service.mode === mode) stores.mix.confirmInterrupted(name);
    });
  }

  /** She may still be signed in from before, and then skips Welcome. */
  function arrive(): VisitState {
    const stores = open(usualMode);
    const entered =
      usualMode === 'apple' && stores.service.getSignInState() === 'signed-in';
    return { stores, entered };
  }

  return {
    get: store.get,
    subscribe: store.subscribe,
    canSignIn: usualMode === 'apple',
    tryDemo() {
      store.get().stores.close();
      setInDemo(true);
      store.set({ stores: open('demo'), entered: true });
    },
    leave() {
      store.get().stores.close();
      setInDemo(false);
      router.go({ screen: 'welcome' });
      store.set(arrive());
    },
  };
}

export const VisitContext = createContext<Visit | undefined>(undefined);

export function useVisit(): Visit {
  const visit = useContext(VisitContext);
  if (!visit) throw new Error('useVisit needs a VisitContext around it.');
  return visit;
}
