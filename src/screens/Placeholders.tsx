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
