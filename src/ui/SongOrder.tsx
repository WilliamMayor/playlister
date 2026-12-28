import { Pause, Play } from 'lucide-react';
import {
  type CSSProperties,
  createContext,
  type KeyboardEvent,
  memo,
  useContext,
  useLayoutEffect,
  useMemo,
  useRef,
  useSyncExternalStore,
} from 'react';
import { type Mix, mixHues, tooFewOnWords } from '../mix/mix.ts';
import type { Song } from '../music/types.ts';
import type { PlayerState, PlayerStore } from '../player/playerStore.ts';
import { createStore } from '../store.ts';
import { useStores } from '../stores.ts';
import { Cover } from './Cover.tsx';
import { useGlide } from './useGlide.ts';

export const rowId = (song: Pick<Song, 'id'>) => `song-${song.id}`;

/** The list never moves by itself, so this is how she finds the song playing. */
export function goToSong(song: Song) {
  const row = document.getElementById(rowId(song));
  row?.focus({ preventScroll: true });
  row?.scrollIntoView({ block: 'center' });
}

interface SongOrderProps {
  mix: Mix;
  /** Called with a box just before it changes. Must stay the same function. */
  onTick(box: HTMLElement): void;
}

/**
 * Each song's place among those that are on, by ID. On its own, because turning
 * one off changes all the later ones, and drawing whole rows again is slow.
 */
const Numbers = createContext<ReadonlyMap<string, number>>(new Map());

/**
 * There can be hundreds of rows, so they follow what is playing, and whether
 * they are on, by themselves. The numbers may be drawn a moment later.
 */
export const SongOrder = memo(function SongOrder({
  mix,
  onTick,
}: SongOrderProps) {
  const { player } = useStores();
  const { songs, hers, on, albums, allAlbums, newIds } = mix;
  const list = useRef<HTMLOListElement>(null);
  useGlide(list, hers, songs);
  const hues = useMemo(
    () => mixHues({ albums, allAlbums }),
    [albums, allAlbums],
  );
  const numbers = useMemo(
    () => new Map(on.map(({ id }, index) => [id, index + 1])),
    [on],
  );
  // biome-ignore lint/correctness/useExhaustiveDependencies: a new order starts afresh.
  const tabStop = useMemo(() => createTabStop(player), [player, hers]);
  useLayoutEffect(() => tabStop.keepTo(songs), [tabStop, songs]);
  return (
    <div>
      <h2 className="vh">Song order</h2>
      <p className="small muted">
        Press a song to play from there. Untick any you don’t want saved.
        <span className="keys">
          {' '}
          With a keyboard, use the up and down arrows, and right for a song’s
          box.
        </span>
      </p>
      <Numbers value={numbers}>
        <ol
          ref={list}
          style={{ '--digits': String(songs.length).length } as CSSProperties}
        >
          {songs.map((song) => (
            <MixRow
              key={song.id}
              song={song}
              hue={hues.get(song.id)}
              isNew={newIds.has(song.id)}
              tabStop={tabStop}
              onTick={onTick}
            />
          ))}
        </ol>
      </Numbers>
    </div>
  );
});

type Part = 'song' | 'box';

/** The whole list is one Tab stop: the last song or box she used. */
interface TabStop {
  subscribe(listener: () => void): () => void;
  isAt(song: Song, part: Part): boolean;
  move(song: Song, part: Part): void;
  /** Forgets one that isn't in the list any more. */
  keepTo(songs: readonly Song[]): void;
}

function createTabStop(player: PlayerStore): TabStop {
  const last = createStore<{ id: string; part: Part } | undefined>(undefined);
  return {
    subscribe(listener) {
      const stops = [last.subscribe(listener), player.subscribe(listener)];
      return () => {
        for (const stop of stops) stop();
      };
    },
    isAt({ id }, part) {
      const { current, songs } = player.get();
      const at = last.get() ?? { id: (current ?? songs[0])?.id, part: 'song' };
      return at.id === id && at.part === part;
    },
    move({ id }, part) {
      const before = last.get();
      if (before?.id !== id || before.part !== part) last.set({ id, part });
    },
    keepTo(songs) {
      const at = last.get();
      if (at && !songs.some(({ id }) => id === at.id)) last.set(undefined);
    },
  };
}

const useIsTabStop = (tabStop: TabStop, song: Song, part: Part) =>
  useSyncExternalStore(tabStop.subscribe, () => tabStop.isAt(song, part));

interface RowProps {
  song: Song;
  /** She didn't pick it. */
  isNew: boolean;
  tabStop: TabStop;
}

const MixRow = memo(function MixRow({
  hue,
  onTick,
  ...row
}: RowProps & {
  hue: number | undefined;
  onTick: SongOrderProps['onTick'];
}) {
  const { mix } = useStores();
  const isOff = useSyncExternalStore(
    mix.subscribe,
    () => mix.get().mix?.off.has(row.song.id) ?? false,
  );
  return (
    <li className={`row row--song ${isOff ? 'row--out' : ''}`}>
      <SongButton {...row} hue={hue} isOff={isOff} />
      <SongBox {...row} isOff={isOff} onTick={onTick} />
    </li>
  );
});

/** Whether the song is saved. Pressing the song itself only plays it. */
function SongBox({
  song,
  isNew,
  tabStop,
  isOff,
  onTick,
}: RowProps & { isOff: boolean; onTick: SongOrderProps['onTick'] }) {
  const { mix: store, announce } = useStores();
  const isSaving = useSyncExternalStore(
    store.subscribe,
    () => store.get().isSaving,
  );
  const isTabStop = useIsTabStop(tabStop, song, 'box');

  function tick(box: HTMLElement) {
    // Safari doesn't focus a box that is clicked.
    tabStop.move(song, 'box');
    const { mix: before } = store.get();
    if (isSaving || !before) return;
    onTick(box);
    store.setOn(song, isOff);
    const { mix: after } = store.get();
    const words = after && tooFewOnWords(after);
    if (words && words !== tooFewOnWords(before)) announce(words);
  }

  return (
    <label className="tick">
      <input
        className="check check--quiet"
        type="checkbox"
        aria-label={`Include ${song.title}, ${song.artist}${isNew ? ', new' : ''}`}
        aria-disabled={isSaving}
        tabIndex={isTabStop ? 0 : -1}
        checked={!isOff}
        onFocus={() => tabStop.move(song, 'box')}
        onKeyDown={moveFocus}
        onChange={({ currentTarget }) => tick(currentTarget)}
      />
    </label>
  );
}

type RowState = 'idle' | 'loading' | 'playing' | 'paused' | 'unplayable';

function rowState({ current, status, unplayable }: PlayerState, id: string) {
  if (unplayable.has(id)) return 'unplayable';
  if (current?.id !== id || status === 'stopped') return 'idle';
  return status;
}

function SongButton({
  song,
  isNew,
  hue,
  tabStop,
  isOff,
}: RowProps & { hue: number | undefined; isOff: boolean }) {
  const { player } = useStores();
  const state = useSyncExternalStore(
    player.subscribe,
    (): RowState => rowState(player.get(), song.id),
  );
  const isTabStop = useIsTabStop(tabStop, song, 'song');

  const isUnplayable = state === 'unplayable';
  const isCurrent = !isUnplayable && state !== 'idle';
  const isPlaying = state === 'playing' || state === 'loading';
  const Icon = isPlaying ? Pause : Play;
  const action = isPlaying ? 'Pause' : 'Play';
  const detail = [song.artist, song.albumTitle].filter(Boolean).join(' · ');
  return (
    <button
      className={`play ${isUnplayable ? 'play--off' : ''}`}
      type="button"
      id={rowId(song)}
      tabIndex={isTabStop ? 0 : -1}
      aria-current={isCurrent || undefined}
      aria-disabled={isUnplayable || undefined}
      onFocus={() => tabStop.move(song, 'song')}
      onKeyDown={moveFocus}
      onClick={() => {
        // Safari doesn't focus a button that is clicked.
        tabStop.move(song, 'song');
        player.press(song);
      }}
    >
      <span className="vh">{isUnplayable ? 'Can’t be played' : action} </span>
      <span className="play__side">
        {isOff ? (
          <span className="num" aria-hidden="true">
            –
          </span>
        ) : (
          <SongNumber song={song} />
        )}
        <span
          className={`play__mark ${state === 'loading' ? 'play__mark--wait' : ''}`}
        >
          {!isUnplayable && <Icon className="icon" />}
        </span>
      </span>
      {!isOff && <span className="vh">, </span>}
      <Cover
        id={song.albumId ?? song.albumTitle ?? song.id}
        hue={hue}
        artworkUrl={song.artworkUrl}
      />
      <span className="row__text">
        <span className="name">{song.title}</span>
        <span className="vh">{isOff ? ', turned off, ' : ', '}</span>
        <span className={`sub ${isUnplayable ? 'sub--cant' : ''}`}>
          {isNew && (
            <>
              <span className="badge">New</span>
              <span className="vh">,</span>{' '}
            </>
          )}
          {isUnplayable ? (
            <span aria-hidden="true">
              <span className="instead">Can’t be played</span>
              {/* Keeps the row as tall as it was. */}
              <span className="was">{detail}</span>
            </span>
          ) : (
            detail
          )}
        </span>
      </span>
    </button>
  );
}

function SongNumber({ song }: { song: Song }) {
  return <span className="num">{useContext(Numbers).get(song.id)}</span>;
}

/** Up and down stay on the boxes if she is on one. */
function moveFocus(event: KeyboardEvent<HTMLElement>) {
  if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
  const row = event.currentTarget.closest('li');
  const isBox = event.currentTarget.matches('.check');
  if (event.key === (isBox ? 'ArrowLeft' : 'ArrowRight')) {
    event.preventDefault();
    row?.querySelector<HTMLElement>(isBox ? '.play' : '.check')?.focus();
    return;
  }
  const targets: Record<string, Element | null | undefined> = {
    ArrowUp: row?.previousElementSibling,
    ArrowDown: row?.nextElementSibling,
    Home: row?.parentElement?.firstElementChild,
    End: row?.parentElement?.lastElementChild,
  };
  if (!(event.key in targets)) return;
  event.preventDefault();
  targets[event.key]
    ?.querySelector<HTMLElement>(isBox ? '.check' : '.play')
    ?.focus();
}
