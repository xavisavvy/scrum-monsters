export interface TableVoter {
  id: string;
  name: string;
  hasVoted: boolean;
  isOffline: boolean;
  revealedLabel?: string;
}

function describe(v: TableVoter, revealed: boolean): string {
  if (!revealed) {
    if (v.isOffline) return 'offline';
    return v.hasVoted ? 'voted' : 'not voted yet';
  }
  if (!v.hasVoted) return 'no vote';
  if (v.revealedLabel === '☕') return 'need a break';
  return `voted ${v.revealedLabel ?? ''}`.trim();
}

/** Visually hidden voter state list (D-14). Names render as React text only. */
export function SrVoterList({ voters, revealed }: { voters: TableVoter[]; revealed: boolean }) {
  return (
    <ul className="sr-only" aria-live="off">
      {voters.map((v) => (
        <li key={v.id}>
          {v.name}: {describe(v, revealed)}
        </li>
      ))}
    </ul>
  );
}
