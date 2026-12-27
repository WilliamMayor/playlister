import { BackToSearch } from '../ui/BackToSearch.tsx';
import { YourPicks } from '../ui/YourPicks.tsx';

/** Only for narrow windows. Wider ones have the picks beside the search. */
export function PicksScreen() {
  return (
    <div className="text stack">
      <BackToSearch label="Add more music" />
      <YourPicks headingLevel={1} />
    </div>
  );
}
