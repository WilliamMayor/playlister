import { mixHues } from '../mix/mix.ts';
import type { LastSave } from '../mix/mixStore.ts';
import { useStore, useStores } from '../stores.ts';
import { MixStrip } from '../ui/MixStrip.tsx';
import { Note } from '../ui/Note.tsx';
import { count } from '../ui/words.ts';
import { useVisit } from '../visit.ts';

export function SavedScreen({ save }: { save: LastSave }) {
  const { router, mix, picks } = useStores();
  // Another save can be running if she came back here from Shuffle.
  const { isSaving } = useStore(mix);
  const hasPicks = useStore(picks).picks.items.length > 0;
  const { leave } = useVisit();
  const hues = mixHues(save);
  const strip = <MixStrip hues={save.songs.map(({ id }) => hues.get(id))} />;
  const startOver = !isSaving && (
    <button
      className="btn btn--primary"
      type="button"
      onClick={() => {
        // First, or this screen would have no save to show. It has nothing to
        // come back to, so it gives up its step for the Back button.
        router.replace({ screen: 'search', term: '' });
        mix.startOver();
      }}
    >
      Start a new mix
    </button>
  );

  if (save.simulated) {
    return (
      <div className="text stack stack--5">
        <h1 tabIndex={-1}>That’s the end of the demo</h1>
        <Note title="Nothing was saved to Apple Music" isInformation>
          Signed in for real, “{save.name}” would now be with your other
          playlists, in the order you saw.
        </Note>
        {strip}
        <p>
          When you play a real one, keep shuffle off in the Music app and in the
          car. Otherwise Apple mixes the songs again.
        </p>
        <p>
          Every save makes a new playlist. Playlister can’t delete them, so you
          would remove old ones in the Music app.
        </p>
        <div className="btns">
          {startOver}
          <button className="btn" type="button" onClick={leave}>
            Leave demo
          </button>
        </div>
      </div>
    );
  }
  return (
    <div className="text stack stack--5">
      <div className="stack stack--2">
        <h1 tabIndex={-1}>“{save.name}” is saved</h1>
        <p>
          {count(save.songs.length, 'song')} on Apple Music, in the order you
          saw.
        </p>
      </div>
      {strip}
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
        {startOver}
        {hasPicks && (
          <button
            className="btn"
            type="button"
            onClick={() => {
              mix.shuffle();
              router.go({ screen: 'shuffle' });
            }}
          >
            Shuffle these again
          </button>
        )}
      </div>
    </div>
  );
}
