import { ChevronLeft } from 'lucide-react';
import { memo, useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { tooFewWords } from '../mix/leftOut.ts';
import {
  crowdedAlbum,
  describeMix,
  hasTooFew,
  type Mix,
  mixHues,
} from '../mix/mix.ts';
import type { MissingMusic } from '../mix/mixStore.ts';
import { saveFailureWords } from '../mix/saveFailureWords.ts';
import { hashFor } from '../router.ts';
import { useStore, useStores } from '../stores.ts';
import { Cover } from '../ui/Cover.tsx';
import { FailureNote } from '../ui/FailureNote.tsx';
import { LeaveOutChoices, LeftOutList } from '../ui/LeaveOut.tsx';
import { MixStrip } from '../ui/MixStrip.tsx';
import { Note } from '../ui/Note.tsx';
import { ReshuffleLeftOut } from '../ui/ReshuffleResult.tsx';
import { ShuffleMethodChoices } from '../ui/ShuffleMethodChoices.tsx';
import { useGlide } from '../ui/useGlide.ts';

export function ShuffleScreen({ mix }: { mix: Mix }) {
  const { mix: store, announce } = useStores();
  const { name, missing, isSaving } = useStore(store);
  const nameBox = useRef<HTMLInputElement>(null);
  const [needsName, setNeedsName] = useState(false);
  const isNameMissing = needsName && !name.trim();
  const isTooFew = hasTooFew(mix);

  function save() {
    if (isSaving) return;
    // Drawn before the box gets focus, so that the reason is read out with it.
    flushSync(() => setNeedsName(true));
    if (name.trim()) store.save();
    else nameBox.current?.focus();
  }

  return (
    <>
      <Missing music={missing} />
      <a className="back" href={hashFor({ screen: 'picks' })}>
        <ChevronLeft className="icon" /> Your picks
      </a>
      <div className={`stack ${isTooFew ? 'text' : 'split split--shuffle'}`}>
        <div className="stack">
          <h1 tabIndex={-1}>
            {isTooFew ? 'Not enough songs for a mix' : 'Here’s your mix'}
          </h1>
          {isTooFew ? <TooFew mix={mix} /> : <Summary mix={mix} />}
          {/* Outside both, or it would be announced again, over their news. */}
          <ReshuffleLeftOut />
          {!isTooFew && <MostlyOneAlbum mix={mix} />}
          <SaveProblem />
          {!isTooFew && (
            <div className="stack stack--1">
              <label htmlFor="playlist-name">
                <strong>Playlist name</strong>
              </label>
              <input
                ref={nameBox}
                className="input"
                id="playlist-name"
                type="text"
                autoComplete="off"
                value={name}
                readOnly={isSaving}
                aria-invalid={isNameMissing}
                aria-describedby={`${isNameMissing ? 'name-problem ' : ''}name-hint`}
                onChange={(event) => {
                  setNeedsName(false);
                  store.setName(event.target.value);
                }}
              />
              {isNameMissing && (
                <p className="err small" id="name-problem">
                  <strong>
                    Give your playlist a name so you can find it later.
                  </strong>
                </p>
              )}
              <p className="small muted" id="name-hint">
                This saves as a new playlist. Your other playlists stay as they
                are.
              </p>
            </div>
          )}
          {!isTooFew && <ShuffleMethodChoices mix={mix} />}
          <LeaveOutChoices mix={mix} />
        </div>
        <LeftOutList mix={mix} />
        {!isTooFew && (
          <section className="tray" aria-label="Save">
            <div className="tray__in">
              <div className="btns">
                {!isSaving && (
                  <button
                    className="btn"
                    type="button"
                    onClick={() => {
                      store.shuffle();
                      announce('Shuffled again');
                    }}
                  >
                    Shuffle again
                  </button>
                )}
                <button
                  className="btn btn--primary"
                  type="button"
                  aria-disabled={isSaving}
                  onClick={save}
                >
                  {isSaving ? 'Saving…' : 'Save playlist'}
                </button>
              </div>
            </div>
          </section>
        )}
        {!isTooFew && <SongOrder mix={mix} />}
      </div>
    </>
  );
}

/** Not redrawn as she types a name: there can be hundreds of songs. */
const Summary = memo(function Summary({ mix }: { mix: Mix }) {
  const strip = useRef<HTMLDivElement>(null);
  useGlide(strip, mix);
  const hues = mixHues(mix);
  return (
    <>
      <p>{describeMix(mix)}</p>
      <MixStrip
        ref={strip}
        hues={mix.songs.map(({ id }) => hues.get(id))}
        keys={mix.songs.map(({ id }) => id)}
      />
    </>
  );
});

const MostlyOneAlbum = memo(function MostlyOneAlbum({ mix }: { mix: Mix }) {
  const crowded = crowdedAlbum(mix);
  if (!crowded) return null;
  return (
    <Note title="Mostly one album" isInformation actions={<AddMoreMusic />}>
      More than half of these songs are from {crowded}, so a few will play close
      together. Adding other music spreads them out.
    </Note>
  );
});

function AddMoreMusic() {
  const { settledTerm } = useStore(useStores().search);
  return (
    <a className="btn" href={hashFor({ screen: 'search', term: settledTerm })}>
      Add more music
    </a>
  );
}

/** Shown in place of a mix when what she left out leaves too little of one. */
function TooFew({ mix }: { mix: Mix }) {
  const { title, body } = tooFewWords(mix);
  return (
    <Note title={title} isInformation actions={<AddMoreMusic />}>
      {body}
    </Note>
  );
}

const SongOrder = memo(function SongOrder({ mix }: { mix: Mix }) {
  const list = useRef<HTMLOListElement>(null);
  useGlide(list, mix);
  const hues = mixHues(mix);
  return (
    <div>
      <h2 className="vh">Song order</h2>
      <ol ref={list}>
        {mix.songs.map((song, index) => (
          <li className="row" key={song.id}>
            <span className="num">{index + 1}</span>
            <Cover
              id={song.albumId ?? song.albumTitle ?? song.id}
              hue={hues.get(song.id)}
              artworkUrl={song.artworkUrl}
            />
            <span className="row__text">
              <span className="name">{song.title}</span>
              <span className="sub">
                {[song.artist, song.albumTitle].filter(Boolean).join(' · ')}
              </span>
            </span>
          </li>
        ))}
      </ol>
    </div>
  );
});

function SaveProblem() {
  const { mix } = useStores();
  const { failure, saveCount } = useStore(mix);
  const place = useRef<HTMLDivElement>(null);

  // She pressed a button at the bottom, and may have scrolled well past this.
  useEffect(() => {
    if (saveCount > 0 && failure) {
      place.current?.scrollIntoView({ block: 'nearest' });
    }
  }, [failure, saveCount]);

  if (!failure) return null;
  const isKept =
    failure.kind === 'save-unconfirmed' || failure.kind === 'partial-save';
  return (
    <div ref={place}>
      <FailureNote
        // A second failure like the first is a new alert, to be read out again.
        key={saveCount}
        failure={isKept ? { kind: 'unknown' } : failure}
        saveWords={saveFailureWords(failure)}
        onRetry={mix.dismissFailure}
      />
    </div>
  );
}

/** Albums and playlists that were still loading when she shuffled. */
function Missing({ music }: { music: readonly MissingMusic[] }) {
  const loading = music.filter(({ state }) => state === 'loading');
  const arrived = music.filter(({ state }) => state === 'arrived');
  const all = [...loading, ...arrived];
  const [first] = all;
  if (!first) return null;
  if (all.length === 1) {
    return (
      <Note title={`“${first.title}” isn’t in this mix`} isInformation>
        {first.state === 'loading'
          ? 'It’s still loading.'
          : 'It’s in your picks now. Shuffle again to include it.'}
      </Note>
    );
  }
  const noun = all.some(({ isPlaylist }) => isPlaylist)
    ? 'additions'
    : 'albums';
  return (
    <Note title={`${all.length} ${noun} aren’t in this mix`} isInformation>
      {[
        loading.length > 0 && `${names(loading)} still loading.`,
        arrived.length > 0 &&
          `${names(arrived)} in your picks now. Shuffle again to include ${arrived.length === 1 ? 'it' : 'them'}.`,
      ]
        .filter(Boolean)
        .join(' ')}
    </Note>
  );
}

function names(music: readonly MissingMusic[]): string {
  const list = new Intl.ListFormat('en-GB').format(
    music.map(({ title }) => `“${title}”`),
  );
  return `${list} ${music.length === 1 ? 'is' : 'are'}`;
}
