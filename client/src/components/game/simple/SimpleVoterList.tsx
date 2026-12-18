import { RetroCard } from '@/components/ui/retro-card';

export interface SimpleVoter {
  id: string;
  name: string;
  hasVoted: boolean;
  isSelf: boolean;
  isOffline: boolean;
}

/**
 * Who-has-voted list (Phase 56 D-02/D-06). Shows voted/waiting only, never the
 * vote values. Single prop so Phase 57 can replace it with the round table.
 */
export function SimpleVoterList({ voters }: { voters: SimpleVoter[] }) {
  const voted = voters.filter((v) => v.hasVoted).length;

  return (
    <RetroCard title="Who has voted">
      {voters.length === 0 ? (
        <div className="text-center space-y-1">
          <p className="text-sm font-bold">Nobody is voting yet</p>
          <p className="text-xs text-gray-400">
            Players who join the round will appear here once they can vote.
          </p>
        </div>
      ) : (
        <div className="space-y-2">
          <p className="text-xs text-gray-300">
            {voted} of {voters.length} voted
          </p>
          <ul className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {voters.map((v) => (
              <li
                key={v.id}
                className="bg-gray-800 border border-gray-600 rounded px-2 py-1 min-h-[44px] flex items-center justify-between gap-2"
              >
                <span className="text-sm font-bold break-words">
                  {v.name}
                  {v.isSelf ? ' (you)' : ''}
                </span>
                <span className={v.hasVoted ? 'text-green-400 text-sm' : 'text-gray-400 text-sm'}>
                  {v.hasVoted ? '✅ Voted' : '⏳ Waiting'}
                  {v.isOffline && <span className="text-xs"> (offline)</span>}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </RetroCard>
  );
}
