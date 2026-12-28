import { ChevronDown } from 'lucide-react';
import { mixHues, newWords } from '../mix/mix.ts';
import type { LastSave } from '../mix/mixStore.ts';
import { usePlaysSaved } from '../player/usePlaysSaved.ts';
import { useStore, useStores } from '../stores.ts';
import { MixStrip } from '../ui/MixStrip.tsx';
import { PlayerTray } from '../ui/Player.tsx';
import { count } from '../ui/words.ts';

export function SavedScreen({ save }: { save: LastSave }) {
  const { router, mix, picks, player } = useStores();
  // Another save can be running if she came back here from Shuffle.
  const { isSaving } = useStore(mix);
  const hasPicks = useStore(picks).picks.items.length > 0;
  const hues = mixHues(save);
  const newIds = new Set(save.newIds);
  const added = save.songs
    .map((song, index) => ({ song, place: index + 1 }))
    .filter(({ song }) => newIds.has(song.id));
  const hasPlayer = usePlaysSaved();
  return (
    <div className="text stack stack--5">
      <div className="stack stack--2">
        <h1 tabIndex={-1}>“{save.name}” is saved</h1>
        <p>
          {count(save.songs.length, 'song')} on Apple Music, in the order you
          saw.{added.length > 0 && ` ${newWords(added.length)}`}
        </p>
        {added.length > 0 && (
          <details>
            <summary>
              {added.length === 1
                ? 'See the new song'
                : `See the ${count(added.length, 'new song')}`}
              <ChevronDown className="icon" />
            </summary>
            <ul className="stack stack--2 small">
              {added.map(({ song, place }) => (
                <li key={song.id}>
                  {place.toLocaleString('en-GB')}. {song.title}, {song.artist}
                </li>
              ))}
            </ul>
          </details>
        )}
      </div>
      <MixStrip
        hues={save.songs.map(({ id }) => hues.get(id))}
        areNew={save.songs.map(({ id }) => newIds.has(id))}
      />
      <h2>When you play it</h2>
      <ol className="howto">
        <li>
          <div>
            <strong>Find it in the Music app</strong>
            <p className="muted">
              Look in your library, under Playlists. It can take a few minutes
              to appear.
            </p>
          </div>
        </li>
        <li>
          <div>
            <strong>Make sure shuffle is off</strong>
            <p className="muted">
              Press Play, not Shuffle. In the car, check that the shuffle button
              isn’t lit. If it’s on, Apple mixes the songs again and you lose
              this order.
            </p>
          </div>
        </li>
        <li>
          <div>
            <strong>Come back for a new order</strong>
            <p className="muted">
              When you know this one too well, press Reshuffle beside it in Your
              playlists. That makes another new playlist.
            </p>
          </div>
        </li>
        <li>
          <div>
            <strong>Clear out old ones when you like</strong>
            <p className="muted">
              Every save makes a new playlist. Playlister can’t delete them, so
              remove any you’ve finished with in the Music app.
            </p>
          </div>
        </li>
      </ol>
      <div className="btns">
        {!isSaving && (
          <button
            className="btn btn--primary"
            type="button"
            onClick={() => {
              // First, or this screen would have no save to show. It has
              // nothing to come back to, so it gives up its step for the Back
              // button.
              router.replace({ screen: 'search', term: '' });
              mix.startOver();
            }}
          >
            Start a new mix
          </button>
        )}
        {hasPicks && (
          <button
            className="btn"
            type="button"
            onClick={() => {
              // First, as nothing here says that the new order stopped it.
              player.pause();
              mix.shuffle();
              router.go({ screen: 'shuffle' });
            }}
          >
            Shuffle these again
          </button>
        )}
      </div>
      {hasPlayer && <PlayerTray />}
    </div>
  );
}
