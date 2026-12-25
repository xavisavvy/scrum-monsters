import { describe, it, expect } from 'vitest';
import {
  COMBAT_REJECTION_THROTTLE_MS,
  createCombatRejectionNotifier,
  describeCombatRejection,
} from './combatRejection';
import {
  CombatNotActiveError,
  InvalidAttackError,
  NotHealerClassError,
  PlayerNotInCombatError,
  PlayerSilencedError,
  RevivalNotAllowedError,
} from './errors/CombatErrors';

describe('describeCombatRejection', () => {
  it('stays silent when combat is not active (attack keys during voting)', () => {
    expect(describeCombatRejection(new CombatNotActiveError('L1'), 'p1')).toBeNull();
  });

  it('tells a downed player why their attack did nothing', () => {
    const notice = describeCombatRejection(new PlayerNotInCombatError('p1', 'downed'), 'p1');
    expect(notice).toEqual({
      code: 'PLAYER_NOT_IN_COMBAT',
      message: "You're down! You can't act until you're revived.",
    });
  });

  it('tells a ghost they are out of the fight', () => {
    expect(describeCombatRejection(new PlayerNotInCombatError('p1', 'ghost'), 'p1')?.message)
      .toBe("You've been knocked out of this fight.");
  });

  it('covers a player with no combat entry at all', () => {
    expect(describeCombatRejection(new PlayerNotInCombatError('p1'), 'p1')?.message)
      .toBe("You're not in this fight.");
  });

  it('blames the target, not the healer, when the heal target is the one down', () => {
    const notice = describeCombatRejection(new PlayerNotInCombatError('target', 'downed'), 'healer');
    expect(notice?.message).toBe("That teammate can't be helped right now.");
  });

  it('explains class restrictions on healing and reviving', () => {
    expect(describeCombatRejection(new NotHealerClassError('p1', 'warrior'), 'p1')?.message)
      .toBe('Only healer classes can do that.');
    expect(describeCombatRejection(new RevivalNotAllowedError('not a healer'), 'p1')?.message)
      .toBe('Only healer classes can do that.');
  });

  it('tells a silenced player why the heal did nothing', () => {
    expect(describeCombatRejection(new PlayerSilencedError('p1'), 'p1')).toEqual({
      code: 'PLAYER_SILENCED',
      message: 'You are silenced. Abilities unlock in a few seconds.',
    });
  });

  it('never leaks internal ids from the raw error message', () => {
    const notice = describeCombatRejection(new InvalidAttackError('secret-player-id', 'downed'), 'p1');
    expect(notice?.message).not.toContain('secret-player-id');
  });
});

describe('createCombatRejectionNotifier', () => {
  it('shows a repeated rejection once per throttle window', () => {
    let t = 0;
    const notify = createCombatRejectionNotifier(() => t);
    const downed = () => new PlayerNotInCombatError('p1', 'downed');

    expect(notify(downed(), 'p1')).not.toBeNull();
    t = 500;
    expect(notify(downed(), 'p1')).toBeNull();
    t = COMBAT_REJECTION_THROTTLE_MS - 1;
    expect(notify(downed(), 'p1')).toBeNull();
    t = COMBAT_REJECTION_THROTTLE_MS;
    expect(notify(downed(), 'p1')).not.toBeNull();
  });

  it('throttles each distinct message separately', () => {
    const notify = createCombatRejectionNotifier(() => 0);
    expect(notify(new PlayerNotInCombatError('p1', 'downed'), 'p1')).not.toBeNull();
    expect(notify(new NotHealerClassError('p1', 'warrior'), 'p1')).not.toBeNull();
    expect(notify(new PlayerNotInCombatError('p1', 'ghost'), 'p1')).not.toBeNull();
  });

  it('does not let silent rejections use up the window', () => {
    const notify = createCombatRejectionNotifier(() => 0);
    expect(notify(new CombatNotActiveError('L1'), 'p1')).toBeNull();
    expect(notify(new PlayerNotInCombatError('p1', 'downed'), 'p1')).not.toBeNull();
  });
});
