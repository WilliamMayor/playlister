import type { Playlist } from '../types.ts';

export interface ExamplePlaylist extends Playlist {
  /** The title and artist are for when the store no longer has the song. */
  songs: { id?: string; title: string; artist: string }[];
}

const abba = (id: string, title: string) => ({ id, title, artist: 'ABBA' });
const mac = (id: string, title: string) => ({
  id,
  title,
  artist: 'Fleetwood Mac',
});
const norah = (id: string, title: string) => ({
  id,
  title,
  artist: 'Norah Jones',
});

/**
 * Made-up playlists of real songs, by their iTunes ID in the UK store. They
 * have runs from one album, and the same song from two albums, to give the
 * shuffle something to fix.
 */
export const examplePlaylists: ExamplePlaylist[] = [
  {
    id: 'example-motorway',
    name: 'Motorway Singalong',
    songs: [
      // Rumours
      mac('594061855', 'Second Hand News'),
      mac('594061856', 'Dreams'),
      mac('594061857', 'Never Going Back Again'),
      mac('594061858', "Don't Stop"),
      mac('594061859', 'Go Your Own Way'),
      mac('594061861', 'The Chain'),
      // Greatest Hits
      mac('202271895', "Don't Stop"),
      mac('202271971', 'Go Your Own Way'),
      mac('202272247', 'Everywhere'),
      mac('202272697', 'Little Lies'),
    ],
  },
  {
    id: 'example-kitchen',
    name: 'Kitchen Disco',
    songs: [
      // ABBA Gold
      abba('1422648513', 'Dancing Queen'),
      abba('1422648515', 'Knowing Me, Knowing You'),
      abba('1422648520', 'Take a Chance On Me'),
      abba('1422648821', 'Mamma Mia'),
      abba('1422648822', 'Lay All Your Love On Me'),
      // Arrival
      abba('1440820267', 'Dancing Queen'),
      abba('1440820524', 'Knowing Me, Knowing You'),
      abba('1440820540', "That's Me"),
      {
        id: '1853056880',
        title: 'Murder on the Dancefloor',
        artist: 'Sophie Ellis-Bextor',
      },
    ],
  },
  {
    id: 'example-quiet',
    name: 'Quiet Sunday',
    songs: [
      // Come Away with Me
      norah('1624173757', "Don't Know Why"),
      norah('1624173768', 'Seven Years'),
      norah('1624173782', 'Cold Cold Heart'),
      norah('1624174092', "Feelin' the Same Way"),
      norah('1624174098', 'Come Away with Me'),
      mac('594061860', 'Songbird'),
      mac('309646673', 'Landslide'),
      // Shows what happens to a song Apple Music doesn't have.
      { title: 'Rainy Window (Home Demo)', artist: 'The Made-Up Band' },
    ],
  },
];
