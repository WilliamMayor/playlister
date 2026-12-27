import { ChevronLeft } from 'lucide-react';
import { hashFor } from '../router.ts';
import { useStore, useStores } from '../stores.ts';

/** Goes back to the search she had. */
export function BackToSearch({ label }: { label: string }) {
  const { settledTerm } = useStore(useStores().search);
  return (
    <a className="back" href={hashFor({ screen: 'search', term: settledTerm })}>
      <ChevronLeft className="icon" /> {label}
    </a>
  );
}
