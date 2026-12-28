import { Pause, Play } from 'lucide-react';
import {
  type CSSProperties,
  type KeyboardEvent,
  memo,
  useMemo,
  useRef,
  useSyncExternalStore,
} from 'react';
import { type Mix, mixHues } from '../mix/mix.ts';
import type { Song } from '../music/types.ts';
import type { PlayerState } from '../player/playerStore.ts';
import { createStore, type Store } from '../store.ts';
import { useStore, useStores } from '../stores.ts';
import { Cover } from './Cover.tsx';
import { useGlide } from './useGlide.ts';

const rowId = (song: Song) => `song-${song.id}`;

/** The list never moves by itself, so this is how she finds the song playing. */
export function goToSong(song: Song) {
  const row = document.getElementById(rowId(song));
  row?.focus({ preventScroll: true });
  row?.scrollIntoView({ block: 'center' });
}

/** Not redrawn when the song changes: there can be hundreds, so rows follow. */
export const SongOrder = memo(function SongOrder({ mix }: { mix: Mix }) {
  const { songs } = mix;
  const list = useRef<HTMLOListElement>(null);
  useGlide(list, mix);
  const hues = mixHues(mix);
  // biome-ignore lint/correctness/useExhaustiveDependencies: a new order starts afresh.
  const lastFocused = useMemo(
    () => createStore<string | undefined>(undefined),
    [songs],
  );
  return (
    <div>
      <h2 className="vh">Song order</h2>
      <p className="small muted">
        Press a song to play from there.
        <span className="keys">
          {' '}
          With a keyboard, use the up and down arrows.
        </span>
      </p>
      <ol
        ref={list}
        style={{ '--digits': String(songs.length).length } as CSSProperties}
      >
        {songs.map((song, index) => (
          <li className="row row--song" key={song.id}>
            <SongButton
              song={song}
              number={index + 1}
              hue={hues.get(song.id)}
              lastFocused={lastFocused}
            />
          </li>
        ))}
      </ol>
    </div>
  );
});

type RowState = 'idle' | 'loading' | 'playing' | 'paused' | 'unplayable';

function rowState({ current, status, unplayable }: PlayerState, id: string) {
  if (unplayable.has(id)) return 'unplayable';
  if (current?.id !== id || status === 'stopped') return 'idle';
  return status;
}

interface SongButtonProps {
  song: Song;
  number: number;
  hue: number | undefined;
  /** The ID of the last song she moved to or pressed. */
  lastFocused: Store<string | undefined>;
}

const SongButton = memo(function SongButton({
  song,
  number,
  hue,
  lastFocused,
}: SongButtonProps) {
  const { player } = useStores();
  const state = useSyncExternalStore(
    player.subscribe,
    (): RowState => rowState(player.get(), song.id),
  );
  const focusedId = useStore(lastFocused);
  const isTabStop = useSyncExternalStore(player.subscribe, () => {
    const { current, songs } = player.get();
    return (focusedId ?? current?.id ?? songs[0]?.id) === song.id;
  });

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
      onFocus={() => lastFocused.set(song.id)}
      onKeyDown={moveFocus}
      onClick={() => {
        // Safari doesn't focus a button that is clicked.
        lastFocused.set(song.id);
        player.press(song);
      }}
    >
      <span className="vh">{isUnplayable ? 'Can’t be played' : action} </span>
      <span className="play__side">
        <span className="num">{number}</span>
        <span
          className={`play__mark ${state === 'loading' ? 'play__mark--wait' : ''}`}
        >
          {!isUnplayable && <Icon className="icon" />}
        </span>
      </span>
      <span className="vh">, </span>
      <Cover
        id={song.albumId ?? song.albumTitle ?? song.id}
        hue={hue}
        artworkUrl={song.artworkUrl}
      />
      <span className="row__text">
        <span className="name">{song.title}</span>
        <span className="vh">, </span>
        {isUnplayable ? (
          <span className="sub play__off" aria-hidden="true">
            {/* Keeps the row as tall as it was. */}
            <span>{detail}</span>
            <span>Can’t be played</span>
          </span>
        ) : (
          <span className="sub">{detail}</span>
        )}
      </span>
    </button>
  );
});

/** The whole list is one Tab stop. */
function moveFocus(event: KeyboardEvent<HTMLButtonElement>) {
  if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
  const row = event.currentTarget.closest('li');
  const targets: Record<string, Element | null | undefined> = {
    ArrowUp: row?.previousElementSibling,
    ArrowDown: row?.nextElementSibling,
    Home: row?.parentElement?.firstElementChild,
    End: row?.parentElement?.lastElementChild,
  };
  if (!(event.key in targets)) return;
  event.preventDefault();
  targets[event.key]?.querySelector<HTMLElement>('.play')?.focus();
}
