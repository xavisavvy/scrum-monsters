import { useGameState } from '@/lib/stores/useGameState';
import { RetroCard } from '@/components/ui/retro-card';
import { PixelArt } from './table/PixelArt';
import { SPLAT_ART } from './table/throwArt';

/** Seven or more tied players: this many are named, the rest are counted. */
const MAX_NAMES = 6;

function joinNames(names: string[]): string {
  const shown =
    names.length > MAX_NAMES
      ? [...names.slice(0, MAX_NAMES - 1), `${names.length - (MAX_NAMES - 1)} others`]
      : names;
  if (shown.length < 2) return shown.join('');
  return `${shown.slice(0, -1).join(', ')} and ${shown[shown.length - 1]}`;
}

/**
 * The session's most-hit player or players (Phase 58 D-23). Separate from
 * SimpleReport so spectators, who have no summary of their own, see it too.
 * No other player's count is shown.
 */
export function ThrowTitleCard() {
  const title = useGameState((s) => s.throwTitle);
  if (!title) return null;

  const { names, count } = title;
  return (
    <RetroCard title="Tomato Magnet" className="max-w-2xl mx-auto mb-6 text-center">
      <div className="flex justify-center mb-2">
        <PixelArt grid={SPLAT_ART.tomato} size={32} />
      </div>
      <p className="text-xl leading-[1.2] font-bold text-white break-words [overflow-wrap:anywhere]">
        {joinNames(names)}
      </p>
      <p className="mt-1 text-xs text-gray-400">
        {`hit ${count} ${count === 1 ? 'time' : 'times'}${names.length > 1 ? ' each' : ''}`}
      </p>
    </RetroCard>
  );
}
