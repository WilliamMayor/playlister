import type { MusicFailure } from '../music/errors.ts';
import type { MusicService } from '../music/service.ts';
import type { Song } from '../music/types.ts';
import { albumStatus, pickedIds } from '../picks/picks.ts';
import type { PicksStore } from '../picks/picksStore.ts';
import type { RandomSource } from '../shuffle/random.ts';
import type { ShuffleMethod } from '../shuffle/shuffle.ts';
import { createStore, type ReadableStore } from '../store.ts';
import { failureFrom } from '../ui/failureWords.ts';
import { shuffledAgain } from './leftOut.ts';
import {
  copyIds,
  hasTooFew,
  type LeaveOut,
  type Mix,
  matchPicks,
  savedAlbums,
  shuffleMix,
  tooFewOnWords,
  turnOff,
  updateMix,
} from './mix.ts';
import { suggestName, unusedName } from './names.ts';
import {
  loadLeaveOut,
  loadMethod,
  loadMix,
  loadSaving,
  type MixStorage,
  saveLeaveOut,
  saveMethod,
  saveMix,
  storeSaving,
} from './storedMix.ts';

/** Failures that leave something on Apple Music for her to look for. */
export type KeptFailure =
  | { kind: 'save-unconfirmed'; name: string }
  | {
      kind: 'partial-save';
      name: string;
      /** What the name box was changed to. */
      nextName: string;
      saved: number;
      total: number;
    };

export type SaveFailure =
  Exclude<MusicFailure, { kind: KeptFailure['kind'] }> | KeptFailure;

export interface LastSave {
  name: string;
  /** In the order saved. The same list as the mix's `on`, until a reload. */
  songs: readonly Song[];
  albums: Mix['albums'];
}

/** An album or playlist that was still loading when she shuffled. */
export interface MissingMusic {
  id: string;
  title: string;
  isPlaylist: boolean;
  /** `none` if there is nothing to say, such as when it failed or was undone. */
  state: 'loading' | 'arrived' | 'none';
}

export interface MixState {
  /** May have too few songs to save: see `hasTooFew` and `tooFewOnWords`. */
  mix: Mix | undefined;
  /** Kept until she changes it, even after starting over or signing out. */
  leaveOut: LeaveOut;
  /** How to shuffle. Kept for as long as `leaveOut`. */
  method: ShuffleMethod;
  /** What is in the name box. */
  name: string;
  isNameTyped: boolean;
  missing: readonly MissingMusic[];
  isSaving: boolean;
  /** How many saves have started, to tell two identical failures apart. */
  saveCount: number;
  failure: SaveFailure | undefined;
  lastSave: LastSave | undefined;
  /** How a save ended needs saying on whichever screen she is on. */
  hasNews: boolean;
  /** The name of a playlist that was being saved when the page closed. */
  interrupted: string | undefined;
  /** Names a new playlist shouldn't be given. */
  usedNames: readonly string[];
}

export interface MixStore extends ReadableStore<MixState> {
  /** Always makes a new order. Does nothing while saving. */
  shuffle(): void;
  /**
   * Changes one choice of what to leave out. Makes a new order, unless it would
   * have the same songs. Does nothing while saving.
   */
  setLeaveOut(choice: keyof LeaveOut, isOn: boolean): void;
  /**
   * Changes how songs are shuffled, and makes a new order that way. Does nothing
   * while saving, or if it is the method in use.
   */
  setMethod(method: ShuffleMethod): void;
  /**
   * Turns a song in the mix on or off, along with any copies of it. The order
   * stays. Does nothing while saving.
   */
  setOn(song: Song, isOn: boolean): void;
  /**
   * Makes a mix of other picks, with a name of its own. Returns a function that
   * goes back to the mix and name before it. Does nothing while saving.
   */
  startFresh(): () => void;
  /**
   * Call when Shuffle is shown. Keeps the order, unless her picks, what she
   * leaves out or how she shuffles have changed.
   */
  open(): void;
  /** Call when any other screen is shown. */
  close(): void;
  setName(name: string): void;
  /** Does nothing if already saving, or without a name or enough songs. */
  save(): void;
  dismissFailure(): void;
  /** Also forgets the failure, if that was the news. */
  dismissNews(): void;
  dismissInterrupted(): void;
  /** Another tab may have finished the save, or dismissed the message. */
  recheckInterrupted(): void;
  /** Call when a save left behind by signing out turns out to have worked. */
  confirmInterrupted(name: string): void;
  /** Forgets the mix and the last save, and clears her picks. */
  startOver(): void;
  /**
   * Call when another store takes over. A save still running then leaves what
   * is stored alone, except to record that it worked.
   */
  stop(): void;
}

interface MixOptions {
  storage: MixStorage | undefined;
  announce(text: string): void;
  /** Saved, while Shuffle is still open. */
  onSaved(): void;
  /** A save worked after `stop`. */
  onLateSave(name: string): void;
  random?: RandomSource;
  today?: () => Date;
}

export function createMixStore(
  service: Pick<MusicService, 'createPlaylist'>,
  picks: Pick<PicksStore, 'get' | 'subscribe' | 'clear' | 'setOff'>,
  {
    storage,
    announce,
    onSaved,
    onLateSave,
    random = Math.random,
    today = () => new Date(),
  }: MixOptions,
): MixStore {
  const stored = loadMix(storage);
  const interrupted = loadSaving(storage);
  const store = createStore<MixState>({
    mix: stored?.mix,
    leaveOut: loadLeaveOut(storage),
    method: loadMethod(storage),
    name: stored?.name ?? '',
    isNameTyped: stored?.isNameTyped ?? false,
    missing: (stored?.missing ?? []).map((album) => ({
      ...album,
      state: 'none',
    })),
    isSaving: false,
    saveCount: 0,
    failure: stored?.failure,
    lastSave: stored?.lastSave,
    // She may not have seen it, and the playlist could be there.
    hasNews: stored?.failure?.kind === 'save-unconfirmed',
    interrupted,
    usedNames: withName(stored?.usedNames ?? [], interrupted),
  });
  let isOpen = false;
  /** Saved, and about to leave Shuffle. */
  let hasSaved = false;
  let isStopped = false;

  /** For what a reload doesn't keep. */
  const show = (changes: Partial<MixState>) =>
    store.set({ ...store.get(), ...changes });

  function update(changes: Partial<MixState>) {
    show(changes);
    const { failure, missing, ...state } = store.get();
    saveMix(storage, {
      usedNames: state.usedNames,
      mix: state.mix,
      name: state.name,
      isNameTyped: state.isNameTyped,
      missing: missing.map(({ id, title, isPlaylist }) => ({
        id,
        title,
        isPlaylist,
      })),
      lastSave: state.lastSave,
      failure: failure && isKept(failure) ? failure : undefined,
    });
  }

  function findLoading(): MissingMusic[] {
    const { adding, playlistAdd } = picks.get();
    const loading = [...adding.values()].map(
      ({ id, title }): MissingMusic => ({
        id,
        title,
        isPlaylist: false,
        state: 'loading',
      }),
    );
    if (playlistAdd?.state === 'adding') {
      const { id, name: title } = playlistAdd.playlist;
      loading.push({ id, title, isPlaylist: true, state: 'loading' });
    }
    return loading;
  }

  /** Its songs among her picks. For an album, none until she has them all. */
  function findSongIds({ id, title, isPlaylist }: MissingMusic) {
    const { picks: picked } = picks.get();
    if (isPlaylist) {
      return picked.items
        .filter(({ playlist }) => playlist?.id === id)
        .map(({ song }) => song.id);
    }
    const { state } = albumStatus(picked, { id, title, artist: '' });
    return (state === 'all' && picked.albums.get(id)?.songIds) || [];
  }

  /** Brings the mix up to date. Her picks can change on any screen. */
  function followPicks() {
    const { mix, isSaving } = store.get();
    if (!mix || isSaving) return;
    const next = matchPicks(mix, picks.get().picks.items);
    if (next !== mix) show({ mix: next });
    checkMissing();
  }

  /** Works out what the mix lacks. */
  function checkMissing() {
    const { mix, missing, isSaving } = store.get();
    if (!mix || isSaving) return;
    const loading = findLoading();
    const isSame = (a: MissingMusic) => (b: MissingMusic) =>
      a.id === b.id && a.isPlaylist === b.isPlaylist;
    // Music added later counts as a change to her picks, unless she can see the
    // mix, which must then stay as it is.
    const added = isOpen
      ? loading.filter((music) => !missing.some(isSame(music)))
      : [];

    const from = new Set(mix.from);
    const next = [...missing, ...added].map((music): MissingMusic => {
      if (loading.some(isSame(music))) return { ...music, state: 'loading' };
      const hasArrived = findSongIds(music).some((id) => !from.has(id));
      return { ...music, state: hasArrived ? 'arrived' : 'none' };
    });
    const hasChanged =
      added.length > 0 ||
      next.some(({ state }, index) => state !== missing[index]?.state);
    // There is no order to protect, nor a button to shuffle again.
    if (
      isOpen &&
      hasTooFew(mix) &&
      next.some(({ state }) => state === 'arrived')
    ) {
      shuffle();
      const { mix: latest } = store.get();
      if (latest && !hasTooFew(latest)) announce(shuffledAgain(latest));
      return;
    }
    if (hasChanged) update({ missing: next });
  }

  /** Whether her picks and choices are what the mix was made from. */
  function isCurrent({ from, leaveOut: madeWith, method }: Mix): boolean {
    const { leaveOut, method: chosen } = store.get();
    if (method !== chosen) return false;
    if (madeWith.live !== leaveOut.live) return false;
    if (madeWith.covers !== leaveOut.covers) return false;
    const ids = pickedIds(picks.get().picks);
    const late = store.get().missing.filter(({ state }) => state === 'arrived');
    const expected = new Set([...from, ...late.flatMap(findSongIds)]);
    return (
      expected.size === ids.size && [...expected].every((id) => ids.has(id))
    );
  }

  const pickedSongs = () => picks.get().picks.items.map(({ song }) => song);
  const idsOff = () =>
    new Set(
      picks
        .get()
        .picks.items.filter(({ isOff }) => isOff)
        .map(({ song }) => song.id),
    );

  function shuffle() {
    const { mix, leaveOut, method, isSaving } = store.get();
    const songs = pickedSongs();
    if (isSaving || songs.length === 0) return;
    replaceMix(shuffleMix(songs, random, leaveOut, method, mix, idsOff()));
  }

  function replaceMix(mix: Mix, changes: Partial<MixState> = {}) {
    const { name, isNameTyped, failure, usedNames, hasNews } = store.get();
    const { picks: picked } = picks.get();
    const keepsName = isNameTyped && name.trim() !== '';
    update({
      ...changes,
      mix,
      name: keepsName ? name : suggestName(picked.items, usedNames, today()),
      isNameTyped: keepsName,
      missing: findLoading(),
      failure: failure && isKept(failure) ? failure : undefined,
      hasNews: hasNews && !failure,
    });
  }

  function setLeaveOut(choice: keyof LeaveOut, isOn: boolean) {
    const { leaveOut: before, isSaving } = store.get();
    if (isSaving || before[choice] === isOn) return;
    const leaveOut = { ...before, [choice]: isOn };
    saveLeaveOut(storage, leaveOut);
    applyChoices({ leaveOut });
  }

  function setMethod(method: ShuffleMethod) {
    const { method: before, isSaving } = store.get();
    if (isSaving || before === method) return;
    saveMethod(storage, method);
    applyChoices({ method });
  }

  function applyChoices(
    changes: Partial<Pick<MixState, 'leaveOut' | 'method'>>,
  ) {
    const { mix, leaveOut, method } = { ...store.get(), ...changes };
    const songs = pickedSongs();
    if (!mix || songs.length === 0) {
      show(changes);
      return;
    }
    const next = updateMix(songs, random, leaveOut, method, mix, idsOff());
    if (next.songs === mix.songs) {
      update({ ...changes, mix: next, missing: findLoading() });
    } else {
      replaceMix(next, changes);
    }
  }

  function setOn(song: Song, isOn: boolean) {
    const { mix, isSaving } = store.get();
    if (!mix || isSaving) return;
    const off = new Set(mix.off);
    if (isOn) off.delete(song.id);
    else off.add(song.id);
    show({ mix: turnOff(mix, off) });
    // Kept with her picks, so it lasts for as long as the song is one of them.
    picks.setOff(copyIds(mix, song), !isOn);
  }

  function startFresh() {
    const earlier = store.get();
    const { items } = picks.get().picks;
    if (earlier.isSaving || items.length === 0) return () => {};
    // Only this kind is still true once there is another mix to save.
    const findUnconfirmed = ({ failure }: MixState) =>
      failure?.kind === 'save-unconfirmed' ? failure : undefined;
    update({
      mix: shuffleMix(pickedSongs(), random, earlier.leaveOut, earlier.method),
      name: suggestName(items, earlier.usedNames, today()),
      isNameTyped: false,
      missing: findLoading(),
      failure: findUnconfirmed(earlier),
      hasNews: earlier.hasNews && !earlier.failure,
    });

    return () => {
      const latest = store.get();
      if (latest.isSaving) return;
      const { mix, name, isNameTyped, missing, usedNames, failure } = earlier;
      const isNameSafe = latest.usedNames === usedNames;
      update({
        mix,
        name: isNameSafe ? name : unusedName(name, latest.usedNames),
        isNameTyped,
        missing,
        failure: findUnconfirmed(latest) ?? failure,
      });
      followPicks();
    };
  }

  function setInterrupted(name: string | undefined) {
    storeSaving(storage, name);
    update({ interrupted: name });
  }

  /** The newer store has its own mix, and may be saving it. */
  function recordLateSave(name: string) {
    if (loadSaving(storage) === name) {
      storeSaving(storage, undefined);
    }
    const latest = loadMix(storage);
    if (latest) {
      const usedNames = withName(latest.usedNames, name);
      saveMix(storage, { ...latest, usedNames });
    }
    onLateSave(name);
  }

  async function save() {
    const { mix, isSaving, saveCount } = store.get();
    const name = store.get().name.trim();
    if (!mix || hasTooFew(mix) || tooFewOnWords(mix)) return;
    if (!name || isSaving) return;
    update({
      isSaving: true,
      saveCount: saveCount + 1,
      failure: undefined,
      hasNews: false,
    });
    announce('Saving…');
    storeSaving(storage, name);
    try {
      await service.createPlaylist({
        name,
        songs: mix.on,
      });
      if (isStopped) {
        recordLateSave(name);
        return;
      }
      storeSaving(storage, undefined);
      const usedNames = withName(store.get().usedNames, name);
      update({
        // Until Saved is shown, another press would make a second playlist.
        isSaving: isOpen,
        lastSave: { name, songs: mix.on, albums: savedAlbums(mix) },
        usedNames,
        name: unusedName(name, usedNames),
        interrupted: undefined,
        hasNews: !isOpen,
      });
      if (isOpen) {
        hasSaved = true;
        onSaved();
      }
    } catch (error) {
      // She is still told to look for it, which is right for any failure.
      if (isStopped) return;
      storeSaving(storage, store.get().interrupted);
      update({
        isSaving: false,
        hasNews: !isOpen,
        ...describeFailure(failureFrom(error), name, mix),
      });
    }
    followPicks();
  }

  function describeFailure(
    failure: MusicFailure,
    name: string,
    mix: Mix,
  ): Partial<MixState> {
    const usedNames = withName(store.get().usedNames, name);
    switch (failure.kind) {
      case 'save-unconfirmed':
        return { failure: { kind: failure.kind, name }, usedNames };
      case 'partial-save': {
        const nextName = unusedName(name, usedNames);
        const saved = failure.saved.length;
        const total = mix.on.length;
        return {
          failure: { kind: failure.kind, name, nextName, saved, total },
          usedNames,
          name: nextName,
        };
      }
      default:
        return { failure };
    }
  }

  followPicks();
  const stopFollowingPicks = picks.subscribe(followPicks);

  return {
    get: store.get,
    subscribe: store.subscribe,
    shuffle,
    setLeaveOut,
    setMethod,
    setOn,
    startFresh,
    open() {
      isOpen = true;
      const { mix, isSaving, failure } = store.get();
      // A failure is shown here, but a success is on Saved.
      if (failure) show({ hasNews: false });
      if (!isSaving && !(mix && isCurrent(mix))) shuffle();
      checkMissing();
    },
    close() {
      isOpen = false;
      if (hasSaved) {
        hasSaved = false;
        show({ isSaving: false });
        followPicks();
      }
    },
    setName(name) {
      if (!store.get().isSaving) update({ name, isNameTyped: true });
    },
    save() {
      void save();
    },
    dismissFailure() {
      update({ failure: undefined });
    },
    dismissNews() {
      if (store.get().failure) update({ failure: undefined, hasNews: false });
      else show({ hasNews: false });
    },
    dismissInterrupted() {
      setInterrupted(undefined);
    },
    recheckInterrupted() {
      if (!loadSaving(storage)) show({ interrupted: undefined });
    },
    confirmInterrupted(name) {
      if (store.get().interrupted === name) show({ interrupted: undefined });
    },
    startOver() {
      if (store.get().isSaving) return;
      setInterrupted(undefined);
      update({
        mix: undefined,
        name: '',
        isNameTyped: false,
        missing: [],
        failure: undefined,
        lastSave: undefined,
        hasNews: false,
      });
      if (picks.get().picks.items.length > 0) {
        picks.clear({ outlivesScreen: true });
      }
    },
    stop() {
      isStopped = true;
      stopFollowingPicks();
    },
  };
}

function isKept(failure: SaveFailure): failure is KeptFailure {
  return failure.kind === 'save-unconfirmed' || failure.kind === 'partial-save';
}

function withName(
  names: readonly string[],
  name: string | undefined,
): readonly string[] {
  return name === undefined || names.includes(name) ? names : [...names, name];
}
