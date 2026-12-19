import { RoleBadge } from '@/components/game/RoleBadge';

interface PlayerNameplateProps {
  playerId: string;
  name: string;
  isOffline: boolean;
  maxWidthClass: string;
}

/** One-line nameplate: role badge plus a truncated name (full name in title). */
export function PlayerNameplate({ playerId, name, isOffline, maxWidthClass }: PlayerNameplateProps) {
  return (
    <div
      className={`flex items-center justify-center gap-0.5 text-xs leading-tight bg-gray-800/80 border border-gray-600 rounded px-1 ${maxWidthClass}`}
    >
      <RoleBadge playerId={playerId} />
      <span className="text-xs truncate" title={isOffline ? `${name} (offline)` : name}>
        {name}
      </span>
    </div>
  );
}
