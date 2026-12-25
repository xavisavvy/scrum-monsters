import { useReducedMotion } from 'framer-motion';
import { useGameState } from '@/lib/stores/useGameState';
import { usePhaseVictoryImage } from '@/lib/victoryImages';
import { getDefeatImage } from '@/lib/bossAssets';
import { SessionStatsCard } from '@/components/game/SessionStatsCard';

/** Battle-mode flavour for the mode-neutral end screens (D-03). */

export { getDefeatImage };

export function BattleTicketArt() {
  const image = usePhaseVictoryImage('next_level');
  return (
    <div className="flex justify-center">
      <img
        src={image}
        alt="Boss Defeated!"
        className="w-24 h-24 pixelated"
        style={{ imageRendering: 'pixelated' }}
      />
    </div>
  );
}

export function BattleTicketHeadline() {
  return <h2 className="text-xl font-bold text-green-400">Boss Defeated!</h2>;
}

export function BattleVictoryArt() {
  const image = usePhaseVictoryImage('victory');
  return (
    <div className="flex justify-center">
      <img
        src={image}
        alt="Victory!"
        className="w-32 h-32 pixelated"
        style={{ imageRendering: 'pixelated' }}
      />
    </div>
  );
}

export function BattleVictorySubhead() {
  return <p className="text-sm">The team has defeated all bosses!</p>;
}

/** Reads the session summary from the store only (INT-5); renders nothing when absent. */
export function BattleReport({ title }: { title: string }) {
  const currentPlayer = useGameState((s) => s.currentPlayer);
  const summary = useGameState((s) =>
    s.currentPlayer ? s.sessionSummaries?.[s.currentPlayer.id] ?? null : null,
  );
  if (!currentPlayer || !summary) return null;
  return <SessionStatsCard summary={summary} title={title} />;
}

export function BattleDefeatArt() {
  const sprite = useGameState((s) => s.currentLobby?.boss?.sprite);
  const reduceMotion = useReducedMotion();
  return (
    <div className="flex justify-center">
      <img
        src={getDefeatImage(sprite)}
        alt="Boss"
        className={`w-64 h-64 pixelated${reduceMotion ? '' : ' animate-pulse'}`}
        style={{ imageRendering: 'pixelated' }}
        onError={(e) => {
          e.currentTarget.style.display = 'none';
        }}
      />
    </div>
  );
}

export function BattleDefeatHeadline() {
  const bossName = useGameState((s) => s.currentLobby?.boss?.name);
  return (
    <div className="space-y-4">
      <h2 className="text-5xl font-bold retro-text-glow text-red-500 uppercase tracking-wider">
        💀 Total Party Kill 💀
      </h2>
      <p className="text-2xl font-bold text-red-400">All Team Members Down!</p>
      <p className="text-sm text-gray-300">
        {bossName ? `${bossName} has proven too powerful...` : 'The boss has proven too powerful...'}
      </p>
    </div>
  );
}
