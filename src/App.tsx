import {
  type ReactNode,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import { savingKey } from './mix/storedMix.ts';
import type { MusicFailure } from './music/errors.ts';
import { storageKey } from './picks/storedPicks.ts';
import { hashFor, type Route } from './router.ts';
import { AlbumScreen } from './screens/AlbumScreen.tsx';
import { ArtistScreen } from './screens/ArtistScreen.tsx';
import { PicksScreen } from './screens/PicksScreen.tsx';
import { PlaylistsScreen } from './screens/PlaylistsScreen.tsx';
import { SavedScreen } from './screens/SavedScreen.tsx';
import { SearchScreen } from './screens/SearchScreen.tsx';
import { ShuffleScreen } from './screens/ShuffleScreen.tsx';
import { WelcomeScreen } from './screens/WelcomeScreen.tsx';
import { StoresContext, useStore, useStores } from './stores.ts';
import { AddFailures } from './ui/AddFailures.tsx';
import { FailureNote } from './ui/FailureNote.tsx';
import { failureFrom } from './ui/failureWords.ts';
import { focusHeading } from './ui/focus.ts';
import { Mark } from './ui/Mark.tsx';
import { ReshuffleAtTop } from './ui/ReshuffleResult.tsx';
import { SaveMessages } from './ui/SaveMessages.tsx';
import { Spoken } from './ui/Spoken.tsx';
import { Toast } from './ui/Toast.tsx';
import { PicksPanel, PicksTray } from './ui/YourPicks.tsx';
import { useVisit, type Visit, VisitContext } from './visit.ts';

export function App({ visit }: { visit: Visit }) {
  const { stores } = useStore(visit);
  return (
    <VisitContext value={visit}>
      <StoresContext value={stores}>
        <Shell />
      </StoresContext>
    </VisitContext>
  );
}

function Shell() {
  const { service, picks } = useStores();
  const visit = useVisit();
  const { entered } = useStore(visit);
  const { items } = useStore(picks).picks;
  const screen = useScreen();
  useOutsideChanges();

  const { route, title } = screen;
  const id = 'id' in route ? route.id : '';
  const screenKey = `${service.mode} ${route.screen} ${id}`;
  useScreenChange(screenKey, title);
  const { signOut, signOutProblem } = useSignOut(screenKey);
  const isPicks = route.screen === 'picks';
  const isShuffle = route.screen === 'shuffle';
  const hasPanel =
    entered && !isPicks && !isShuffle && route.screen !== 'saved';
  const hasTray = (hasPanel || isPicks) && items.length > 0;
  const content = (
    <>
      {signOutProblem}
      {entered && <SaveMessages screen={route.screen} />}
      <AddFailures />
      <ReshuffleAtTop />
      {screen.content}
    </>
  );

  return (
    <div
      className={`app ${hasPanel ? 'has-side' : ''} ${hasTray || isShuffle ? 'has-tray' : ''}`}
    >
      <button className="skip" type="button" onClick={focusHeading}>
        Skip to content
      </button>
      {entered && service.mode === 'demo' && (
        <section className="demo" aria-label="Demo">
          <span>
            <strong>Demo.</strong> Nothing is saved to Apple Music.
          </span>
          <button type="button" onClick={visit.leave}>
            Leave demo
          </button>
        </section>
      )}
      <header className="top">
        <a
          className="brand"
          href={hashFor(
            entered ? { screen: 'search', term: '' } : { screen: 'welcome' },
          )}
        >
          <Mark />
          Playlister
        </a>
        {entered && service.mode === 'apple' && (
          <button className="btn btn--quiet" type="button" onClick={signOut}>
            Sign out
          </button>
        )}
      </header>
      <main>
        {hasPanel ? (
          <div className="split">
            <div className="stack stack--5">{content}</div>
            <PicksPanel />
          </div>
        ) : (
          <div className="stack stack--5">{content}</div>
        )}
      </main>
      {hasTray && <PicksTray isOnPicks={isPicks} />}
      <Toast />
      <Announcer />
      <footer className="foot stack stack--1">
        <p>
          Playlister is an independent website for Apple Music subscribers. It
          is not affiliated with, authorised, sponsored or otherwise approved by
          Apple Inc.
        </p>
        <p>
          Apple and Apple Music are trademarks of Apple Inc., registered in the
          U.S. and other countries and regions.
        </p>
      </footer>
    </div>
  );
}

function useSignOut(screenKey: string) {
  const { service } = useStores();
  const { leave } = useVisit();
  const [failure, setFailure] = useState<MusicFailure>();
  const [shownOn, setShownOn] = useState(screenKey);
  if (shownOn !== screenKey) {
    // On another screen, its "Try again" would seem to be about that screen.
    setShownOn(screenKey);
    setFailure(undefined);
  }
  const signOut = () => {
    service.signOut().then(
      () => {
        setFailure(undefined);
        leave();
      },
      // Leaving anyway would look signed out until the next visit.
      (error) => setFailure(failureFrom(error)),
    );
  };
  const signOutProblem = failure && (
    <FailureNote
      failure={failure}
      onRetry={signOut}
      body="You’re still signed in. Try signing out again."
    />
  );
  return { signOut, signOutProblem };
}

interface Screen {
  route: Route;
  title: string;
  content: ReactNode;
}

/** Shown at any address until she signs in, which then opens what it asks for. */
const welcome: Screen = {
  route: { screen: 'welcome' },
  title: 'Welcome',
  content: <WelcomeScreen />,
};

/** What to show for the address, which may not be possible as it stands. */
function useScreen(): Screen {
  const { router, search, opened, picks, mix } = useStores();
  const { entered } = useStore(useVisit());
  const route = useStore(router);
  const { items } = useStore(picks).picks;
  const { mix: current, lastSave } = useStore(mix);
  const isWide = useIsWide();

  const screen = entered ? find() : welcome;
  const isMissing = screen === undefined;
  useEffect(() => {
    if (!isMissing) return;
    const { settledTerm } = search.get();
    router.replace({ screen: 'search', term: settledTerm });
  }, [isMissing, router, search]);

  const term =
    route.screen === 'search' ? route.term : search.get().settledTerm;
  return (
    screen ?? {
      route: { screen: 'search', term },
      title: 'Find music',
      content: <SearchScreen term={term} />,
    }
  );

  /** Undefined means search. */
  function find(): Screen | undefined {
    switch (route.screen) {
      case 'search': {
        const content = <SearchScreen term={route.term} />;
        return { route, title: 'Find music', content };
      }
      case 'artist': {
        const artist = opened.artists.get(route.id);
        if (!artist) return undefined;
        const content = <ArtistScreen artist={artist} key={artist.id} />;
        return { route, title: artist.name, content };
      }
      case 'album': {
        const album = opened.albums.get(route.id);
        if (!album) return undefined;
        const content = <AlbumScreen album={album} key={album.id} />;
        return { route, title: album.title, content };
      }
      case 'welcome':
        return undefined;
      case 'picks':
        // Already beside the search.
        if (isWide) return undefined;
        return { route, title: 'Your picks', content: <PicksScreen /> };
      case 'playlists':
        return { route, title: 'Your playlists', content: <PlaylistsScreen /> };
      case 'shuffle': {
        if (!current || items.length === 0) return undefined;
        const content = <ShuffleScreen mix={current} />;
        return { route, title: 'Shuffle', content };
      }
      case 'saved': {
        if (!lastSave) return undefined;
        const title = lastSave.simulated ? 'End of the demo' : 'Saved';
        return { route, title, content: <SavedScreen save={lastSave} /> };
      }
    }
  }
}

/** The same width as in components.css. */
const wide = matchMedia('(min-width: 60rem)');

function useIsWide(): boolean {
  return useSyncExternalStore(
    (listener) => {
      wide.addEventListener('change', listener);
      return () => wide.removeEventListener('change', listener);
    },
    () => wide.matches,
  );
}

/** Does what a browser would if each screen were its own page. */
function useScreenChange(key: string, title: string) {
  const { router, picks, reshuffle } = useStores();
  const { entered } = useStore(useVisit());
  const shown = useRef(key);
  useLayoutEffect(() => {
    document.title = `${title} – Playlister`;
    if (shown.current === key) return;
    shown.current = key;
    picks.leaveScreen();
    reshuffle.leaveScreen();
    // Signing out changes the screen before the address.
    scrollTo(0, entered ? router.savedScroll() : 0);
    focusHeading();
  }, [key, title, router, picks, reshuffle, entered]);
}

/** Hidden tabs don't search, and picks may change in another tab. */
function useOutsideChanges() {
  const { service, picks, search, mix } = useStores();
  useEffect(() => {
    const onVisibility = () => search.setVisible(!document.hidden);
    const onStorage = ({ key }: StorageEvent) => {
      if (key === storageKey(service.mode) || key === null) picks.reload();
      if (key === savingKey(service.mode) || key === null) {
        mix.recheckInterrupted();
      }
    };
    onVisibility();
    document.addEventListener('visibilitychange', onVisibility);
    addEventListener('storage', onStorage);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      removeEventListener('storage', onStorage);
    };
  }, [service, picks, search, mix]);
}

function Announcer() {
  const message = useStore(useStores().announcement);
  return (
    <p className="vh" role="status">
      <Spoken message={message} />
    </p>
  );
}
