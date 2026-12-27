import { useStore, useStores } from '../stores.ts';
import { colourPicks, type PickColours } from './colours.ts';
import type { Pick } from './picks.ts';

/** Every cover on the screen needs the same answer. */
const known = new WeakMap<readonly Pick[], PickColours>();

export function usePickColours(): PickColours {
  const { items } = useStore(useStores().picks).picks;
  let colours = known.get(items);
  if (!colours) {
    colours = colourPicks(items.map(({ song }) => song));
    known.set(items, colours);
  }
  return colours;
}
