import { SpriteRenderer } from '@/components/game/SpriteRenderer';
import { PlayerActionsMenu } from '@/components/game/PlayerActionsMenu';
import type { AvatarClass } from '@/lib/gameTypes';
import { PlayerNameplate } from './PlayerNameplate';

export interface BenchSpectator {
  id: string;
  name: string;
  avatarClass: AvatarClass;
  isSelf: boolean;
  isOffline: boolean;
}

/** Spectators watch from a bench: sprites and names, never a card slot. */
export function SpectatorBench({
  spectators,
  canManage,
}: {
  spectators: BenchSpectator[];
  canManage: boolean;
}) {
  if (spectators.length === 0) return null;
  return (
    <section
      aria-label="Watching"
      className="bg-gray-800/60 border-2 border-gray-600 rounded px-2 py-1"
    >
      <p className="text-xs font-bold text-gray-300">Watching</p>
      <div className="flex flex-wrap gap-2">
        {spectators.map((s) => (
          <div key={s.id} className="flex flex-col items-center min-h-[44px] min-w-[44px]">
            <span
              className={`block rounded ${s.isOffline ? 'opacity-50' : ''}`}
              style={s.isSelf ? { outline: '2px solid #ffd700', outlineOffset: 2 } : undefined}
              data-throw-anchor={s.id}
            >
              <SpriteRenderer avatarClass={s.avatarClass} animation="idle" size={1.33} />
            </span>
            <div className="flex items-center">
              <PlayerNameplate
                playerId={s.id}
                name={s.name}
                isOffline={s.isOffline}
                maxWidthClass="max-w-[120px]"
              />
              {canManage && <PlayerActionsMenu player={{ id: s.id, name: s.name }} />}
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
