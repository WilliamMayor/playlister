import { useState } from 'react';

/**
 * The words of a message in a live region. A new message replaces the element
 * even if its words are the same, because screen readers only speak changes.
 */
export function Spoken({ message }: { message: { text: string } }) {
  const [latest, setLatest] = useState({ message, key: 0 });
  if (message !== latest.message) {
    setLatest({ message, key: latest.key + 1 });
  }
  return <span key={latest.key}>{message.text}</span>;
}
