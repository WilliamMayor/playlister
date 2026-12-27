import { X } from 'lucide-react';
import { useLayoutEffect, useRef } from 'react';
import { useStore, useStores } from '../stores.ts';
import { focusHeading } from './focus.ts';
import { Spoken } from './Spoken.tsx';

/** The latest change to her picks. It has no timer, so she can take her time. */
export function Toast() {
  const { picks } = useStores();
  const { notice } = useStore(picks);

  const toast = useRef<HTMLDivElement>(null);

  // It can arrive after she has tabbed on, and cover where she is. Otherwise
  // the page stays put: she may have scrolled away from the focused control,
  // and :focus-visible matches a text box even if she tapped it.
  useLayoutEffect(() => {
    const focused = document.activeElement;
    if (!notice || !toast.current || !focused?.matches('main :focus-visible')) {
      return;
    }
    const message = toast.current.getBoundingClientRect();
    const control = focused.getBoundingClientRect();
    if (control.bottom > message.top && control.top < message.bottom) {
      focused.scrollIntoView({ block: 'nearest' });
    }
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
