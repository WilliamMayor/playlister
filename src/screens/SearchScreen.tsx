import { Search, X } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { flushSync } from 'react-dom';
import type { Artist, SearchResults } from '../music/types.ts';
import { hashFor } from '../router.ts';
import type {
  SearchFilter,
  SearchProblem,
  SearchState,
} from '../search/searchStore.ts';
import { useStore, useStores } from '../stores.ts';
import { AlbumGrid } from '../ui/AlbumGrid.tsx';
import { SongCover } from '../ui/covers.tsx';
import { FailureNote, TryAgain } from '../ui/FailureNote.tsx';
import { FindTabs } from '../ui/FindTabs.tsx';
import { belongsAtTop } from '../ui/failureWords.ts';
import { focusHeading } from '../ui/focus.ts';
import { Note } from '../ui/Note.tsx';
import { RowSkeletons } from '../ui/Skeletons.tsx';
import { SongRow } from '../ui/SongRow.tsx';
import { waitInWords } from '../ui/words.ts';

export function SearchScreen({ term }: { term: string }) {
  const { search } = useStores();
  const state = useStore(search);
  useEffect(() => search.enter(term), [search, term]);
  useEffect(() => () => search.leave(), [search]);

  // An empty box has nothing to explain.
  const problem = state.settledTerm ? state.problem : undefined;
  const isAtTop = problem?.kind === 'failed' && belongsAtTop(problem.failure);
  return (
    <>
      {isAtTop && <ProblemNote problem={problem} />}
      <h1 className="vh" tabIndex={-1}>
        Find music
      </h1>
      <FindTabs current="search" />
      <SearchBox term={state.term} />
      {problem && !isAtTop && <ProblemNote problem={problem} />}
      <SearchBody state={state} hasProblem={problem !== undefined} />
    </>
  );
}

function SearchBox({ term }: { term: string }) {
  const { search } = useStores();
  const input = useRef<HTMLInputElement>(null);
  return (
    <search>
      <form
        className="field"
        onSubmit={(event) => {
          event.preventDefault();
          search.submit();
        }}
      >
        <label className="vh" htmlFor="search-words">
          Search artists, albums and songs
        </label>
        <Search className="icon" />
        <input
          ref={input}
          id="search-words"
          type="search"
          enterKeyHint="search"
          autoComplete="off"
          placeholder="Artists, albums and songs"
          value={term}
          onChange={(event) => search.type(event.target.value)}
        />
        {term && (
          <button
            className="add add--plain"
            type="button"
            aria-label="Clear search"
            onClick={() => {
              search.type('');
              input.current?.focus();
            }}
          >
            <X className="icon" />
          </button>
        )}
      </form>
    </search>
  );
}

function ProblemNote({ problem }: { problem: SearchProblem }) {
  const { search } = useStores();
  switch (problem.kind) {
    case 'waiting':
      return (
        <Note title="Apple is asking us to slow down" isInformation>
          That was a lot of searches in a short time. We’ll try again by itself
          in about {waitInWords(problem.seconds)}.
        </Note>
      );
    case 'stopped':
      return (
        <Note
          title="Apple still isn’t answering searches"
          isInformation
          actions={
            <TryAgain
              onClick={() => {
                search.tryAgain();
                focusHeading();
              }}
            />
          }
        >
          This can last ten minutes or more. Your picks are safe. Try again
          later, or add music from{' '}
          <a href={hashFor({ screen: 'playlists' })}>your playlists</a> for now.
        </Note>
      );
    case 'failed':
      return (
        <FailureNote
          failure={problem.failure}
          onRetry={search.tryAgain}
          body={
            problem.failure.kind === 'offline'
              ? 'Your picks are safe. Search again when you’re back online.'
              : undefined
          }
        />
      );
  }
}

interface SearchBodyProps {
  state: SearchState;
  hasProblem: boolean;
}

function SearchBody({ state, hasProblem }: SearchBodyProps) {
  const { settledTerm, searching } = state;
  if (!settledTerm) {
    return (
      <div className="empty stack text">
        <h2>What do you want to hear?</h2>
        <p className="muted">
          Search for an artist, album or song. Add as many as you like, then
          shuffle them together.
        </p>
        <p>
          Or{' '}
          <a href={hashFor({ screen: 'playlists' })}>
            start from one of your playlists
          </a>
          .
        </p>
      </div>
    );
  }

  const { term, found } = state.results ?? {};
  const hasSome =
    found && found.artists.length + found.albums.length + found.songs.length;
  if (hasSome) {
    return (
      <>
        {hasProblem && term !== settledTerm && <h2>Results for “{term}”</h2>}
        <Results found={found} filter={state.filter} searching={searching} />
      </>
    );
  }
  if (searching) {
    return (
      <div>
        <p className="muted">Searching…</p>
        <RowSkeletons covers />
      </div>
    );
  }
  if (hasProblem || term !== settledTerm) return null;
  return (
    <div className="empty stack text">
      <h2>Nothing found for “{term}”</h2>
      <p className="muted">
        Check the spelling, or try just the artist’s name.
      </p>
    </div>
  );
}

const filters: { filter: SearchFilter; label: string }[] = [
  { filter: 'all', label: 'All' },
  { filter: 'artists', label: 'Artists' },
  { filter: 'albums', label: 'Albums' },
  { filter: 'songs', label: 'Songs' },
];

/** How many of each to show before she asks for more. */
const FIRST = { artists: 3, albums: 4, songs: 8 };

interface ResultsProps {
  found: SearchResults;
  filter: SearchFilter;
  searching: boolean;
}

function Results({ found, filter, searching }: ResultsProps) {
  const { search } = useStores();
  const hasAny = (kind: SearchFilter) =>
    kind === 'all' || found[kind].length > 0;
  // A new search may have none of what the last one was narrowed to.
  const current = hasAny(filter) ? filter : 'all';

  function visible<K extends keyof typeof FIRST>(kind: K): SearchResults[K] {
    const items = found[kind];
    if (current === kind) return items;
    if (current !== 'all') return [] as SearchResults[K];
    return items.slice(0, FIRST[kind]) as SearchResults[K];
  }
  const artists = visible('artists');
  const albums = visible('albums');
  const songs = visible('songs');

  return (
    <>
      {/* biome-ignore lint/a11y/useSemanticElements: a fieldset is for a form. */}
      <div className="chips" role="group" aria-label="Show">
        {filters.map(
          ({ filter: kind, label }) =>
            hasAny(kind) && (
              <button
                className="chip"
                type="button"
                key={kind}
                aria-pressed={kind === current}
                onClick={() => search.setFilter(kind)}
              >
                {label}
              </button>
            ),
        )}
        {searching && <span className="muted">Searching…</span>}
      </div>
      {artists.length > 0 && (
        <section className="stack">
          <h2>Artists</h2>
          <ul>
            {artists.map((artist) => (
              <ArtistRow artist={artist} key={artist.id} />
            ))}
          </ul>
        </section>
      )}
      {albums.length > 0 && (
        <section className="stack">
          <SectionHeading
            title="Albums"
            kind="albums"
            hasMore={albums.length < found.albums.length}
          />
          <AlbumGrid albums={albums} />
        </section>
      )}
      {songs.length > 0 && (
        <section className="stack">
          <SectionHeading
            title="Songs"
            kind="songs"
            hasMore={songs.length < found.songs.length}
          />
          <ul>
            {songs.map((song) => (
              <SongRow
                song={song}
                detail={[song.artist, song.albumTitle]
                  .filter(Boolean)
                  .join(' · ')}
                key={song.id}
              >
                <SongCover song={song} />
              </SongRow>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}

interface SectionHeadingProps {
  title: string;
  kind: 'albums' | 'songs';
  hasMore: boolean;
}

function SectionHeading({ title, kind, hasMore }: SectionHeadingProps) {
  const { search } = useStores();
  const heading = useRef<HTMLHeadingElement>(null);
  return (
    <div className="sec">
      <h2 ref={heading} tabIndex={-1}>
        {title}
      </h2>
      {hasMore && (
        <button
          className="btn btn--quiet"
          type="button"
          onClick={() => {
            // This button goes, so focus moves to what it opened.
            flushSync(() => search.setFilter(kind));
            heading.current?.focus();
          }}
        >
          Show all {kind}
        </button>
      )}
    </div>
  );
}

function ArtistRow({ artist }: { artist: Artist }) {
  const { opened } = useStores();
  return (
    <li className="row">
      <span className="avatar" aria-hidden="true">
        {[...artist.name][0]}
      </span>
      <span className="row__text">
        <a
          className="name"
          href={hashFor({ screen: 'artist', id: artist.id })}
          onClick={() => opened.artists.set(artist.id, artist)}
        >
          {artist.name}
        </a>
        <span className="sub">Artist</span>
      </span>
    </li>
  );
}
