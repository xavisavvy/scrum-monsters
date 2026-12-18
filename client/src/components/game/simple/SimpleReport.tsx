import { useGameState } from '@/lib/stores/useGameState';
import { RetroCard } from '@/components/ui/retro-card';

/**
 * Estimation-only session summary for Simple end screens (D-21).
 * Reads the same store source as BattleReport; renders nothing when absent.
 */
export function SimpleReport() {
  const currentPlayer = useGameState((s) => s.currentPlayer);
  const summary = useGameState((s) =>
    s.currentPlayer ? s.sessionSummaries?.[s.currentPlayer.id] ?? null : null,
  );
  if (!currentPlayer || !summary) return null;

  const speedMs = summary.averageVotingSpeedMs;
  const hasSpeed = summary.totalVotes > 0 && Number.isFinite(speedMs) && speedMs > 0;

  return (
    <RetroCard title="Session Summary" className="max-w-2xl mx-auto mb-6">
      <div className="grid grid-cols-1 min-[480px]:grid-cols-3 gap-2">
        <div className="bg-gray-800 border border-gray-600 rounded p-4 text-center">
          <div className="text-2xl font-bold text-white">{summary.totalVotes}</div>
          <div className="text-xs text-gray-400">Votes</div>
        </div>
        <div className="bg-gray-800 border border-gray-600 rounded p-4 text-center">
          <div className="text-2xl font-bold text-white">{summary.consensusCount}</div>
          <div className="text-xs text-gray-400">Consensus</div>
        </div>
        <div className="bg-gray-800 border border-gray-600 rounded p-4 text-center">
          <div className="text-2xl font-bold text-white">
            {hasSpeed ? (
              `${(speedMs / 1000).toFixed(1)}s`
            ) : (
              <span className="text-gray-400" aria-label="No voting speed recorded" title="No voting speed recorded this session">
                --
              </span>
            )}
          </div>
          <div className="text-xs text-gray-400">Avg. vote speed</div>
        </div>
      </div>
    </RetroCard>
  );
}
