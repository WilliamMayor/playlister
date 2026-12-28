import { Info, TriangleAlert, X } from 'lucide-react';
import { type ReactNode, useEffect, useRef } from 'react';
import { useStores } from '../stores.ts';

interface NoteProps {
  title?: string | undefined;
  children?: ReactNode;
  /** A list that the text introduces. */
  list?: ReactNode;
  /** Buttons. */
  actions?: ReactNode;
  /** Information rather than a problem. */
  isInformation?: boolean | undefined;
  /** Adds a Dismiss button. */
  onDismiss?: () => void;
}

export function Note({
  title,
  children,
  list,
  actions,
  isInformation,
  onDismiss,
}: NoteProps) {
  const { announce } = useStores();
  const body = useRef<HTMLParagraphElement>(null);
  const announced = useRef<string>(undefined);

  // Screen readers speak a new alert, but not reliably a new status.
  useEffect(() => {
    if (!isInformation) return;
    const words = body.current?.textContent ?? '';
    const text = title ? `${title}. ${words}` : words;
    if (text === announced.current) return;
    announced.current = text;
    announce(text);
  });

  const Icon = isInformation ? Info : TriangleAlert;
  return (
    <div
      className={`note ${isInformation ? '' : 'note--bad'}`}
      role={isInformation ? undefined : 'alert'}
    >
      <Icon className="icon" />
      <div className="stack stack--2">
        {title && <h2>{title}</h2>}
        {children && <p ref={body}>{children}</p>}
        {list}
        {actions && <div className="btns">{actions}</div>}
      </div>
      {onDismiss && (
        <button
          className="add add--plain"
          type="button"
          aria-label="Dismiss"
          onClick={onDismiss}
        >
          <X className="icon" />
        </button>
      )}
    </div>
  );
}
