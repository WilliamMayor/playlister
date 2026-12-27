import { BackToSearch } from '../ui/BackToSearch.tsx';
import { FindTabs } from '../ui/FindTabs.tsx';

/** Until #y6h. */
export function PlaylistsScreen() {
  return (
    <>
      <h1 className="vh" tabIndex={-1}>
        Your playlists
      </h1>
      <FindTabs current="playlists" />
      <p>This part isn’t built yet.</p>
    </>
  );
}

/** Until #dht. */
export function ShuffleScreen() {
  return (
    <div className="stack">
      <BackToSearch label="Add more music" />
      <h1 tabIndex={-1}>Shuffle</h1>
      <p>This part isn’t built yet. Your picks are safe.</p>
    </div>
  );
}
