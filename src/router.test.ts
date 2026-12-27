import { describe, expect, test } from 'vitest';
import { hashFor, parseHash, type Route } from './router.ts';

describe('addresses', () => {
  test.each<[string, Route]>([
    ['#search', { screen: 'search', term: '' }],
    [
      '#search/June%20%26%20the%20Lanterns',
      { screen: 'search', term: 'June & the Lanterns' },
    ],
    ['#search/AC%2FDC', { screen: 'search', term: 'AC/DC' }],
    ['#artist/12', { screen: 'artist', id: '12' }],
    ['#album/a%2Fb', { screen: 'album', id: 'a/b' }],
    ['#welcome', { screen: 'welcome' }],
    ['#picks', { screen: 'picks' }],
    ['#playlists', { screen: 'playlists' }],
    ['#shuffle', { screen: 'shuffle' }],
  ])('%s goes there and back', (hash, route) => {
    expect(parseHash(hash)).toEqual(route);
    expect(hashFor(route)).toBe(hash);
  });

  test.each(['', '#', '#nonsense', '#artist', '#album/', '#album/%E0%A4%A'])(
    'opens search for %j',
    (hash) => {
      expect(parseHash(hash)).toEqual({ screen: 'search', term: '' });
    },
  );

  test('a half-typed escape is searched for as it is', () => {
    expect(parseHash('#search/100%')).toEqual({
      screen: 'search',
      term: '100%',
    });
  });
});
