import { useEffect, useState } from 'react';
import { useGameState, type ActiveEffectState } from '@/lib/stores/useGameState';

type PlayerBuffType = 'crit_boost' | 'dodge' | 'cooldown_reduction' | 'damage_boost' | 'shield';

// Fixed display order (D-14).
const BUFF_ORDER: PlayerBuffType[] = ['crit_boost', 'dodge', 'cooldown_reduction', 'damage_boost', 'shield'];

const GLYPHS: Record<PlayerBuffType, string> = {
  crit_boost: '\u{1F3AF}',
  dodge: '\u{1F4A8}',
  cooldown_reduction: '⏳',
  damage_boost: '⚔',
  shield: '\u{1F6E1}',
};

const LABELS: Record<PlayerBuffType, string> = {
  crit_boost: 'Eagle Eye crit boost',
  dodge: 'Shadow Step dodge',
  cooldown_reduction: 'Time Warp cooldown reduction',
  damage_boost: 'Damage boost',
  shield: 'Shield',
};

const RING_COLORS: Record<PlayerBuffType, string> = {
  crit_boost: '#F5B041',
  dodge: '#E5E8E8',
  cooldown_reduction: '#AF7AC5',
  damage_boost: '#E74C3C',
  shield: '#5DADE2',
};

const TICK_MS = 250;
// 24px icon / 12px glyph: legible under the 60px avatar (18/9 was about 14 screen px).
const ICON_PX = 24;
const GLYPH_PX = 12;
const EMPTY: ActiveEffectState[] = [];

/** Small row of per-buff icons with a draining ring, shown under an avatar. */
export function BuffIconRow({ targetKey }: { targetKey: string }) {
  const effects = useGameState(s => s.activeEffects[targetKey]) ?? EMPTY;
  const [now, setNow] = useState(() => Date.now());

  const hasLive = effects.some(e => e.expiresAt > now);

  // Tick only while a live entry exists; always cleared on unmount (T-54-20).
  useEffect(() => {
    if (effects.length === 0) return;
    setNow(Date.now());
    const id = setInterval(() => setNow(Date.now()), TICK_MS);
    return () => clearInterval(id);
  }, [effects]);

  if (!hasLive) return null;

  const icons = BUFF_ORDER.map(type => {
    const entry = effects.find(e => e.effectType === type && e.expiresAt > now);
    return entry ? { type, entry } : null;
  }).filter((x): x is { type: PlayerBuffType; entry: ActiveEffectState } => x !== null);

  if (icons.length === 0) return null;

  return (
    <div className="flex items-center justify-center gap-1" data-testid="buff-icon-row">
      {icons.map(({ type, entry }) => {
        const remainingMs = Math.max(0, entry.expiresAt - now);
        const remainingPct = Math.min(100, Math.round((remainingMs / Math.max(1, entry.durationMs)) * 100));
        const secs = Math.ceil(remainingMs / 1000);
        const color = RING_COLORS[type];
        return (
          <div
            key={type}
            data-testid={`buff-icon-${type}`}
            role="img"
            aria-label={`${LABELS[type]}, ${secs}s left`}
            title={`${LABELS[type]}, ${secs}s left`}
            className="rounded-full bg-black/70 flex items-center justify-center"
            style={{
              width: ICON_PX,
              height: ICON_PX,
              background: `conic-gradient(${color} ${remainingPct}%, transparent ${remainingPct}%), rgba(0,0,0,0.7)`,
              padding: 2,
            }}
          >
            <span
              className="rounded-full bg-black flex items-center justify-center"
              style={{ width: '100%', height: '100%', fontSize: GLYPH_PX, lineHeight: 1 }}
            >
              {GLYPHS[type]}
            </span>
          </div>
        );
      })}
    </div>
  );
}
