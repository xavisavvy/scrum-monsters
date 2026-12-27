import { useCallback, useEffect, useRef } from 'react';
import { toast } from 'sonner';
import { create } from 'zustand';
import type { AvatarClass } from '@/lib/gameTypes';
import { useGameState } from '@/lib/stores/useGameState';
import { useWebSocket } from '@/lib/stores/useWebSocket';

/**
 * Reviving on a phone (D-09): the tag under a fallen hero, the tap on it and
 * the server's refusal. Desktop revives by walking close and uses none of this.
 */

/** The server's whole refusal. It names no target. */
const REFUSAL = 'Cannot start revival';
/** A refusal later than this after a tap is not that tap's answer. */
const ANSWER_MS = 5000;
const PAUSE_MS = 3000;
/** The server would let a Cleric too, but the game does not offer it. */
const REVIVERS: AvatarClass[] = ['bard', 'paladin'];

export interface ReviveTag {
  text: 'Revive' | 'Healing' | 'Down' | 'Out';
  canRevive: boolean;
  /** The channel's progress while Healing, otherwise null. */
  percent: number | null;
}

/** What the tag of a downed `target` says to `viewer`. */
export function reviveTag({ viewer, target, session, phase, paused, now }: {
  viewer: { avatar?: AvatarClass; team?: string; isDowned?: boolean };
  target: { revivedBy?: string; reviveEndsAt?: number };
  session?: { percent: number };
  phase?: string;
  paused?: boolean;
  now: number;
}): ReviveTag {
  const fixed = (text: ReviveTag['text']): ReviveTag => ({ text, canRevive: false, percent: null });
  if (target.reviveEndsAt !== undefined && target.reviveEndsAt <= now) return fixed('Out');
  if (session) return { text: 'Healing', canRevive: false, percent: session.percent };
  const may =
    phase === 'battle' &&
    !paused &&
    !target.revivedBy &&
    !viewer.isDowned &&
    viewer.team !== 'spectators' &&
    viewer.avatar !== undefined &&
    REVIVERS.includes(viewer.avatar);
  return may ? { text: 'Revive', canRevive: true, percent: null } : fixed('Down');
}

interface Tap {
  targetId: string;
  name: string;
  at: number;
}

// Shared, so the hero line and the party list agree and one refusal finds its tap.
const useTaps = create<{ pending: Tap | null; paused: Record<string, true> }>(() => ({
  pending: null,
  paused: {},
}));
const timers = new Map<string, ReturnType<typeof setTimeout>>();
let mounted = 0;

function reset() {
  timers.forEach(clearTimeout);
  timers.clear();
  useTaps.setState({ pending: null, paused: {} });
}

const waiting = (): Tap | null => {
  const { pending } = useTaps.getState();
  return pending && Date.now() - pending.at <= ANSWER_MS ? pending : null;
};

/**
 * True when `message` answers a phone tap, which then gets its own words here.
 * The caller shows nothing more.
 */
export function claimReviveRefusal(message: string): boolean {
  const tap = message === REFUSAL ? waiting() : null;
  if (!tap) return false;
  const { targetId, name } = tap;
  useTaps.setState(s => ({ pending: null, paused: { ...s.paused, [targetId]: true } }));
  clearTimeout(timers.get(targetId));
  timers.set(targetId, setTimeout(() => {
    timers.delete(targetId);
    useTaps.setState(s => {
      const paused = { ...s.paused };
      delete paused[targetId];
      return { paused };
    });
  }, PAUSE_MS));
  toast.error(`Couldn't revive ${name}. Try again in a few seconds.`, { id: 'revive-refused' });
  return true;
}

/** The tag of one hero and the tap on it. */
export function useReviveByTap(targetId: string, name: string): ReviveTag & { revive: () => void } {
  const paused = useTaps(s => !!s.paused[targetId]);
  // One string, so a hit or a step of another channel renders nothing here.
  const key = useGameState(s => {
    const states = s.currentLobby?.playerCombatStates;
    const target = states?.[targetId];
    if (!target?.isDowned) return 'Down|0|';
    const me = s.currentPlayer;
    const tag = reviveTag({
      viewer: { avatar: me?.avatar, team: me?.team, isDowned: me ? states?.[me.id]?.isDowned : false },
      target,
      session: s.revivalSessions[targetId],
      phase: s.currentLobby?.gamePhase,
      paused,
      now: Date.now(),
    });
    return `${tag.text}|${tag.canRevive ? 1 : 0}|${tag.percent ?? ''}`;
  });
  const [text, can, percent] = key.split('|');
  const canRevive = can === '1';

  // Your own channel starting is the server's yes.
  const answered = useGameState(
    s => !!s.currentPlayer && s.revivalSessions[targetId]?.reviverId === s.currentPlayer.id,
  );
  useEffect(() => {
    if (answered && useTaps.getState().pending?.targetId === targetId) useTaps.setState({ pending: null });
  }, [answered, targetId]);

  useEffect(() => {
    mounted += 1;
    return () => {
      mounted -= 1;
      if (mounted === 0) reset();
    };
  }, []);
  const phase = useGameState(s => s.currentLobby?.gamePhase);
  const shownPhase = useRef(phase);
  useEffect(() => {
    if (shownPhase.current === phase) return;
    shownPhase.current = phase;
    reset();
  }, [phase]);

  const emit = useWebSocket(s => s.emit);
  const revive = useCallback(() => {
    if (!canRevive || waiting()) return;
    useTaps.setState({ pending: { targetId, name, at: Date.now() } });
    emit('revive_start', { targetId });
  }, [canRevive, emit, targetId, name]);

  return {
    text: text as ReviveTag['text'],
    canRevive,
    percent: percent ? Number(percent) : null,
    revive,
  };
}
