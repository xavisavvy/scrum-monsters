import { useEffect, useState } from 'react';
import { useGameState, type ActiveEffectState } from '@/lib/stores/useGameState';
import { EFFECT_UI } from '@/lib/bossMechanicsUi';
import type { BuffType, PlayerDebuffType } from '@shared/abilityTypes';

type IconType = BuffType | 'shield' | PlayerDebuffType;

// Fixed display order (D-14). Debuffs come first (Phase 59).
const ICON_ORDER: IconType[] = ['silenced', 'drained', 'crit_boost', 'dodge', 'cooldown_reduction', 'damage_boost', 'shield'];

// Debuffs are square and buffs round, so they differ by shape and not only by color.
const DEBUFFS: Record<PlayerDebuffType, true> = { silenced: true, drained: true };

const GLYPHS: Record<IconType, string> = {
  silenced: EFFECT_UI.silenced.glyph,
  drained: EFFECT_UI.drained.glyph,
  crit_boost: '\u{1F3AF}',
  dodge: '\u{1F4A8}',
  cooldown_reduction: '⏳',
  damage_boost: '⚔',
  shield: '\u{1F6E1}',
};

const timed = (name: string) => (secondsLeft: number) => `${name}, ${secondsLeft}s left`;

/** `percent` is the effect's value; only Drained reads it. */
const LABELS: Record<IconType, (secondsLeft: number, percent: number) => string> = {
  silenced: EFFECT_UI.silenced.label,
  drained: EFFECT_UI.drained.label,
  crit_boost: timed('Eagle Eye crit boost'),
  dodge: timed('Shadow Step dodge'),
  cooldown_reduction: timed('Time Warp cooldown reduction'),
  damage_boost: timed('Damage boost'),
  shield: timed('Shield'),
};

const RING_COLORS: Record<IconType, string> = {
  silenced: EFFECT_UI.silenced.color,
  drained: EFFECT_UI.drained.color,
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

/**
 * Small row of per-effect icons with a draining ring, shown under an avatar.
 * The phone hero line asks for at most `max` smaller ones and leaves out `hide`.
 */
export function BuffIconRow({ targetKey, size = ICON_PX, max, hide }: {
  targetKey: string;
  size?: number;
  max?: number;
  hide?: ActiveEffectState['effectType'];
}) {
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

  const icons = ICON_ORDER.map(type => {
    const entry = effects.find(e => e.effectType === type && e.effectType !== hide && e.expiresAt > now);
    return entry ? { type, entry } : null;
  }).filter((x): x is { type: IconType; entry: ActiveEffectState } => x !== null).slice(0, max);

  if (icons.length === 0) return null;

  return (
    <div className="flex items-center justify-center gap-1" data-testid="buff-icon-row">
      {icons.map(({ type, entry }) => {
        const remainingMs = Math.max(0, entry.expiresAt - now);
        const remainingPct = Math.min(100, Math.round((remainingMs / Math.max(1, entry.durationMs)) * 100));
        const secs = Math.ceil(remainingMs / 1000);
        const color = RING_COLORS[type];
        const label = LABELS[type](secs, entry.value);
        const isDebuff = type in DEBUFFS;
        return (
          <div
            key={type}
            data-testid={`buff-icon-${type}`}
            role="img"
            aria-label={label}
            title={label}
            className={`${isDebuff ? '' : 'rounded-full '}bg-black/70 flex items-center justify-center`}
            style={{
              borderRadius: isDebuff ? 4 : undefined,
              width: size,
              height: size,
              background: `conic-gradient(${color} ${remainingPct}%, transparent ${remainingPct}%), rgba(0,0,0,0.7)`,
              padding: 2,
            }}
          >
            <span
              className={`${isDebuff ? '' : 'rounded-full '}bg-black flex items-center justify-center`}
              style={{ width: '100%', height: '100%', fontSize: GLYPH_PX, lineHeight: 1, borderRadius: isDebuff ? 2 : undefined }}
            >
              {GLYPHS[type]}
            </span>
          </div>
        );
      })}
    </div>
  );
}
