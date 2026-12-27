import { expect, test } from 'vitest';
import { playlistAddedWords } from './playlistWords.ts';

const playlist = { id: 'road', name: 'Road trip' };
const words = (
  added: number,
  alreadyPicked: number,
  unavailable: number,
  repeats = 0,
) =>
  playlistAddedWords({
    state: 'added',
    playlist,
    added,
    alreadyPicked,
    repeats,
    unavailable: Array(unavailable).fill({ title: 'Gone' }),
  });

test('says what happened to every song', () => {
  expect(words(209, 2, 3)).toEqual({
    title: 'Added 209 songs from “Road trip”',
    body: '2 were already in your picks. 3 can’t be used. They may be videos, or songs that aren’t on Apple Music:',
  });
});

test('leaves out what is zero, and counts one properly', () => {
  expect(words(1, 0, 0)).toEqual({
    title: 'Added 1 song from “Road trip”',
    body: '',
  });
  expect(words(5, 1, 1).body).toBe(
    '1 was already in your picks. 1 can’t be used. It may be a video, or a song that isn’t on Apple Music:',
  );
});

test('tells repeats on the playlist from songs already picked', () => {
  expect(words(1, 0, 0, 1).body).toBe('1 repeat was left out.');
  expect(words(5, 2, 0, 3).body).toBe(
    '2 were already in your picks. 3 repeats were left out.',
  );
});

test('says when nothing was added', () => {
  expect(words(0, 4, 0)).toEqual({
    title: 'Nothing new to add from “Road trip”',
    body: '4 were already in your picks.',
  });
  expect(words(0, 0, 0)).toEqual({
    title: 'Nothing to add',
    body: '“Road trip” has no songs in it.',
  });
});
