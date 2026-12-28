// Throwaway mockup. Music here is invented. The shuffle is a stand-in, not the real one.
const P = {
  plus: 'M12 5v14M5 12h14',
  check: 'M5 12.5l4.5 4.5L19 7.5',
  x: 'M6 6l12 12M18 6L6 18',
  search: 'M10.5 4a6.5 6.5 0 100 13 6.5 6.5 0 000-13zM15.5 15.5L20 20',
  back: 'M14.5 5l-7 7 7 7',
  down: 'M6 9.5l6 6 6-6',
  alert: 'M12 3.5l9.5 17h-19zM12 10v4.5M12 17.4v.1',
  info: 'M12 3a9 9 0 100 18 9 9 0 000-18zM12 11v5.5M12 7.6v.1',
  mix: 'M4 7h3.5c5 0 4 10 9 10H20M4 17h3.5c1.6 0 2.6-1 3.4-2.4M13.2 9.300c.8-1.4 1.700-2.300 3.300-2.300H20M17.500 4.500L20 7l-2.500 2.500M17.500 14.500L20 17l-2.500 2.500',
};
const icon = (n) =>
  `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="${P[n]}"/></svg>`;
const mark = `<svg viewBox="0 0 28 28" aria-hidden="true">${[
  [2, 9, 14, 190],
  [8, 4, 20, 70],
  [14, 11, 13, 330],
  [20, 6, 17, 190],
]
  .map(
    ([x, y, h, c]) =>
      `<rect x="${x}" y="${y}" width="4.500" height="${h}" rx="1.500" style="fill:oklch(var(--album-l) var(--album-c) ${c})"/>`,
  )
  .join('')}</svg>`;

const A = [
  [
    'Harbour Lights',
    'The Paper Kites Club',
    2019,
    [
      'Low Tide',
      'Harbour Lights',
      'Salt on the Window',
      'Ferry Song',
      'Slow Weather',
      'Anchor',
      'Gulls',
      'Last Boat Home',
    ],
  ],
  [
    'Kitchen Disco',
    'Marla Quinn',
    2023,
    [
      'Kettle On',
      'Two Left Feet',
      'Kitchen Disco',
      'Sunday Shoes',
      'Glitter in the Sink',
      'One More Song',
      'Lights Up',
    ],
  ],
  [
    'Night Bus',
    'Oslo Parade',
    2021,
    [
      'N29',
      'Upper Deck',
      'Neon Rain',
      'Request Stop',
      'Window Seat',
      'Terminus',
    ],
  ],
  [
    'Wildflower Motorway',
    'June & the Lanterns',
    2017,
    [
      'Hard Shoulder',
      'Wildflower Motorway',
      'Services',
      'Junction Nine',
      'Cat’s Eyes',
      'Long Way Round',
      'Home by Ten',
    ],
  ],
  [
    'The Best of June & the Lanterns, 2009 to 2024 (Deluxe Anniversary Edition)',
    'June & the Lanterns',
    2024,
    ['Wildflower Motorway', 'Lantern Song', 'Postcards'],
  ],
].map(([name, artist, year, t], i) => ({
  i,
  name,
  artist,
  year,
  h: Math.round(200 + i * 137.5) % 360,
  songs: t.map((title, n) => ({ title, n: n + 1, a: i })),
}));
const alb = (s) => A[s.a];
const cover = (h, k, cls = '') => {
  const s = [
    `<circle cx="50" cy="50" r="30"/><circle cx="50" cy="50" r="12" class="b"/>`,
    `<path d="M0 100L100 0V38L38 100z"/><path d="M62 100L100 62V100z"/>`,
    `<circle cx="0" cy="100" r="78"/><circle cx="0" cy="100" r="42" class="b"/>`,
    `<rect y="18" width="100" height="16"/><rect y="50" width="100" height="16"/><rect y="82" width="100" height="18"/>`,
    `<circle cx="28" cy="34" r="20"/><circle cx="72" cy="66" r="20"/>`,
  ][k % 5];
  return `<svg class="cover ${cls}" viewBox="0 0 100 100" aria-hidden="true"><rect width="100" height="100" style="fill:oklch(var(--album-l) var(--album-c) ${h})"/><g style="fill:oklch(0.4 0.09 ${h})">${s.replaceAll('class="b"', `style="fill:oklch(var(--album-l) var(--album-c) ${h})"`)}</g></svg>`;
};
const strip = (songs) =>
  `<div class="strip ${songs.length > 60 ? 'strip--many' : ''}" aria-hidden="true">${songs.map((s) => `<i style="--h:${alb(s).h}"></i>`).join('')}</div>`;
const by = (songs) => [...songs].sort((x, y) => x.a - y.a || x.n - y.n);
function mix(songs) {
  const q = {};
  for (const s of songs) {
    q[s.a] ??= [];
    q[s.a].push(s);
  }
  for (const k in q) q[k].sort(() => Math.random() - 0.5);
  const out = [];
  while (out.length < songs.length) {
    const c = Object.values(q).filter(
      (l) => l.length && !out.slice(-2).some((o) => o.a === l[0].a),
    );
    const l = (c.length ? c : Object.values(q).filter((l) => l.length)).sort(
      (x, y) => y.length + Math.random() * 2 - x.length - Math.random() * 2,
    )[0];
    out.push(l.pop());
  }
  return out;
}

// Smallest distance between two songs from one album
const gap = (l) =>
  Math.min(
    ...l.map((s, i) => {
      const n = l.findIndex((o, j) => j > i && o.a === s.a);
      return n < 0 ? Infinity : n - i;
    }),
  );
let picks = [
  ...A[0].songs,
  ...A[1].songs,
  ...A[2].songs.slice(0, 1),
  ...A[3].songs,
];
let order = mix(picks),
  toast = '',
  undo = null,
  waiting = -1, // album whose songs are being fetched
  failed = -1, // album that could not be fetched
  name = '27 Dec shuffle';
const has = (s) => picks.includes(s);
const btn = (label, go, kind = '') =>
  `<button class="btn ${kind && `btn--${kind}`}" type="button" ${go ? `data-go="${go}"` : ''}>${label}</button>`;
const addBtn = (s) =>
  `<button class="add ${has(s) ? 'add--on' : ''}" type="button" data-song="${s.a}.${s.n}" aria-label="${has(s) ? 'Remove' : 'Add'} ${s.title}">${icon(has(s) ? 'check' : 'plus')}</button>`;
const addAlb = (a) => {
  const all = a.songs.every(has);
  if (a.i === waiting)
    return `<button class="add add--wait" type="button" aria-label="Stop adding ${a.name}">${icon('x')}</button>`;
  if (!all && a.songs.some(has))
    return `<button class="add" type="button" data-album="${a.i}" aria-label="Add the rest of ${a.name}">${icon('plus')}</button>`;
  return `<button class="add ${all ? 'add--on' : ''}" type="button" data-album="${a.i}" aria-label="${all ? 'Remove' : 'Add'} all ${a.songs.length} songs on ${a.name}">${icon(all ? 'check' : 'plus')}</button>`;
};
const row = (s, lead = cover(alb(s).h, s.a), end = addBtn(s), full = true) =>
  `<li class="row">${lead}<span class="row__text"><span class="name">${s.title}</span><span class="sub">${alb(s).artist}${full ? ` · ${alb(s).name}` : ''}</span></span>${end}</li>`;
const note = (h, body, act = '', bad = true) =>
  `<div class="note ${bad ? 'note--bad' : ''}" ${bad ? 'role="alert"' : ''}>${icon(bad ? 'alert' : 'info')}<div class="stack" style="--stack:var(--space-2)"><h2>${h}</h2><p>${body}</p>${act ? `<div class="btns">${act}</div>` : ''}</div></div>`;

const picksBody = () => {
  if (!picks.length)
    return `<div class="empty stack"><p><strong>Nothing picked yet.</strong></p><p class="muted">Tap the plus next to an album or song and it will wait for you here.</p></div>`;
  const groups = A.filter((a) => picks.some((s) => s.a === a.i));
  return `${strip(by(picks))}<ul>${groups
    .map((a) => {
      const n = a.songs.filter(has).length;
      return `<li class="row">${cover(a.h, a.i)}<span class="row__text"><span class="name">${n === 1 ? a.songs.find(has).title : a.name}</span><span class="sub">${n === 1 ? `1 song · ${a.artist}` : n === a.songs.length ? `Whole album · ${n} songs` : `${n} of ${a.songs.length} songs`}</span></span><button class="add add--plain" type="button" data-drop="${a.i}" aria-label="Remove ${n === 1 ? a.songs.find(has).title : `${a.name}, ${n} songs`}">${icon('x')}</button></li>`;
    })
    .join('')}</ul>`;
};
const picksHead = (h) =>
  `<div class="sec"><${h} ${h === 'h1' ? 'tabindex="-1"' : ''}>Your picks</${h}>${picks.length ? `<button class="btn btn--quiet" type="button" data-clear>Clear all</button>` : ''}</div>${picks.length ? `<p class="muted">${picks.length} songs</p>` : ''}`;
const side = () =>
  `<aside class="side panel stack" aria-label="Your picks">${picksHead('h2')}${picksBody()}${picks.length ? btn(`${icon('mix')} Shuffle ${picks.length} songs`, 'shuffle', 'primary') : ''}</aside>`;
const tray = () =>
  picks.length
    ? `<div class="tray" role="region" aria-label="Your picks"><div class="tray__in">${strip(by(picks))}<span><strong>${picks.length} songs</strong> picked</span>${btn('Review picks', 'picks', 'primary')}</div></div>`
    : '';
const find = (inner) => ({
  cls: 'has-side has-tray',
  html: `<div class="split"><div class="stack" style="--stack:var(--space-5)">${inner}</div>${side()}</div>`,
  after: tray(),
});
const tabs = (c) =>
  `<nav aria-label="Find music"><div class="tabs"><a href="#search" ${c ? '' : 'aria-current="page"'}>Search</a><a href="#playlists" ${c ? 'aria-current="page"' : ''}>Your playlists</a></div></nav>`;
const field = (v) =>
  `<h1 class="vh" tabindex="-1">Find music</h1>${tabs(0)}<div class="field"><label class="vh" for="q">Search artists, albums and songs</label>${icon('search')}<input id="q" type="search" value="${v}" placeholder="Artists, albums and songs" autocomplete="off">${v ? `<button class="add add--plain" type="button" aria-label="Clear search">${icon('x')}</button>` : ''}</div>`;
const partly = (a) => {
  if (a.i === failed)
    return `<span class="sub err">Not added. You seem to be offline.</span>`;
  const n = a.songs.filter(has).length;
  return n && n < a.songs.length
    ? `<span class="sub">${n} of ${a.songs.length} added</span>`
    : '';
};
const albumCard = (a) =>
  `<li class="album"><a href="#album" aria-hidden="true" tabindex="-1">${cover(a.h, a.i, 'cover--fill')}</a><div class="album__foot"><div><a class="name" href="#album">${a.name}</a><span class="sub">${a.artist}</span>${partly(a)}</div>${addAlb(a)}</div></li>`;
const albumHead = (a, extra = '') =>
  `<div class="head">${cover(a.h, a.i, 'cover--lg')}<div class="stack" style="--stack:var(--space-2)"><h1 tabindex="-1">${a.name}</h1><p>${a.artist}</p>${extra}</div></div>`;
const back = (to, label) =>
  `<a class="back" href="#${to}">${icon('back')} ${label}</a>`;
const signedOutWelcome = (extra = '', noToken = false) => ({
  top: '',
  html: `${extra}<div class="hero"><div class="stack" style="--stack:var(--space-5)">
  <h1 tabindex="-1">Playlists that feel properly shuffled</h1>
  <p class="lead">Pick the albums and songs you love. Playlister mixes them so songs from the same album stay well apart, then saves the result as a new playlist on Apple Music.</p>
  <p class="only"><strong>For Apple Music subscribers only.</strong> You need a paid Apple Music subscription to save playlists. It doesn’t work with other music services.</p>
  <div class="btns">${noToken ? btn('Try the demo', 'search', 'primary') : btn('Sign in to Apple Music', 'search', 'primary') + btn('Try the demo', 'search')}</div>
  <p class="small muted">${noToken ? 'Signing in isn’t switched on for this site yet. The demo has real music to search and does everything except save.' : 'Playlister reads your playlists so you can start from one, and adds the new ones you save. What you pick stays in this browser and is only sent to Apple. The demo needs no account and saves nothing.'}</p></div>
  <div class="compare"><div>${strip(by([...A[0].songs, ...A[1].songs, ...A[2].songs, ...A[3].songs]))}<p class="small muted">Four albums, one colour each, in album order</p></div><div>${strip(mix([...A[0].songs, ...A[1].songs, ...A[2].songs, ...A[3].songs]))}<p class="small"><strong>The same songs, mixed by Playlister</strong></p></div></div></div>
  <ol class="steps"><li><h2>1. Pick</h2><p class="muted">Search for albums and songs, or start from a playlist you already have.</p></li><li><h2>2. Shuffle</h2><p class="muted">See the new order. Not quite right? Shuffle again as often as you like.</p></li><li><h2>3. Save and listen</h2><p class="muted">Find it with your other playlists in the Music app, at home or in the car.</p></li></ol>`,
});
const saveBar = (save = 'Save playlist', dis = false) =>
  `<div class="tray"><div class="tray__in"><div class="btns">${dis ? '' : `<button class="btn" type="button" data-again>Shuffle again</button>`}<button class="btn btn--primary" type="button" ${dis ? 'aria-disabled="true"' : 'data-go="saved"'}>${save}</button></div></div></div>`;
// Always true, whatever the shuffle does. See "Shuffle" in the brief.
const spacing = (l) => {
  const g = gap(l);
  if (l.every((s) => s.a === l[0].a))
    return `${l.length} songs from one album, mixed.`;
  if (g === Infinity || g === 1) return `${l.length} songs, mixed.`;
  return `${l.length} songs. Songs from the same album are ${g === 2 ? 'never next to each other' : `always at least ${g} apart`}.`;
};
const shuffle = ({
  top = '',
  saving = false,
  err = '',
  order: list = order,
} = {}) => ({
  cls: 'has-tray',
  html: `${back('picks', 'Your picks')}<div class="split split--shuffle"><div class="stack">
  <h1 tabindex="-1">Here’s your mix</h1><p>${spacing(list)}</p>${strip(list)}
  ${top}<div class="stack" style="--stack:var(--space-1)"><label for="pn"><strong>Playlist name</strong></label><input class="input" id="pn" value="${err ? '' : name}" ${err ? 'aria-invalid="true" aria-describedby="pe ph"' : 'aria-describedby="ph"'}>${err ? `<p class="err small" id="pe"><strong>Give your playlist a name so you can find it later.</strong></p>` : ''}<p class="small muted" id="ph">This saves as a new playlist. Your other playlists stay as they are.</p></div>
  <details><summary>1 repeat left out ${icon('down')}</summary><p class="small">“Wildflower Motorway” is on both Wildflower Motorway and The Best of June & the Lanterns. Left out the one on The Best of June & the Lanterns.</p></details>${saveBar(saving ? 'Saving…' : 'Save playlist', saving)}</div>
  <div><h2 class="vh">Song order</h2><ol>${list.map((s, i) => row(s, `<span class="num">${i + 1}</span>${cover(alb(s).h, s.a)}`, '')).join('')}</ol></div></div>`,
});
const lists = ['Sunday roast', 'Road trip', '20 Dec shuffle'];

const S = {
  welcome: ['Welcome', () => signedOutWelcome()],
  'welcome-notoken': [
    'Welcome: sign-in not switched on (demo only)',
    () => signedOutWelcome('', true),
  ],
  'welcome-cancelled': [
    'Welcome: sign-in cancelled',
    () =>
      signedOutWelcome(
        note(
          'You’re not signed in',
          'The sign-in window closed before it finished. Try again when you’re ready.',
          '',
          false,
        ),
      ),
  ],
  'welcome-nosub': [
    'Welcome: no subscription',
    () =>
      signedOutWelcome(
        note(
          'This account has no Apple Music subscription',
          'Playlister needs one to save playlists. If you subscribe with a different Apple account, sign in with that one.',
          btn('Use a different account') + btn('Try the demo', 'search'),
        ),
      ),
  ],
  start: [
    'Find: before searching',
    () =>
      find(
        `${field('')}<div class="empty stack text"><h2>What do you want to hear?</h2><p class="muted">Search for an artist, album or song. Add as many as you like, then shuffle them together.</p><p>Or <a href="#playlists">start from one of your playlists</a>.</p></div>`,
      ),
  ],
  search: [
    'Find: results',
    () =>
      find(`${field('lanterns')}<div class="chips" role="group" aria-label="Show">${['All', 'Artists', 'Albums', 'Songs'].map((c, i) => `<button class="chip" type="button" aria-pressed="${!i}">${c}</button>`).join('')}</div>
    <section class="stack"><h2>Artists</h2><ul><li class="row"><span class="avatar" aria-hidden="true">J</span><span class="row__text"><a class="name" href="#artist">June & the Lanterns</a><span class="sub">Artist</span></span></li></ul></section>
    <section class="stack"><div class="sec"><h2>Albums</h2>${btn('Show all albums', '', 'quiet')}</div><ul class="albums">${[3, 4, 0, 2].map((i) => albumCard(A[i])).join('')}</ul></section>
    <section class="stack"><div class="sec"><h2>Songs</h2>${btn('Show all songs', '', 'quiet')}</div><ul>${[A[3].songs[1], A[4].songs[1], A[2].songs[2], A[1].songs[6]].map((s) => row(s)).join('')}</ul></section>`),
  ],
  'search-loading': [
    'Find: searching',
    () =>
      find(
        `${field('lanterns')}<p role="status" class="muted">Searching…</p><ul>${"<li class='row'><span class='skel' style='width:3rem;height:3rem'></span><span class='row__text'><span class='skel' style='display:block;width:60%;height:1rem;margin-bottom:.5rem'></span><span class='skel' style='display:block;width:40%;height:.8rem'></span></span></li>".repeat(5)}</ul>`,
      ),
  ],
  'search-none': [
    'Find: no results',
    () =>
      find(
        `${field('lantrens')}<div class="empty stack text" role="status"><h2>Nothing found for “lantrens”</h2><p class="muted">Check the spelling, or try just the artist’s name.</p></div>`,
      ),
  ],
  'search-offline': [
    'Find: offline',
    () =>
      find(
        `${field('lanterns')}${note('You’re offline', 'Your picks are safe. Search again when you’re back online.', btn('Try again'))}`,
      ),
  ],
  'search-busy': [
    'Find: too many searches',
    () =>
      find(
        `${field('lanterns')}${note('Apple is asking us to slow down', 'That was a lot of searches in a short time. We’ll try again by itself in about 30 seconds.', '', false)}`,
      ),
  ],
  expired: [
    'Find: sign-in expired',
    () =>
      find(
        `${note('Please sign in again', 'Apple signs you out every so often. Your picks are safe and will be here when you’re back.', btn('Sign in to Apple Music', 'search', 'primary'), false)}${field('')}`,
      ),
  ],
  'site-problem': [
    'Find: site’s Apple token expired',
    () =>
      find(
        `${note('Playlister can’t reach Apple Music', 'This is a problem with the site, not with your account. Your picks are safe. Please tell the person who runs Playlister.', btn('Try again'))}${field('')}`,
      ),
  ],
  'went-wrong': [
    'Find: something else failed',
    () =>
      find(
        `${note('Something went wrong', 'Your picks are safe. Try again in a moment.', btn('Try again'))}${field('')}`,
      ),
  ],
  artist: [
    'Artist',
    () =>
      find(
        `${back('search', 'Search')}<div class="stack"><h1 tabindex="-1">June & the Lanterns</h1><p class="muted">2 albums, newest first</p></div><ul class="albums">${albumCard(A[4])}${albumCard(A[3])}</ul>`,
      ),
  ],
  album: [
    'Album',
    () => {
      const a = A[2],
        n = a.songs.filter(has).length;
      return find(
        `${back('search', 'Search')}<div class="head">${cover(a.h, 2, 'cover--lg')}<div class="stack" style="--stack:var(--space-2)"><h1 tabindex="-1">${a.name}</h1><p><a href="#search">${a.artist}<span class="vh">, search for this artist</span></a></p><p class="muted">${a.year} · ${a.songs.length} songs</p>${n === a.songs.length ? `<div class="btns"><button class="btn" type="button" data-album="2">${icon('check')} All ${n} added. Remove</button></div>` : `<div class="btns"><button class="btn btn--primary" type="button" data-album="2">${icon('plus')} ${n ? `Add the other ${a.songs.length - n} songs` : `Add all ${a.songs.length} songs`}</button></div>`}</div></div><ol>${a.songs.map((s) => row(s, `<span class="num">${s.n}</span>`, addBtn(s), false)).join('')}</ol>`,
      );
    },
  ],
  'album-adding': [
    'Artist: adding an album (waiting)',
    () => {
      waiting = 4;
      const r = S.artist[1]();
      waiting = -1;
      return r;
    },
  ],
  'album-add-failed': [
    'Artist: an album could not be added',
    () => {
      failed = 4;
      const r = S.artist[1]();
      failed = -1;
      return r;
    },
  ],
  'artist-loading': [
    'Artist: loading',
    () =>
      find(
        `${back('search', 'Search')}<div class="stack"><h1 tabindex="-1">June & the Lanterns</h1><p role="status" class="muted">Loading albums…</p></div><ul class="albums" aria-hidden="true">${'<li><span class="skel" style="display:block;aspect-ratio:1"></span></li>'.repeat(6)}</ul>`,
      ),
  ],
  'album-loading': [
    'Album: loading',
    () =>
      find(
        `${back('search', 'Search')}${albumHead(A[2], '<p role="status" class="muted">Loading songs…</p>')}<ul aria-hidden="true">${"<li class='row'><span class='skel' style='width:60%;height:1rem'></span></li>".repeat(6)}</ul>`,
      ),
  ],
  'album-offline': [
    'Album: offline',
    () =>
      find(
        `${back('search', 'Search')}${albumHead(A[2])}${note('You’re offline', 'Your picks are safe. Try again when you’re back online.', btn('Try again'))}`,
      ),
  ],
  'album-busy': [
    'Album: too many requests',
    () =>
      find(
        `${back('search', 'Search')}${albumHead(A[2])}${note('Apple is asking us to slow down', 'Your picks are safe. Wait a minute, then try again.', btn('Try again'), false)}`,
      ),
  ],
  playlists: [
    'Your playlists',
    () =>
      find(
        `<h1 class="vh" tabindex="-1">Your playlists</h1>${tabs(1)}<p class="text">Add a playlist’s songs to your picks, then shuffle them properly. The original playlist won’t change.</p><ul>${lists.map((n, i) => `<li class="row">${cover(40 + i * 137.5, i + 1)}<span class="row__text"><span class="name">${n}</span></span><button class="btn" type="button" data-go="playlist-loading" aria-label="Add ${n}">Add</button></li>`).join('')}</ul>`,
      ),
  ],
  'playlist-loading': [
    'Your playlists: adding a long one',
    () =>
      find(
        `<h1 class="vh" tabindex="-1">Your playlists</h1>${tabs(1)}<div class="panel stack"><h2>Adding “Road trip”</h2><label for="pg">100 of 214 songs</label><progress id="pg" max="214" value="100"></progress>${btn('Stop', 'playlists')}</div>`,
      ),
  ],
  'playlist-added': [
    'Your playlists: added, some unavailable',
    () =>
      find(
        `<h1 class="vh" tabindex="-1">Your playlists</h1>${tabs(1)}${note('Added 209 songs from “Road trip”', '2 were already in your picks. 3 can’t be used. They may be videos, or songs that aren’t on Apple Music:', '', false)}<ul>${['Slow Weather (Demo)', 'Postcards (Live 2011)', 'Untitled 4'].map((t) => `<li class="row"><span class="row__text"><span class="name">${t}</span><span class="sub">No longer available</span></span></li>`).join('')}</ul>`,
      ),
  ],
  'playlist-failed': [
    'Your playlists: adding failed',
    () =>
      find(
        `<h1 class="vh" tabindex="-1">Your playlists</h1>${tabs(1)}${note('“Road trip” wasn’t added', 'You seem to be offline. Your picks haven’t changed. Try again when you’re back online.', btn('Try again'))}`,
      ),
  ],
  'playlist-empty': [
    'Your playlists: an empty one',
    () =>
      find(
        `<h1 class="vh" tabindex="-1">Your playlists</h1>${tabs(1)}${note('Nothing to add', '“Road trip” has no songs in it.', '', false)}`,
      ),
  ],
  'playlists-none': [
    'Your playlists: none',
    () =>
      find(
        `<h1 class="vh" tabindex="-1">Your playlists</h1>${tabs(1)}<div class="empty stack text"><h2>No playlists yet</h2><p class="muted">Playlists you make in the Music app show up here. For now, search for some music to get going.</p>${btn('Search for music', 'start', 'primary')}</div>`,
      ),
  ],
  picks: [
    'Your picks (phone screen)',
    () => ({
      cls: picks.length ? 'has-tray' : '',
      html: `<div class="text stack">${back('search', 'Add more music')}${picksHead('h1')}${picksBody()}</div>`,
      after: picks.length
        ? `<div class="tray"><div class="tray__in"><div class="btns">${btn(`${icon('mix')} Shuffle ${picks.length} songs`, 'shuffle', 'primary')}</div></div></div>`
        : '',
    }),
  ],
  shuffle: ['Shuffle', () => shuffle()],
  'shuffle-lopsided': [
    'Shuffle: mostly one album',
    () =>
      shuffle({
        order: mix([...A[0].songs, ...A[2].songs.slice(0, 3)]),
        top: note(
          'Mostly one album',
          'More than half of these songs are from Harbour Lights, so a few will play close together. Adding other music spreads them out.',
          btn('Add more music', 'search'),
          false,
        ),
      }),
  ],
  'shuffle-noname': ['Shuffle: no name', () => shuffle({ err: 1 })],
  saving: ['Shuffle: saving', () => shuffle({ saving: true })],
  'save-failed': [
    'Shuffle: save failed',
    () =>
      shuffle({
        top: note(
          'Your playlist wasn’t saved',
          'You seem to be offline. This mix and its name are still here, so you can save again when you’re back online.',
        ),
      }),
  ],
  'save-busy': [
    'Shuffle: Apple refused, too many requests',
    () =>
      shuffle({
        top: note(
          'Your playlist wasn’t saved',
          'Apple is asking us to slow down. Wait a minute, then save again. This mix and its name are still here.',
        ),
      }),
  ],
  'save-nosub': [
    'Shuffle: no subscription',
    () =>
      shuffle({
        top: note(
          'Your playlist wasn’t saved',
          'This account has no Apple Music subscription, and Playlister needs one to save. If you subscribe with a different Apple account, sign in with that one. This mix and its name will still be here.',
          btn('Use a different account'),
        ),
      }),
  ],
  'save-unsure': [
    'Shuffle: save may have worked',
    () =>
      shuffle({
        top: note(
          'We can’t tell if that saved',
          'The connection dropped partway. Look for “27 Dec shuffle” in the Music app before you save again, or you could end up with two.',
        ),
      }),
  ],
  'save-partial': [
    'Shuffle: partly saved',
    () =>
      shuffle({
        top: note(
          'Only the first 100 of 214 songs were saved',
          '“27 Dec shuffle” is on Apple Music but stops early. Save again to make a complete playlist called “27 Dec shuffle 2”, then delete the short one in the Music app.',
        ),
      }),
  ],
  saved: [
    'Saved',
    () => ({
      html: `<div class="text stack" style="--stack:var(--space-5)"><div class="stack" style="--stack:var(--space-2)"><h1 tabindex="-1">“${name}” is saved</h1><p>${order.length} songs on Apple Music, in the order you saw.</p></div>${strip(order)}
    <h2>When you play it</h2><ol class="howto"><li><div><strong>Find it in the Music app</strong><p class="muted">Look in your library, under Playlists. It can take a few minutes to appear.</p></div></li><li><div><strong>Make sure shuffle is off</strong><p class="muted">Press Play, not Shuffle. In the car, check that the shuffle button isn’t lit. If it’s on, Apple mixes the songs again and you lose this order.</p></div></li><li><div><strong>Clear out old ones when you like</strong><p class="muted">Every save makes a new playlist. Playlister can’t delete them, so remove any you’ve finished with in the Music app.</p></div></li></ol>
    <div class="btns">${btn('Start a new mix', 'start', 'primary')}${btn('Shuffle these again', 'shuffle')}</div></div>`,
    }),
  ],
  'saved-demo': [
    'Saved: demo',
    () => ({
      html: `<div class="text stack" style="--stack:var(--space-5)"><h1 tabindex="-1">That’s the end of the demo</h1>${note('Nothing was saved to Apple Music', `Signed in for real, “${name}” would now be with your other playlists, in the order you saw.`, '', false)}${strip(order)}<p>When you play a real one, keep shuffle off in the Music app and in the car. Otherwise Apple mixes the songs again.</p><div class="btns">${btn('Start a new mix', 'start', 'primary')}${btn('Leave demo', 'welcome')}</div></div>`,
    }),
  ],
};

const app = document.getElementById('app'),
  sel = document.getElementById('mock-screen');
sel.innerHTML = Object.entries(S)
  .map(([k, [t]]) => `<option value="${k}">${t}</option>`)
  .join('');
const q = new URLSearchParams(location.search);
if (q.has('shot')) document.body.classList.add('shot');
if (q.get('theme')) document.documentElement.dataset.theme = q.get('theme');
if (q.has('empty')) picks = [];
let key;
function render(focus) {
  // Taken from the list, never from the address, because it goes into the HTML
  key = Object.keys(S).find((k) => k === location.hash.slice(1)) ?? 'welcome';
  sel.value = key;
  const r = S[key][1](),
    wel = key.startsWith('welcome'),
    demo = key === 'saved-demo' || q.has('demo');
  app.className = r.cls || '';
  app.innerHTML = `<a class="skip" href="#${key}" data-skip>Skip to content</a>${demo && !wel ? `<div class="demo" role="region" aria-label="Demo"><span><strong>Demo.</strong> Nothing is saved to Apple Music.</span><button type="button" data-go="welcome">Leave demo</button></div>` : ''}
  <header class="top"><a class="brand" href="#${wel ? 'welcome' : 'search'}">${mark}Playlister</a>${wel || demo ? '' : btn('Sign out', 'welcome', 'quiet')}</header><main>${r.html}</main>
  ${r.after || ''}<div role="status">${toast ? `<div class="toast"><span>${toast}</span>${undo ? `<button type="button" data-undo>Undo</button>` : ''}<button type="button" data-hush aria-label="Dismiss">${icon('x')}</button></div>` : ''}</div>
  <footer class="foot stack" style="--stack:var(--space-1)"><p>Playlister is an independent website for Apple Music subscribers. It is not affiliated with, authorised, sponsored or otherwise approved by Apple Inc.</p><p>Apple and Apple Music are trademarks of Apple Inc., registered in the U.S. and other countries and regions.</p></footer>`;
  if (focus) {
    scrollTo(0, 0);
    app.querySelector('h1')?.focus({ preventScroll: true });
  }
}
const change = (next, msg) => {
  const was = picks;
  undo = () => {
    picks = was;
  };
  picks = next;
  toast = msg;
};
addEventListener('hashchange', () => {
  toast = '';
  undo = null;
  if (location.hash === '#shuffle') order = mix(picks);
  render(true);
});
sel.onchange = () => {
  location.hash = sel.value;
};
document.getElementById('mock-theme').onchange = (e) => {
  document.documentElement.dataset.theme = e.target.value;
};
app.addEventListener('click', (e) => {
  const b = e.target.closest('button, [data-skip]');
  if (!b) return;
  const d = b.dataset,
    sig = ['song', 'album', 'drop'].find((k) => k in d);
  if ('skip' in d) {
    e.preventDefault();
    app.querySelector('h1').focus();
    return;
  }
  if (d.go) {
    location.hash = d.go;
    return;
  }
  if (d.song) {
    const [a, n] = d.song.split('.'),
      s = A[a].songs[n - 1];
    has(s)
      ? change(
          picks.filter((p) => p !== s),
          `Removed “${s.title}”`,
        )
      : change([...picks, s], `Added “${s.title}”`);
  } else if (d.album) {
    const a = A[d.album];
    a.songs.every(has)
      ? change(
          picks.filter((p) => p.a !== a.i),
          `Removed “${a.name}”`,
        )
      : change([...new Set([...picks, ...a.songs])], `Added “${a.name}”`);
  } else if (d.drop)
    change(
      picks.filter((p) => p.a !== +d.drop),
      `Removed “${A[d.drop].name}”`,
    );
  else if ('clear' in d) change([], `Cleared ${picks.length} songs`);
  else if ('again' in d) {
    order = mix(picks);
    toast = 'Shuffled again';
    undo = null;
  } else if ('undo' in d) {
    undo();
    toast = 'Put back';
    undo = null;
  } else if ('hush' in d) {
    toast = '';
    undo = null;
  } else return;
  render();
  (sig
    ? app.querySelector(`[data-${sig}="${CSS.escape(d[sig])}"]`)
    : app.querySelector('again' in d ? '[data-again]' : 'h1')
  )?.focus({ preventScroll: true });
});
render();
