import { useSyncExternalStore } from 'react';
import { useStore, useStores } from '../stores.ts';

/** Whether the mix she saved is the one playing or paused. */
export function usePlaysSaved(): boolean {
  const { mix, player } = useStores();
  const { lastSave } = useStore(mix);
  return useSyncExternalStore(player.subscribe, () => {
    const { songs, current } = player.get();
    return current !== undefined && lastSave?.songs === songs;
  });
}
