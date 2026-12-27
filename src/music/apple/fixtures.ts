/**
 * Test data, cut down from the example responses in Apple's documentation. No
 * response here was recorded from the live service.
 *
 * Unless an address is given in full, pages are under
 * https://developer.apple.com/documentation/applemusicapi/
 */

/** search-for-catalog-resources-(by-type) */
export const searchResponse = {
  results: {
    artists: {
      href: '/v1/catalog/us/search?limit=5&term=beach+bunny&types=artists',
      data: [
        {
          id: '1147783278',
          type: 'artists',
          attributes: { name: 'Beach Bunny', genreNames: ['Alternative'] },
        },
      ],
    },
    albums: {
      href: '/v1/catalog/us/search?limit=5&term=beach+bunny&types=albums',
      data: [
        {
          id: '1482041821',
          type: 'albums',
          attributes: {
            name: 'Honeymoon',
            artistName: 'Beach Bunny',
            releaseDate: '2020-02-14',
            trackCount: 9,
            artwork: {
              width: 3000,
              height: 3000,
              url: 'https://is3-ssl.mzstatic.com/image/thumb/Honeymoon_3K.jpg/{w}x{h}bb.jpg',
            },
          },
        },
      ],
    },
    songs: {
      href: '/v1/catalog/us/search?limit=5&term=beach+bunny&types=songs',
      next: '/v1/catalog/us/search?offset=5&term=beach+bunny&types=songs',
      data: [
        {
          id: '1482041830',
          type: 'songs',
          attributes: {
            name: 'Cloud 9',
            artistName: 'Beach Bunny',
            albumName: 'Honeymoon',
            discNumber: 1,
            trackNumber: 9,
            durationInMillis: 147351,
            isrc: 'USQE91600054',
            url: 'https://music.apple.com/us/album/cloud-9/1482041821?i=1482041830',
            playParams: { id: '1482041830', kind: 'song' },
            artwork: {
              width: 3000,
              height: 3000,
              url: 'https://is3-ssl.mzstatic.com/image/thumb/Honeymoon_3K.jpg/{w}x{h}bb.jpg',
            },
          },
        },
      ],
    },
  },
};

/** fetch-a-relationship-on-this-resource-by-name-4hthr (an album's tracks) */
export const albumTracksResponse = {
  data: [
    {
      id: '1616728064',
      type: 'songs',
      attributes: {
        name: 'Trying',
        artistName: 'Ella Mai',
        albumName: 'Heart On My Sleeve',
        discNumber: 1,
        trackNumber: 1,
        durationInMillis: 197314,
        isrc: 'USUM72203653',
        url: 'https://music.apple.com/us/album/trying/1616728060?i=1616728064',
        playParams: { id: '1616728064', kind: 'song' },
      },
    },
  ],
};

/** get-all-library-playlists */
export const libraryPlaylistsResponse = {
  next: '/v1/me/library/playlists?offset=25',
  data: [
    {
      id: 'p.JL6884DCbMXbx2',
      type: 'library-playlists',
      attributes: { name: 'A-team', canEdit: true, hasCatalog: false },
    },
  ],
};

/**
 * fetch-a-relationship-on-this-resource-by-name-5l22w (a library playlist's
 * tracks). Apple's example doesn't ask for the `catalog` relationship. Its
 * shape is from librarysongs/relationships-data.dictionary.
 */
export const libraryTrack = {
  id: 'a.1542568135',
  type: 'library-songs',
  attributes: {
    name: 'Diaries (From Home)',
    artistName: 'Dirk Maassen',
    albumName: 'Echoes',
    discNumber: 2,
    trackNumber: 3,
    durationInMillis: 169813,
    playParams: {
      id: 'a.1542568135',
      kind: 'song',
      isLibrary: true,
      catalogId: '1542568135',
    },
  },
};

/** create-a-new-library-playlist */
export const createdPlaylistResponse = {
  data: [
    {
      id: 'p.RB1AAkGsv74Zkl',
      type: 'library-playlists',
      attributes: { name: 'New Playlist', canEdit: true, isPublic: false },
    },
  ],
};
