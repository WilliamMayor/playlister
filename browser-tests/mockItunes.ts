import type { Page, Route } from '@playwright/test';

/** Invented music, in the shape Apple's search replies with. */
const albums = [
  { id: 1, title: 'Harbour Lights', artist: 'The Paper Kites Club', songs: 8 },
  { id: 2, title: 'Kitchen Disco', artist: 'Marla Quinn', songs: 7 },
  { id: 3, title: 'Night Bus', artist: 'Oslo Parade', songs: 6 },
  {
    id: 4,
    title: 'Wildflower Motorway',
    artist: 'June & the Lanterns',
    songs: 7,
  },
  {
    id: 5,
    title: 'The Best of June & the Lanterns',
    artist: 'June & the Lanterns',
    songs: 3,
  },
];
const JUNE = 40;

const albumItem = ({ id, title, artist, songs }: (typeof albums)[number]) => ({
  wrapperType: 'collection',
  collectionId: id,
  collectionName: title,
  artistName: artist,
  trackCount: songs,
  releaseDate: `${2015 + (id % 1000)}-05-21T07:00:00Z`,
});
const songItems = (album: (typeof albums)[number]) =>
  Array.from({ length: album.songs }, (_, index) => ({
    ...albumItem(album),
    wrapperType: 'track',
    kind: 'song',
    trackId: album.id * 100 + index + 1,
    trackName: `${album.title} ${index + 1}`,
    discNumber: 1,
    trackNumber: index + 1,
  }));
const playlistSongs = (url: URL) =>
  (url.searchParams.get('id') ?? '').split(',').map((id, index) => ({
    wrapperType: 'track',
    kind: 'song',
    trackId: Number(id),
    trackName: `Song ${id}`,
    artistName: 'The Paper Kites Club',
    collectionId: 7,
    collectionName: 'Postcards',
    trackNumber: index + 1,
  }));
const artistItem = {
  wrapperType: 'artist',
  artistId: JUNE,
  artistName: 'June & the Lanterns',
};

/** An artist with enough albums to scroll through. */
export const manyAlbums = () => [
  artistItem,
  ...Array.from({ length: 60 }, (_, index) =>
    albumItem({
      id: 1000 + index,
      title: `Album ${index + 1}`,
      artist: artistItem.artistName,
      songs: 5,
    }),
  ),
];

type Reply = object[] | 'offline' | 'refused' | Promise<object[]>;

export interface MockItunes {
  /** The words of each search, once each. */
  searches: string[];
  /** Replaces the usual reply. Return undefined to leave it alone. */
  override?: (url: URL) => Reply | undefined;
}

export async function mockItunes(page: Page): Promise<MockItunes> {
  const mock: MockItunes = { searches: [] };
  await page.route('https://itunes.apple.com/**', async (route) => {
    const url = new URL(route.request().url());
    const term = url.searchParams.get('term');
    if (term && url.searchParams.get('entity') === 'song') {
      mock.searches.push(term);
    }
    await send(route, mock.override?.(url) ?? usualReply(url));
  });
  return mock;
}

async function send(route: Route, reply: Reply) {
  const headers = { 'access-control-allow-origin': '*' };
  if (reply === 'offline') return route.abort('internetdisconnected');
  if (reply === 'refused') return route.fulfill({ status: 403, headers });
  const results = await reply;
  // The search may have been aborted while its reply was held back.
  await route.fulfill({ headers, json: { results } }).catch(() => {});
}

export function usualReply(url: URL): object[] {
  const entity = url.searchParams.get('entity');
  if (url.pathname === '/lookup') {
    // A playlist's songs, which are looked up by their own IDs.
    if (!entity) return playlistSongs(url);
    const id = Number(url.searchParams.get('id'));
    if (entity === 'album') {
      const byJune = albums.filter(({ artist }) => artist.startsWith('June'));
      return [artistItem, ...byJune.map(albumItem)];
    }
    const album = albums.find((candidate) => candidate.id === id);
    return album ? [albumItem(album), ...songItems(album)] : [];
  }
  const term = url.searchParams.get('term') ?? '';
  if (term.startsWith('lantrens')) return [];
  if (entity === 'musicArtist') return [artistItem];
  if (entity === 'album') return albums.map(albumItem);
  return albums.flatMap(songItems).map((song) => ({
    ...song,
    trackName:
      term === 'lanterns' ? song.trackName : `${song.trackName} (${term})`,
  }));
}
