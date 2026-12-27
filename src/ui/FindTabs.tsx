import { hashFor } from '../router.ts';
import { useStore, useStores } from '../stores.ts';

export function FindTabs({ current }: { current: 'search' | 'playlists' }) {
  const { settledTerm } = useStore(useStores().search);
  const page = (screen: string) => (screen === current ? 'page' : undefined);
  return (
    <nav aria-label="Find music">
      <div className="tabs">
        <a
          href={hashFor({ screen: 'search', term: settledTerm })}
          aria-current={page('search')}
        >
          Search
        </a>
        <a
          href={hashFor({ screen: 'playlists' })}
          aria-current={page('playlists')}
        >
          Your playlists
        </a>
      </div>
    </nav>
  );
}
