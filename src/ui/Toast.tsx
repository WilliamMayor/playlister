import { X } from 'lucide-react';
import { useLayoutEffect } from 'react';
import { useStore, useStores } from '../stores.ts';
import { focusHeading } from './focus.ts';
import { Spoken } from './Spoken.tsx';

/** The latest change to her picks. It has no timer, so she can take her time. */
export function Toast() {
  const { picks } = useStores();
  const { notice } = useStore(picks);

  // It can arrive after she has tabbed on, and would cover where she is. Only
  // for the keyboard: a page that moves under a finger is worse.
  useLayoutEffect(() => {
    const focused = document.activeElement;
    if (notice && focused?.matches('main :focus-visible')) {
      focused.scrollIntoView({ block: 'nearest' });
    }
  }, [notice]);

  return (
    <div role="status">
      {notice && (
        <div className="toast">
          <Spoken message={notice} />
          {notice.undo && (
            <button
              type="button"
              onClick={() => {
                picks.undo();
                focusHeading();
              }}
            >
              Undo
            </button>
          )}
          <button
            type="button"
            aria-label="Dismiss"
            onClick={() => {
              picks.dismissNotice();
              focusHeading();
            }}
          >
            <X className="icon" />
          </button>
        </div>
      )}
    </div>
  );
}
