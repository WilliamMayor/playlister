import { BackToSearch } from '../ui/BackToSearch.tsx';

/** Until #dht. */
export function ShuffleScreen() {
  return (
    <div className="stack">
      <BackToSearch label="Add more music" />
      <h1 tabIndex={-1}>Shuffle</h1>
      <p>This part isn’t built yet. Your picks are safe.</p>
    </div>
  );
}
