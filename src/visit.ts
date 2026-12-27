import { createContext, useContext } from 'react';
import { createMusicService } from './music/createMusicService.ts';
import { createRouter } from './router.ts';
import { createStore, type ReadableStore } from './store.ts';
import { createStores, type Stores } from './stores.ts';

export interface VisitState {
  stores: Stores;
  /**
   * Past the Welcome page. Only `leave` undoes it, so when Apple ends her
   * sign-in she stays where she is and can sign in again there.
   */
  entered: boolean;
}

export interface Visit extends ReadableStore<VisitState> {
  /** False if the build has no Apple token. */
  readonly canSignIn: boolean;
  /** Follows signing out. Picks stay in the browser. */
  leave(): void;
}

/** Decides whether she sees Welcome or the rest of the app. */
export function createVisit(developerToken: string | undefined): Visit {
  const router = createRouter();
  // Only one, because MusicKit should only be set up once.
  const service = createMusicService(developerToken);
  service.onSignInStateChange(() => {
    const { stores, entered } = store.get();
    if (entered || service.getSignInState() !== 'signed-in') return;
    store.set({ stores, entered: true });
  });
  const store = createStore(arrive());

  /** New stores each time, so that nothing loaded outlasts signing out. */
  function arrive(): VisitState {
    const stores = createStores(service, router, (name) =>
      store.get().stores.mix.confirmInterrupted(name),
    );
    // She may still be signed in from before, and then skips Welcome.
    return { stores, entered: service.getSignInState() === 'signed-in' };
  }

  return {
    get: store.get,
    subscribe: store.subscribe,
    canSignIn: Boolean(developerToken),
    leave() {
      store.get().stores.close();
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
