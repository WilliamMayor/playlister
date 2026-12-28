import { ChevronDown } from 'lucide-react';
import { useState } from 'react';
import { describeOptions } from '../mix/leftOut.ts';
import type { Mix } from '../mix/mix.ts';
import { useStore, useStores } from '../stores.ts';
import { LeaveOutChoices } from './LeaveOut.tsx';
import { ShuffleMethodChoices } from './ShuffleMethodChoices.tsx';

interface ShuffleOptionsProps {
  mix: Mix;
  /** Too little is left to shuffle, so only what brings songs back shows. */
  isTooFew: boolean;
}

/**
 * Closed to begin with, so that the songs start higher up on a phone. With too
 * few songs it is held open without its heading, rather than drawn another way,
 * so that the choice she has just made keeps focus.
 */
export function ShuffleOptions({ mix, isTooFew }: ShuffleOptionsProps) {
  const { leaveOut, method } = useStore(useStores().mix);
  const [isOpen, setIsOpen] = useState(false);
  return (
    <details
      className="options"
      open={isTooFew || isOpen}
      onToggle={({ currentTarget }) => setIsOpen(currentTarget.open)}
    >
      <summary hidden={isTooFew}>
        Shuffle options <ChevronDown className="icon" />
        <span className="now">{describeOptions(leaveOut, method)}</span>
      </summary>
      <div className="stack">
        {!isTooFew && <ShuffleMethodChoices mix={mix} />}
        <LeaveOutChoices mix={mix} />
      </div>
    </details>
  );
}
