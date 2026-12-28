import { Pause, Play, SkipBack, SkipForward } from 'lucide-react';
import {
  createContext,
  type ReactNode,
  type RefObject,
  useContext,
  useLayoutEffect,
  useRef,
  useSyncExternalStore,
} from 'react';
import type { Song } from '../music/types.ts';
import { useStore, useStores } from '../stores.ts';
import { focusHeading } from './focus.ts';
import { PlayerNote } from './PlayerNote.tsx';
import { goToSong } from './SongOrder.tsx';
import { useTrayHeight } from './useTrayHeight.ts';

interface PlayerTrayProps {
  /** The songs are on this screen, so she can go to the one playing. */
  hasList?: boolean;
  /** Buttons to go under the player. */
  children?: ReactNode;
}

export function PlayerTray({ hasList = false, children }: PlayerTrayProps) {
  const tray = useRef<HTMLDivElement>(null);
  useTrayHeight(tray);
  useOnFocusLost(tray, () => queueMicrotask(focusHeading));
  return (
    <div className="tray" ref={tray}>
      <div className="tray__in">
        <Player hasList={hasList} />
        {children}
      </div>
    </div>
  );
}

/** Calls back if an element had focus when it was taken off the page. */
function useOnFocusLost(
  ref: RefObject<HTMLElement | null>,
  onLost: () => void,
) {
  const latest = useRef(onLost);
  useLayoutEffect(() => {
    latest.current = onLost;
  });
  useLayoutEffect(() => {
    const element = ref.current;
    return () => {
      if (element?.contains(document.activeElement)) latest.current();
    };
  }, [ref]);
}

const LostFocus = createContext<RefObject<boolean>>({ current: false });

/** A part of the player that comes and goes. If it takes focus, Play gets it. */
function Part({
  className,
  children,
}: {
  className: string;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const hasLost = useContext(LostFocus);
  useOnFocusLost(ref, () => {
    hasLost.current = true;
  });
  return (
    <div className={className} ref={ref}>
      {children}
    </div>
  );
}

function Player({ hasList }: { hasList: boolean }) {
  const { player } = useStores();
  const { message } = useStore(player);
  const section = useRef<HTMLElement>(null);
  const hasLost = useRef(false);
  useLayoutEffect(() => {
    if (!hasLost.current) return;
    hasLost.current = false;
    // Without the controls, there is always a button in the message.
    const target =
      section.current?.querySelector<HTMLElement>('.player__main') ??
      section.current?.querySelector('button');
    target?.focus();
  });

  const hasControls =
    message?.kind !== 'failed' && message?.kind !== 'none-playable';
  return (
    <LostFocus value={hasLost}>
      <section className="player" aria-label="Player" ref={section}>
        {message && (
          // Another kind is another message, to be read out afresh.
          <Part className="player__note" key={message.kind}>
            <PlayerNote message={message} />
          </Part>
        )}
        {hasControls && (
          <Part className="player__row" key="controls">
            <Controls hasList={hasList} />
          </Part>
        )}
      </section>
    </LostFocus>
  );
}

function Controls({ hasList }: { hasList: boolean }) {
  const { player } = useStores();
  const { current, status, songs, off } = useStore(player);
  const hasNoneOn = !current && off.size === songs.length;
  const isPlaying = status === 'playing' || status === 'loading';
  const Icon = isPlaying ? Pause : Play;
  return (
    <>
      {/* Always the same element, so that it keeps focus. */}
      <button
        className={`player__main ${current ? 'add' : 'player__start'} ${status === 'loading' ? 'add--turning' : ''}`}
        type="button"
        aria-label={current && (isPlaying ? 'Pause' : 'Play')}
        aria-disabled={hasNoneOn || undefined}
        onClick={player.toggle}
      >
        {current ? (
          <Icon className="icon" />
        ) : (
          <>
            <span className="add">
              <Play className="icon" />
            </span>
            Play from the start
          </>
        )}
      </button>
      {current && (
        <Part className="player__song">
          <Title song={current} hasList={hasList} />
          <div className="player__skips">
            <SkipButton step={-1} />
            <SkipButton step={1} />
          </div>
        </Part>
      )}
    </>
  );
}

function Title({ song, hasList }: { song: Song; hasList: boolean }) {
  const { songs, off, status } = useStore(useStores().player);
  const on = songs.filter(({ id }) => !off.has(id));
  const place = on.findIndex(({ id }) => id === song.id) + 1;
  const number = (value: number) => value.toLocaleString('en-GB');
  const where =
    place > 0 ? `${number(place)} of ${number(on.length)}` : 'Turned off';
  const { mix } = useStores();
  const isNew = useSyncExternalStore(
    mix.subscribe,
    () => mix.get().mix?.newIds.has(song.id) ?? false,
  );
  const name = (
    // On Saved it isn’t a button, so it keeps the text colour.
    <span className={`name ${hasList ? 'player__link' : ''}`}>
      {song.title}
    </span>
  );
  const detail = (
    <span className="sub">
      {status === 'loading'
        ? 'Loading…'
        : `${where} · ${isNew ? 'New · ' : ''}${song.artist}`}
    </span>
  );
  if (!hasList) {
    return (
      <div className="player__text">
        {name}
        {detail}
      </div>
    );
  }
  return (
    <button
      className="player__text"
      type="button"
      onClick={() => goToSong(song)}
    >
      <span className="vh">Go to </span>
      {name}
      <span className="vh"> in the list, </span>
      {detail}
    </button>
  );
}

function SkipButton({ step }: { step: 1 | -1 }) {
  const { player } = useStores();
  const Icon = step === 1 ? SkipForward : SkipBack;
  return (
    <button
      className="add add--plain"
      type="button"
      aria-label={step === 1 ? 'Next song' : 'Previous song'}
      aria-disabled={!player.canSkip(step) || undefined}
      onClick={() => player.skip(step)}
    >
      <Icon className="icon" />
    </button>
  );
}
