import { describe, expect, it } from 'vitest';
import { phoneView } from './phoneView';

type Input = Parameters<typeof phoneView>[0];
const voter: Input = {
  phase: 'battle',
  counting: false,
  playing: true,
  hasVoted: false,
  reopened: false,
  canRunRound: false,
};
const view = (input: Partial<Input> = {}) => phoneView({ ...voter, ...input });

describe('phoneView', () => {
  it.each<[string, Partial<Input>, string, boolean]>([
    ['not voted', {}, 'voting', true],
    ['voted', { hasVoted: true }, 'voted', false],
    ['voted, cards opened again', { hasVoted: true, reopened: true }, 'voting', true],
    ['does not play', { playing: false }, 'watching', false],
    ['does not play, a leftover reopen', { playing: false, reopened: true }, 'watching', false],
    ['countdown, not voted', { counting: true }, 'countdown', false],
    ['countdown, cards were open again', { counting: true, hasVoted: true, reopened: true }, 'countdown', false],
    ['countdown, does not play', { counting: true, playing: false }, 'countdown', false],
    ['reveal', { phase: 'reveal' }, 'countdown', false],
    ['scoring', { phase: 'scoring', reopened: true }, 'countdown', false],
    ['discussion', { phase: 'discussion' }, 'discussion', false],
    ['discussion, cards opened', { phase: 'discussion', reopened: true }, 'discussion', true],
    ['discussion, does not play', { phase: 'discussion', playing: false, reopened: true }, 'discussion', false],
  ])('%s', (_name, input, state, cards) => {
    expect(view(input)).toMatchObject({ state, cards });
  });

  it.each<[string, Partial<Input>, string]>([
    ['host who votes', { canRunRound: true }, 'host'],
    ['host who watches', { canRunRound: true, playing: false }, 'host'],
    ['player', {}, 'voter'],
    ['someone who watches', { playing: false }, 'spectator'],
  ])('viewer: %s', (_name, input, viewer) => {
    expect(view(input).viewer).toBe(viewer);
    expect(view({ ...input, phase: 'discussion' }).viewer).toBe(viewer);
  });
});
