import { MusicServiceError } from '../errors.ts';
import type { NewPlaylist, SavedPlaylist, Song } from '../types.ts';
import type { Resource } from './convert.ts';
import { type createSession, LIBRARY_PLAYLISTS, statusOf } from './session.ts';

/**
 * Songs per request. Apple documents no limit, so this is a guess that keeps
 * requests small. Most playlists need one or two.
 */
const BATCH_SIZE = 100;

/** Waits before each retry of a batch Apple turned away. */
const RETRY_DELAYS_MS = [1000, 2000, 4000];

/** Catalogue IDs are all digits. Library ones start with a letter: `i.abc`. */
function toTrack({ id }: Song) {
  return { id, type: /^\d+$/.test(id) ? 'songs' : 'library-songs' };
}

/**
 * Saves songs in order: the first batch creates the playlist, and each later
 * one is added to the end once the one before is in.
 *
 * https://developer.apple.com/documentation/applemusicapi/create-a-new-library-playlist
 * https://developer.apple.com/documentation/applemusicapi/add-tracks-to-a-library-playlist
 */
export async function savePlaylist(
  session: ReturnType<typeof createSession>,
  { name, description, songs: given }: NewPlaylist,
): Promise<SavedPlaylist> {
  const songs = [...given]; // The caller's list may change while this runs.
  // Losing the connection while creating leaves it unclear whether a playlist
  // was made. Rule that out first if there is no connection to begin with.
  await session.request(LIBRARY_PLAYLISTS, { params: { limit: 1 } });

  const id = await create(session, name, description, songs);
  const playlist = { id, name, simulated: false };

  for (let done = BATCH_SIZE; done < songs.length; done += BATCH_SIZE) {
    try {
      await append(session, id, songs.slice(done, done + BATCH_SIZE));
    } catch (cause) {
      // If the reply was lost, this batch may have been saved after all. It is
      // safer to call it unsaved than to promise songs that aren't there.
      throw new MusicServiceError(
        {
          kind: 'partial-save',
          playlist,
          saved: songs.slice(0, done),
          unsaved: songs.slice(done),
        },
        { cause },
      );
    }
  }
  return playlist;
}

async function create(
  session: ReturnType<typeof createSession>,
  name: string,
  description: string | undefined,
  songs: Song[],
): Promise<string> {
  let response: { data?: Resource[] } | undefined;
  try {
    response = (await session.request(LIBRARY_PLAYLISTS, {
      body: {
        attributes: { name, description },
        relationships: {
          tracks: { data: songs.slice(0, BATCH_SIZE).map(toTrack) },
        },
      },
    })) as typeof response;
  } catch (cause) {
    const status = statusOf(cause);
    // A 4xx means Apple refused, so nothing was created.
    if (status !== undefined && status < 500) throw cause;
    throw new MusicServiceError({ kind: 'save-unconfirmed' }, { cause });
  }
  const id = response?.data?.[0]?.id;
  if (!id) throw new MusicServiceError({ kind: 'save-unconfirmed' });
  return id;
}

async function append(
  session: ReturnType<typeof createSession>,
  playlistId: string,
  songs: Song[],
): Promise<void> {
  const path = `${LIBRARY_PLAYLISTS}/${encodeURIComponent(playlistId)}/tracks`;
  for (let attempt = 0; ; attempt++) {
    try {
      await session.request(path, { body: { data: songs.map(toTrack) } });
      return;
    } catch (error) {
      // Only retry when Apple certainly added nothing, or songs could double.
      // 404: Apple warns that a new playlist can take a while to appear.
      const status = statusOf(error);
      const delay = RETRY_DELAYS_MS[attempt];
      if ((status !== 404 && status !== 429) || delay === undefined) {
        throw error;
      }
      await new Promise((resolve) => setTimeout(resolve, delay));
    }
  }
}
