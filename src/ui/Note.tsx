import { Info, TriangleAlert } from 'lucide-react';
import { type ReactNode, useEffect, useRef } from 'react';
import { useStores } from '../stores.ts';

interface NoteProps {
  title: string;
  children?: ReactNode;
  /** A list that the text introduces. */
  list?: ReactNode;
  /** Buttons. */
  actions?: ReactNode;
  /** Information rather than a problem. */
  isInformation?: boolean | undefined;
}

export function Note({
  title,
  children,
  list,
  actions,
  isInformation,
}: NoteProps) {
  const { announce } = useStores();
  const body = useRef<HTMLParagraphElement>(null);
  const announced = useRef<string>(undefined);

  // Screen readers speak a new alert, but not reliably a new status.
  useEffect(() => {
    if (!isInformation) return;
    const text = `${title}. ${body.current?.textContent ?? ''}`;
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
        <h2>{title}</h2>
        {children && <p ref={body}>{children}</p>}
        {list}
        {actions && <div className="btns">{actions}</div>}
      </div>
    </div>
  );
}
