import { Shuffle, X } from 'lucide-react';
import { useId, useRef } from 'react';
import { flushSync } from 'react-dom';
import { hueFromId } from '../picks/colours.ts';
import { type PickRow, pickRows } from '../picks/picks.ts';
import { usePickColours } from '../picks/usePickColours.ts';
import { hashFor } from '../router.ts';
import { useStore, useStores } from '../stores.ts';
import { Cover } from './Cover.tsx';
import { SongCover } from './covers.tsx';
import { MixStrip } from './MixStrip.tsx';
import { count, unplayableWords } from './words.ts';

/** The heading and list. The Shuffle button is separate. */
export function YourPicks({ headingLevel }: { headingLevel: 1 | 2 }) {
  const { picks: store, reshuffle } = useStores();
  const { picks } = useStore(store);
  const { bars } = usePickColours();
  const heading = useRef<HTMLHeadingElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const Heading = `h${headingLevel}` as const;
  const total = picks.items.length;

  function remove(row: PickRow, index: number) {
    flushSync(() => store.removeRow(row));
    const buttons = list.current?.querySelectorAll('button');
    const next = buttons?.[index] ?? buttons?.[index - 1] ?? heading.current;
    next?.focus();
  }

  return (
    <>
      <div className="sec">
        <Heading ref={heading} tabIndex={-1}>
          Your picks
        </Heading>
        {total > 0 && (
          <button
            className="btn btn--quiet"
            type="button"
            onClick={() => {
              reshuffle.cancel();
              store.clear();
              heading.current?.focus();
            }}
          >
            Clear all
          </button>
        )}
      </div>
      {total === 0 ? (
        <div className="empty stack">
          <p>
            <strong>Nothing picked yet.</strong>
          </p>
          <p className="muted">
            Tap the plus next to an album or song and it will wait for you here.
          </p>
        </div>
      ) : (
        <>
          <p className="muted">{count(total, 'song')}</p>
          <MixStrip hues={bars} />
          <ul ref={list}>
            {pickRows(picks).map((row, index) => (
              <li className="row" key={row.key}>
                <RowCover row={row} />
                <span className="row__text">
                  <span className="name">{row.name}</span>
                  <span className="sub">{row.detail}</span>
                  {row.unplayable.length > 0 && (
                    <span className="sub">
                      {unplayableWords(row.unplayable)}
                    </span>
                  )}
                </span>
                <button
                  className="add add--plain"
                  type="button"
                  aria-label={
                    row.songs.length === 1
                      ? `Remove ${row.name}`
                      : `Remove ${row.name}, ${count(row.songs.length, 'song')}`
                  }
                  onClick={() => remove(row, index)}
                >
                  <X className="icon" />
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
    </>
  );
}

function RowCover({ row }: { row: PickRow }) {
  const [song] = row.songs;
  if (row.isPlaylist || !song) {
    return <Cover id={row.key} hue={hueFromId(row.key)} />;
  }
  return <SongCover song={song} />;
}

/** One song can't be shuffled, so then it says what to do instead. */
export function ShuffleButton() {
  const { router, picks, mix } = useStores();
  const total = useStore(picks).picks.items.length;
  const hintId = useId();
  if (total === 0) return null;
  const isTooFew = total === 1;
  return (
    <>
      {isTooFew && (
        <p className="small" id={hintId}>
          Add at least one more song to shuffle.
        </p>
      )}
      <button
        className="btn btn--primary"
        type="button"
        aria-disabled={isTooFew}
        aria-describedby={isTooFew ? hintId : undefined}
        onClick={() => {
          if (isTooFew) return;
          mix.shuffle();
          router.go({ screen: 'shuffle' });
        }}
      >
        <Shuffle className="icon" /> Shuffle {count(total, 'song')}
      </button>
    </>
  );
}

/** Beside the search on wide windows. */
export function PicksPanel() {
  return (
    <aside className="side panel stack" aria-label="Your picks">
      <YourPicks headingLevel={2} />
      <ShuffleButton />
    </aside>
  );
}

/** At the bottom of narrow windows, once there is something in it. */
export function PicksTray({ isOnPicks }: { isOnPicks: boolean }) {
  const { items } = useStore(useStores().picks).picks;
  const { bars } = usePickColours();
  if (items.length === 0) return null;
  return (
    <section className="tray" aria-label={isOnPicks ? 'Shuffle' : 'Your picks'}>
      <div className="tray__in">
        {isOnPicks ? (
          <div className="btns">
            <ShuffleButton />
          </div>
        ) : (
          <>
            <MixStrip hues={bars} />
            <span>
              <strong>{count(items.length, 'song')}</strong> picked
            </span>
            <a className="btn btn--primary" href={hashFor({ screen: 'picks' })}>
              Review picks
            </a>
          </>
        )}
      </div>
    </section>
  );
}
