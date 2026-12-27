import { Check, Plus } from 'lucide-react';
import type { ReactNode } from 'react';
import type { Song } from '../music/types.ts';
import { useStore, useStores } from '../stores.ts';

interface SongRowProps {
  song: Song;
  detail: string;
  /** Goes before the name: a cover or a track number. */
  children: ReactNode;
}

export function SongRow({ song, detail, children }: SongRowProps) {
  return (
    <li className={`row ${song.unavailable ? 'row--off' : ''}`}>
      {children}
      <span className="row__text">
        <span className="name">{song.title}</span>
        <span className="sub">{detail}</span>
        {song.unavailable && <span className="sub">Can’t be played</span>}
      </span>
      {!song.unavailable && <SongButton song={song} />}
    </li>
  );
}

function SongButton({ song }: { song: Song }) {
  const { picks } = useStores();
  const { items } = useStore(picks).picks;
  const isPicked = items.some((item) => item.song.id === song.id);
  const Icon = isPicked ? Check : Plus;
  return (
    <button
      className={`add ${isPicked ? 'add--on' : ''}`}
      type="button"
      aria-label={`${isPicked ? 'Remove' : 'Add'} ${song.title}`}
      onClick={() => (isPicked ? picks.removeSong(song) : picks.addSong(song))}
    >
      <Icon className="icon" />
    </button>
  );
}
