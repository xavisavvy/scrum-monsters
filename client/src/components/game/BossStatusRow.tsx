import { useEffect, useMemo, useState } from 'react';
import { useGameState, selectOwnHasSubmitted, BOSS_EFFECT_KEY } from '@/lib/stores/useGameState';
import { BOSS_NAMES } from '@shared/bossCopy';
import { bossTypeFromSprite } from '@shared/bossTypes';
import { WARNING_TEXT, EFFECT_UI, type WarningText } from '@/lib/bossMechanicsUi';

/**
 * Phase 59 UI-SPEC "Open for the user": when true, an ordinary attack's telegraph
 * message also shows in the status row.
 */
export const SHOW_ORDINARY_WARNINGS = false;

const PHASE_TICK_MS = 250;

/** Whole seconds left of the boss's phase-out, or null when it is not phased out. */
export function usePhasedOutSeconds(): number | null {
  const effect = useGameState(s =>
    s.activeEffects[BOSS_EFFECT_KEY]?.find(e => e.effectType === 'phased_out'),
  );
  const [, setNow] = useState(0);

  // Tick only while the effect exists.
  useEffect(() => {
    if (!effect) return;
    setNow(Date.now());
    const id = setInterval(() => setNow(Date.now()), PHASE_TICK_MS);
    return () => clearInterval(id);
  }, [effect]);

  // Read here, not from the last tick, which may be from the phase-out before.
  const now = Date.now();
  return effect && effect.expiresAt > now ? Math.ceil((effect.expiresAt - now) / 1000) : null;
}

/** Spectators have nothing to vote on, so they count as voted. */
export function useHasVoted(): boolean {
  const submitted = useGameState(selectOwnHasSubmitted);
  const spectator = useGameState(
    s =>
      (s.currentLobby?.players?.find(p => p.id === s.currentPlayer?.id) ?? s.currentPlayer)?.team ===
      'spectators',
  );
  return submitted || spectator;
}

/**
 * The words of the current mechanic warning. Names are resolved once, when the
 * warning arrives, so the spoken sentence can't change and be read out twice.
 */
export function useSpecialWarningText(): WarningText | null {
  const warning = useGameState(s => s.specialWarning);
  return useMemo(() => {
    if (!warning) return null;
    const { currentLobby, currentPlayer } = useGameState.getState();
    const players = currentLobby?.players ?? [];
    const fighting = players.filter(
      p => p.team !== 'spectators' && !currentLobby?.playerCombatStates?.[p.id]?.isDowned,
    );
    // Not the server's boss name: it adds the ticket and player counts to the spoken sentence.
    const type = bossTypeFromSprite(currentLobby?.boss?.sprite);
    return WARNING_TEXT[warning.kind]({
      bossName: type ? BOSS_NAMES[type] : (currentLobby?.boss?.name ?? 'The boss'),
      // T-59-13: names only; an ID never reaches the screen.
      otherTargetNames: warning.targetIds
        .filter(id => id !== currentPlayer?.id)
        .map(id => players.find(p => p.id === id)?.name ?? 'a teammate'),
      viewerIsTarget: !!currentPlayer && warning.targetIds.includes(currentPlayer.id),
      everyoneTargeted: fighting.length > 0 && fighting.every(p => warning.targetIds.includes(p.id)),
      percent: warning.percent,
      seconds: warning.effectDurationMs / 1000,
    });
  }, [warning]);
}

interface BossStatusRowProps {
  boss: { phase: number; maxPhases: number; defeated: boolean };
}

/**
 * The line above the boss HP bar: a warning, else the phased-out chip, else
 * "Phase N of M". Always 32px high, so the boss card never changes size.
 */
export function BossStatusRow({ boss }: BossStatusRowProps) {
  const warning = useSpecialWarningText();
  const telegraph = useGameState(s => (SHOW_ORDINARY_WARNINGS ? s.telegraph : null));
  const phasedSeconds = usePhasedOutSeconds();
  const hasVoted = useHasVoted();

  const message = warning ? null : telegraph?.message;
  const chipSeconds = warning || message || boss.defeated ? null : phasedSeconds;
  const covered = !!warning || !!message || chipSeconds !== null;

  return (
    // w-0 min-w-full: a long line overflows evenly instead of widening the card.
    <div
      data-testid="boss-status-row"
      className="h-8 w-0 min-w-full flex flex-col items-center whitespace-nowrap"
    >
      {warning && (
        // Inset shadow rather than a border: a border would add height.
        <div
          className="rounded px-1 text-xs leading-4 shadow-[inset_0_0_0_2px_#f5f5f5]"
          style={{ color: '#f5f5f5' }}
        >
          <p>{warning.line1}</p>
          <p>{warning.line2}</p>
        </div>
      )}
      {message && (
        <p className="w-full whitespace-normal line-clamp-2 text-xs leading-4" style={{ color: '#f5f5f5' }}>
          {message}
        </p>
      )}
      {chipSeconds !== null && (
        <span
          data-testid="boss-phased-chip"
          role="img"
          aria-label={EFFECT_UI.phased_out.label(chipSeconds, 0)}
          className="inline-block whitespace-nowrap bg-black bg-opacity-70 border-2 border-indigo-300 rounded px-2 py-1 leading-4 text-indigo-100"
          style={{ fontFamily: '"Press Start 2P", monospace', fontSize: '0.75rem' }}
        >
          {EFFECT_UI.phased_out.glyph} {EFFECT_UI.phased_out.caption(chipSeconds)}
        </span>
      )}
      <p className={covered ? 'sr-only' : 'text-sm text-gray-400'}>
        Phase {boss.phase} of {boss.maxPhases}
      </p>
      {/* role="status" is a polite live region. */}
      <span className="sr-only" role="status">
        {warning && hasVoted ? warning.spoken : ''}
      </span>
    </div>
  );
}
