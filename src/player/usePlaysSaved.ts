import { useSyncExternalStore } from 'react';
import { useStore, useStores } from '../stores.ts';

/** Whether the mix she saved is the one playing or paused. */
export function usePlaysSaved(): boolean {
  const { mix, player } = useStores();
  const { mix: current, lastSave } = useStore(mix);
  const isSaved = lastSave !== undefined && lastSave.songs === current?.on;
  return useSyncExternalStore(
    player.subscribe,
    () => isSaved && player.get().current !== undefined,
  );
}
