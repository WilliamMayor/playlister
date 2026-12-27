import type { MusicService } from './music/service.ts';

export function App({ service }: { service: MusicService }) {
  return (
    <>
      <main>
        <h1>Playlister</h1>
        <p>
          For Apple Music subscribers: turn songs and albums you like into a
          properly shuffled playlist.
        </p>
        {service.mode === 'demo' && (
          <p>Demo mode: nothing is saved to Apple Music.</p>
        )}
      </main>
      <footer>
        <p>Not affiliated with or endorsed by Apple.</p>
      </footer>
    </>
  );
}
