import { describe, expect, test } from 'vitest';
import { makeSong } from '../music/fake.ts';
import { findCoverLabel, findLiveLabel } from './labels.ts';

const titled = (title: string) => makeSong({ title, albumTitle: 'Rumours' });
const on = (albumTitle: string, artist = 'Oasis') =>
  makeSong({ title: 'Dreams', albumTitle, artist });

describe('labelled live', () => {
  test.each([
    'Dreams (Live)',
    'Dreams [Live]',
    'Dreams（Live）',
    'Dreams - Live',
    'Dreams -Live-',
    'Dreams (LIVE!)',
    'Dreams (Live Version)',
    'Dreams (Live 1977)',
    "Dreams (Live '77 / 2004 Remaster)",
    'Dreams (Live (2004 Remaster))',
    'Dreams (Remastered) [Live]',
    'Dreams (Acoustic Live)',
    'Dreams (Live at Wembley)',
    'Dreams (Live @ Wembley)',
    'Dreams - Live in Paris, 1977',
    'Dreams (BBC Session, Live from Maida Vale)',
    'Dreams (Live on KEXP)',
    'Dreams (Recorded Live)',
    'Dreams (Radio 1 Live Lounge)',
    'Dreams (Ao Vivo)',
    'Dreams - Ao Vivo em Lisboa',
    'Dreams (En Vivo)',
    'Dreams (En Directo)',
    'Dreams (En vivo desde México)',
    'Live and Let Die (Live)',
    'Live Forever (Live at Knebworth)',
    '(You Gotta) Move (Live)',
    'Dreams (Live, Paris 1977)',
    'Dreams (Live, London)',
    'Dreams (Live / London)',
    'Dreams (Live: London)',
    'Dreams (Live – London)',
    'Dreams (Live 1977, London)',
    'Dreams (Acoustic, Live, London)',
    'Dreams - Live, European Tour / 1979',
    'Dreams (Live Radio Edit)',
    'Dreams (Live Piano Version)',
    'Dreams (Live European Tour 1979)',
    'Dreams (Live with Orchestra)',
    'Dreams (Live with the London Players)',
    'Dreams (Wembley Live)',
    'Dreams (Wembley Live 1985)',
    'Dreams (Acoustic and Live)',
    'Dreams (Live from the Sunshine Theatre)',
    'Dreams (Live at the Sun Dome)',
    'Dreams (Live Medley)',
    'Dreams (Live Jam)',
    'Dreams (Live Duet)',
    'Dreams (Live Stream)',
    'Dreams (Live Bootleg)',
    'Radio Ga Ga (Live Aid)',
    'Bohemian Rhapsody (Live Aid)',
    'Hammer To Fall (Live Aid)',
    'We Are The Champions (Live Aid)',
    'Ay-Oh (Live Aid)',
    'Dreams - Live Aid',
    'Dreams (Live Aid, 1985)',
    'Queen (Live2023『Summerlight Seeker』)',
    'Dreams (Live feat. Stevie)',
    'Dreams (Live ft. Stevie)',
    'Dreams (Live featuring Stevie)',
    'Dreams (Wembley Live 1985 feat. Stevie)',
    'Dreams (Remix feat. Stevie Live)',
  ])('song: %s', (title) => {
    expect(findLiveLabel(titled(title))).toBe('title');
  });

  test.each([
    'Rumours (Live)',
    'Rumours: Live',
    'Live',
    'Live 1975–85',
    'Live at Leeds',
    'Live in Concert',
    'Night Bus: Live at the Pier',
    'Night Bus Live at the Pier',
    'Oasis Live',
    'Oasis Live 1996',
    'The Live Album',
    'BBC Radio 1’s Live Lounge 2013',
    'Acústico (Ao Vivo)',
    'Rumours En Vivo',
    'Rumours En Directo',
    'Rumours Live',
    'Rumours Live 1977',
    'Greatest Hits Live',
    'Greatest Hits Live (Deluxe Edition)',
    'Rumours Live with the London Players',
    'Live Bootleg',
  ])('album: %s', (title) => {
    expect(findLiveLabel(on(title))).toBe('album');
  });

  test('says the song title if both have a label', () => {
    const song = { ...on('Live at Leeds'), title: 'Dreams (Live)' };
    expect(findLiveLabel(song)).toBe('title');
  });

  test.each([
    'Live and Let Die',
    'Live Forever',
    'Live Forever - Remastered',
    'Long Live',
    'Long Live (Taylor’s Version)',
    'Live',
    '(Live)',
    '(You Gotta) Live',
    'Alive',
    'Olive (Oliver Remix)',
    'Dreams (Live Forever)',
    'Dreams (Live Your Life)',
    'Dreams (Live in the Moment)',
    'Dreams (The Way We Live)',
    'Dreams (The House We Live in Now)',
    'Dreams (Born to Live)',
    'Dreams - Live and Let Die Mix',
    'Dreams (Live, Laugh, Love)',
    'Dreams (Live, Love & Learn)',
    'Dreams (Laugh, Love, Live)',
    'Dreams (Live and Let Live)',
    'Dreams (Long Live)',
    'Dreams (Let Me Live)',
    'Dreams (Reasons to Live)',
    'Dreams (Where Angels Live)',
    'Dreams (Live with Me)',
    'Dreams (Live with or Without You)',
    'Dreams (Learn to Live with Ghosts)',
    'Dreams (Live Your Life Remix)',
    'Dreams (Live Forever Mix)',
    'Dreams (Live Wire Edit)',
    'Dreams (Live at Peace)',
    'Live at Five',
    'Dreams (Deliverance)',
    'Who Wants to Live Forever',
    'Let Me Live',
    'Live to Tell',
    'Cover Me In Sunshine',
    'Live Aid',
    'Dreams (Live Forever feat. Stevie)',
    'Dreams (Where Angels Live feat. Stevie)',
    'Dreams (Live4Ever)',
    '',
  ])('ordinary song: %s', (title) => {
    expect(findLiveLabel(titled(title))).toBeUndefined();
  });

  test.each([
    'Live Through This',
    'Live Forever: The Best of Britpop',
    'Long Live Rock ’n’ Roll',
    'The World We Live In',
    'The Way We Live',
    'Long Live',
    'Born to Live',
    'Let Love Live',
    'Where Eagles Live',
    'Live, Laugh, Love',
    'Love Live!',
    'Alive',
    'Live in the Moment',
    '',
  ])('ordinary album: %s', (title) => {
    expect(findLiveLabel(on(title))).toBeUndefined();
  });

  test('a single, or an album named after its artist, is no clue', () => {
    const albumTitle = 'Live in Colour - Single';
    const single = makeSong({ title: 'Live in Colour', albumTitle });
    expect(findLiveLabel(single)).toBeUndefined();
    expect(findLiveLabel(on('Live', 'Live'))).toBeUndefined();
    expect(findLiveLabel(makeSong({ title: 'Dreams' }))).toBeUndefined();
  });
});

describe('labelled as a cover', () => {
  test.each([
    ['cover', 'Dreams (Cover)'],
    ['cover', 'Dreams (Cover Version)'],
    ['cover', 'Dreams - Acoustic Cover'],
    ['cover', 'Dreams (Fleetwood Mac Cover)'],
    ['cover', 'Dreams (Cover of Fleetwood Mac)'],
    ['cover', 'Dreams (Originally Performed by Fleetwood Mac)'],
    ['cover', 'Dreams [Made Famous By Fleetwood Mac]'],
    ['cover', 'Dreams (In the Style of Fleetwood Mac)'],
    ['karaoke', 'Dreams (Karaoke)'],
    ['karaoke', 'Dreams (Karaoke Version)'],
    ['karaoke', 'Dreams (Karaoke Version Originally Performed by Abba)'],
    ['karaoke', 'Dreams - Instrumental Karaoke Version'],
    ['tribute', 'Dreams (Tribute)'],
    ['tribute', 'Dreams (Tribute Version)'],
    ['tribute', 'Dreams (A Tribute to Fleetwood Mac)'],
  ])('as %s, song: %s', (as, title) => {
    expect(findCoverLabel(titled(title))).toEqual({ in: 'title', as });
  });

  test.each([
    ['cover', 'Covers'],
    ['cover', 'Acoustic Covers, Vol. 2'],
    ['cover', 'Piano Covers'],
    ['cover', 'The Covers Record'],
    ['cover', 'Hits Made Famous by ABBA'],
    ['karaoke', 'Karaoke Hits'],
    ['karaoke', 'ABBA Gold (Karaoke Version)'],
    ['tribute', 'A Tribute to June & the Lanterns'],
    ['tribute', 'Dreams: The Fleetwood Mac Tribute'],
    ['tribute', 'The Ultimate ABBA Tribute'],
  ])('as %s, album: %s', (as, title) => {
    expect(findCoverLabel(on(title))).toEqual({ in: 'album', as });
  });

  test.each([
    'Cover Me',
    'Cover Me Up (Remastered)',
    'Cover Me In Sunshine',
    'Undercover',
    'Undercover (Remix)',
    'Tribute',
    'Karaoke',
    'Dreams (Cover Me)',
    'Dreams (Undercover)',
    'Dreams (Under Cover)',
    'Dreams (Under Cover of Darkness)',
    'Dreams (Run for Cover)',
    'Dreams (Karaoke Queen)',
    'Dreams (A Tribute to My Father)',
    'Dreams (Instrumental)',
  ])('ordinary song: %s', (title) => {
    expect(findCoverLabel(titled(title))).toBeUndefined();
  });

  test.each([
    'Undercover',
    'Under the Covers',
    'Recovering',
    'Deep Cover',
    'Karaoke',
    'Tribute',
    '',
  ])('ordinary album: %s', (title) => {
    expect(findCoverLabel(on(title))).toBeUndefined();
  });
});
