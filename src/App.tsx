import {
  type ReactNode,
  useEffect,
  useLayoutEffect,
  useRef,
  useSyncExternalStore,
} from 'react';
import { savingKey } from './mix/storedMix.ts';
import { storageKey } from './picks/storedPicks.ts';
import { hashFor, type Route } from './router.ts';
import { AlbumScreen } from './screens/AlbumScreen.tsx';
import { ArtistScreen } from './screens/ArtistScreen.tsx';
import { PicksScreen } from './screens/PicksScreen.tsx';
import { PlaylistsScreen } from './screens/Placeholders.tsx';
import { SavedScreen } from './screens/SavedScreen.tsx';
import { SearchScreen } from './screens/SearchScreen.tsx';
import { ShuffleScreen } from './screens/ShuffleScreen.tsx';
import { type Stores, StoresContext, useStore, useStores } from './stores.ts';
import { AddFailures } from './ui/AddFailures.tsx';
import { focusHeading } from './ui/focus.ts';
import { Mark } from './ui/Mark.tsx';
import { SaveMessages } from './ui/SaveMessages.tsx';
import { Spoken } from './ui/Spoken.tsx';
import { Toast } from './ui/Toast.tsx';
import { PicksPanel, PicksTray } from './ui/YourPicks.tsx';

export function App({ stores }: { stores: Stores }) {
  return (
    <StoresContext value={stores}>
      <Shell />
    </StoresContext>
  );
}

function Shell() {
  const { service, picks } = useStores();
  const { items } = useStore(picks).picks;
  const screen = useScreen();
  useOutsideChanges();

  const { route, title } = screen;
  const isPicks = route.screen === 'picks';
  const isShuffle = route.screen === 'shuffle';
  const hasPanel = !isPicks && !isShuffle && route.screen !== 'saved';
  const hasTray = (hasPanel || isPicks) && items.length > 0;
  const content = (
    <>
      <SaveMessages screen={route.screen} />
      <AddFailures />
      {screen.content}
    </>
  );
  useScreenChange(`${route.screen} ${'id' in route ? route.id : ''}`, title);

  return (
    <div
      className={`app ${hasPanel ? 'has-side' : ''} ${hasTray || isShuffle ? 'has-tray' : ''}`}
    >
      <button className="skip" type="button" onClick={focusHeading}>
        Skip to content
      </button>
      {service.mode === 'demo' && (
        <section className="demo" aria-label="Demo">
          <span>
            <strong>Demo.</strong> Nothing is saved to Apple Music.
          </span>
        </section>
      )}
      <header className="top">
        <a className="brand" href={hashFor({ screen: 'search', term: '' })}>
          <Mark />
          Playlister
        </a>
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

interface Screen {
  route: Route;
  title: string;
  content: ReactNode;
}

/** What to show for the address, which may not be possible as it stands. */
function useScreen(): Screen {
  const { router, search, opened, picks, mix } = useStores();
  const route = useStore(router);
  const { items } = useStore(picks).picks;
  const { mix: current, lastSave } = useStore(mix);
  const isWide = useIsWide();

  const screen = find();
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
  const { router, picks } = useStores();
  const shown = useRef(key);
  useLayoutEffect(() => {
    document.title = `${title} – Playlister`;
    if (shown.current === key) return;
    shown.current = key;
    picks.leaveScreen();
    scrollTo(0, router.savedScroll());
    focusHeading();
  }, [key, title, router, picks]);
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
