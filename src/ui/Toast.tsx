import { X } from 'lucide-react';
import { useLayoutEffect, useRef } from 'react';
import { useStore, useStores } from '../stores.ts';
import { focusHeading, revealFocused } from './focus.ts';
import { Spoken } from './Spoken.tsx';

/** The latest change to her picks. It has no timer, so she can take her time. */
export function Toast() {
  const { picks, mix } = useStores();
  const { notice: latest } = useStore(picks);
  const { isSaving } = useStore(mix);
  // Undo can't put back an earlier mix while this one is being saved.
  const notice = latest?.onUndo && isSaving ? undefined : latest;

  const toast = useRef<HTMLDivElement>(null);

  // It can arrive after she has tabbed on, and cover where she is.
  useLayoutEffect(() => {
    if (notice && toast.current) revealFocused(toast.current);
  }, [notice]);

  return (
    <div role="status">
      {notice && (
        <div className="toast" ref={toast}>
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
