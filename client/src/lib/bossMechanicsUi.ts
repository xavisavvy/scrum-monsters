/**
 * How each boss mechanic looks and reads on the client (Phase 59 D-23). A new
 * mechanic adds an entry here, not a component.
 *
 * Everything returned is a plain string: player names are chosen by other
 * players, so render them as React text only (T-59-08).
 */

import type { PlayerDebuffType } from '@shared/abilityTypes';
import type { BossMechanicKind } from '@shared/bossTypes';

export interface WarningContext {
  bossName: string;
  /** Names of the targets in order, without the viewer. */
  otherTargetNames: string[];
  viewerIsTarget: boolean;
  /** Every player who is fighting is a target. */
  everyoneTargeted: boolean;
  percent: number;
  /** How long the effect lasts once it lands. */
  seconds: number;
}

export interface WarningText {
  line1: string;
  line2: string;
  /** Phone status strip. */
  strip: string;
  /** One sentence for the live region, with full names. */
  spoken: string;
}

/** Name length in the status row and in the phone strip, before the "…". */
const ROW_NAME_LENGTH = 12;
const STRIP_NAME_LENGTH = 10;

function cut(name: string, max: number): string {
  // Count code points so an emoji is never split in half.
  const chars = Array.from(name);
  return chars.length > max ? `${chars.slice(0, max).join('')}…` : name;
}

function joinNames(names: string[]): string {
  return names.length < 2
    ? names.join('')
    : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
}

/** The warning for a mechanic that picks players: "Silencing Sam", "Draining everyone". */
function targeted(
  ctx: WarningContext,
  verb: 'Silencing' | 'Draining',
  several: (total: number) => string,
  effect: { short: string; spoken: string },
): WarningText {
  const { otherTargetNames: others, viewerIsTarget, everyoneTargeted } = ctx;
  const total = others.length + (viewerIsTarget ? 1 : 0);
  const onlyOther = total === 1 && !viewerIsTarget;
  const headline = (nameLength: number) => {
    if (onlyOther) return `${verb} ${cut(others[0], nameLength)}`;
    if (total === 1) return `${verb} you`;
    return `${verb} ${several(total)}`;
  };
  const whom =
    everyoneTargeted && total > 1
      ? 'everyone'
      : joinNames(viewerIsTarget ? ['you', ...others] : others);
  return {
    line1: headline(ROW_NAME_LENGTH),
    line2: effect.short,
    strip: headline(STRIP_NAME_LENGTH),
    spoken: `${ctx.bossName} is ${verb.toLowerCase()} ${whom}. ${effect.spoken}`,
  };
}

export const WARNING_TEXT: Record<BossMechanicKind, (ctx: WarningContext) => WarningText> = {
  phase_out: ({ bossName }) => ({
    line1: 'About to phase out',
    line2: 'Attacks will miss',
    strip: 'About to phase out',
    spoken: `${bossName} is about to phase out. Attacks will miss.`,
  }),
  silence: (ctx) =>
    targeted(
      ctx,
      'Silencing',
      (total) => (ctx.viewerIsTarget ? `you + ${total - 1}` : `${total} players`),
      {
        short: `Abilities lock for ${ctx.seconds}s`,
        spoken: `Abilities lock for ${ctx.seconds} seconds.`,
      },
    ),
  drain: (ctx) =>
    targeted(
      ctx,
      'Draining',
      (total) => (ctx.everyoneTargeted ? 'everyone' : `${total} players`),
      {
        short: `${ctx.percent}% less damage for ${ctx.seconds}s`,
        spoken: `${ctx.percent}% less damage for ${ctx.seconds} seconds.`,
      },
    ),
};

export interface EffectUi {
  glyph: string;
  /** Accessible name of the icon or chip. */
  label: (secondsLeft: number, percent: number) => string;
  /** Visible text: the ability caption or the status chip. */
  caption: (secondsLeft: number) => string;
  /** Ring, border or popup color. */
  color: string;
  /** Floating popup when the effect lands; null when it has none. */
  popup: string | null;
}

export const EFFECT_UI: Record<PlayerDebuffType | 'phased_out', EffectUi> = {
  silenced: {
    glyph: '🤐',
    label: (s) => `Silenced, abilities locked, ${s}s left`,
    caption: (s) => `Silenced ${s}s`,
    color: '#ff6b6b',
    popup: 'SILENCED',
  },
  drained: {
    glyph: '💤',
    label: (s, percent) => `Drained, ${percent}% less damage, ${s}s left`,
    caption: (s) => `Drained ${s}s`,
    color: '#eab308',
    popup: 'DRAINED',
  },
  phased_out: {
    glyph: '👻',
    label: (s) => `Phased out, ${s}s left`,
    caption: (s) => `Phased out ${s}s`,
    color: '#a5b4fc',
    popup: null,
  },
};
