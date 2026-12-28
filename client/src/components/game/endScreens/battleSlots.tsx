import { useEffect, useState } from 'react';
import { useReducedMotion } from 'framer-motion';
import { BOSS_NAMES, pickVictoryLine } from '@shared/bossCopy';
import { bossTypeFromSprite } from '@shared/bossTypes';
import { useGameState } from '@/lib/stores/useGameState';
import { usePhaseVictoryImage } from '@/lib/victoryImages';
import { BOSS_ASSETS, getDefeatImage, preloadBossArt } from '@/lib/bossAssets';
import { SessionStatsCard } from '@/components/game/SessionStatsCard';
import { asTicketList } from './formatResults';

/** Battle-mode flavour for the mode-neutral end screens (D-03). */

export { getDefeatImage };

/**
 * The boss just beaten and its line (D-21), or null when it isn't known. Read
 * from the last completed ticket: lobby.boss is already the next boss here.
 */
function useBeatenBoss(): { name: string; line: string; image: string } | null {
  const completed = useGameState((s) => s.currentLobby?.completedTickets);
  const tickets = asTicketList(completed);
  const last = tickets[tickets.length - 1];
  const bossType = bossTypeFromSprite(last?.bossSprite);
  if (!last || !bossType) return null;
  return { name: BOSS_NAMES[bossType], line: pickVictoryLine(bossType, last.id), image: BOSS_ASSETS[bossType].image };
}

const BOSS_NAME_CLASS = 'text-xs leading-normal text-gray-400';

/** 14px on narrow or short screens, 20px otherwise (59-UI-SPEC Surface 6). */
const VICTORY_LINE_CLASS =
  'text-center font-bold text-green-400 text-balance [overflow-wrap:anywhere] ' +
  'text-sm leading-normal sm:text-xl sm:leading-[1.4] ' +
  '[@media(max-height:500px)]:text-sm [@media(max-height:500px)]:leading-normal';

/**
 * For a player who reloads on this screen: their lobby already holds the next
 * boss, whose art everyone else began fetching on session:phase_changed (their
 * lobby.boss is still the beaten one). The one place an end screen may read
 * lobby.boss: everything it shows is about the beaten one.
 */
function usePreloadNextBoss() {
  const sprite = useGameState((s) => s.currentLobby?.boss?.sprite);
  useEffect(() => preloadBossArt(sprite), [sprite]);
}

/** The beaten boss, or a victory portrait when the boss or its picture is missing. */
export function BattleTicketArt() {
  usePreloadNextBoss();
  const portrait = usePhaseVictoryImage('next_level');
  const boss = useBeatenBoss();
  const [failed, setFailed] = useState<string | null>(null);
  const showBoss = !!boss && boss.image !== failed;
  return (
    <div className="flex justify-center">
      <img
        src={showBoss ? boss.image : portrait}
        alt={boss ? `${boss.name} defeated` : 'Boss defeated'}
        className="w-24 h-24 object-contain pixelated sm:w-32 sm:h-32 [@media(max-height:500px)]:w-24 [@media(max-height:500px)]:h-24"
        style={{ imageRendering: 'pixelated' }}
        onError={showBoss ? () => setFailed(boss.image) : undefined}
      />
    </div>
  );
}

export function BattleTicketHeadline() {
  const boss = useBeatenBoss();
  return (
    <div>
      {boss && <p className={BOSS_NAME_CLASS}>{boss.name}</p>}
      <h2 className={VICTORY_LINE_CLASS}>{boss ? boss.line : 'Boss defeated'}</h2>
    </div>
  );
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

/** The last boss's line. A p: the Victory screen already has its h2. */
export function BattleVictoryHeadline() {
  const boss = useBeatenBoss();
  if (!boss) return null;
  return (
    <div>
      <p className={BOSS_NAME_CLASS}>{boss.name}</p>
      <p className={VICTORY_LINE_CLASS}>{boss.line}</p>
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
        className={`defeat-art w-64 h-64 pixelated${reduceMotion ? '' : ' animate-pulse'}`}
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
