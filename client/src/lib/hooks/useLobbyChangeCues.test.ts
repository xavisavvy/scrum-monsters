import { renderHook } from '@testing-library/react';
import { describe, it, expect } from 'vitest';
import { useLobbyChangeCues } from './useLobbyChangeCues';

type Props = Parameters<typeof useLobbyChangeCues>[0];

const player = (id: string, team = 'developers', isReady = false) => ({ id, team, isReady }) as any;
const ticket = (id: string) => ({ id, title: id }) as any;

const START: Props = {
  tab: 'invite',
  players: [player('me'), player('amy')],
  tickets: [ticket('a')],
  tavernSignal: 0,
  selfId: 'me',
  ownTicketIds: new Set(['mine']),
  resetKey: 0,
};

function cues(start: Props = START) {
  const view = renderHook((props: Props) => useLobbyChangeCues(props), { initialProps: start });
  let props = start;
  const change = (patch: Partial<Props>) => {
    props = { ...props, ...patch };
    view.rerender(props);
    return [...view.result.current].sort();
  };
  return { change, dots: () => [...view.result.current] };
}

describe('useLobbyChangeCues', () => {
  it('has no dot on first load, also when the lobby arrives late', () => {
    expect(cues().dots()).toEqual([]);
    const late = cues({ ...START, players: undefined, tickets: undefined });
    expect(late.change({ players: START.players, tickets: START.tickets })).toEqual([]);
  });

  it.each([
    ['a join', [player('me'), player('amy'), player('bo')]],
    ['a leave', [player('me')]],
    ['a team change', [player('me'), player('amy', 'qa')]],
    ['a ready change', [player('me'), player('amy', 'developers', true)]],
  ])('marks Party for %s by somebody else', (_name, players) => {
    expect(cues().change({ players })).toEqual(['party']);
  });

  it('marks Tickets for a ticket somebody else added or removed', () => {
    expect(cues().change({ tickets: [ticket('a'), ticket('b')] })).toEqual(['tickets']);
    expect(cues().change({ tickets: [] })).toEqual(['tickets']);
  });

  it('marks Tavern for another player\'s emote, and never Invite', () => {
    expect(cues({ ...START, tab: 'party' }).change({ tavernSignal: 1 })).toEqual(['tavern']);
  });

  it('sets no dot for your own changes', () => {
    const view = cues();
    expect(view.change({ players: [player('me', 'qa', true), player('amy')] })).toEqual([]);
    expect(view.change({ tickets: [ticket('a'), ticket('mine')] })).toEqual([]);
    expect(view.change({ tickets: [ticket('a')] })).toEqual([]);
  });

  it('takes a lobby that arrives again after a reconnect as the new start', () => {
    const view = cues();
    expect(view.change({ players: [player('me')], tickets: [], resetKey: 1 })).toEqual([]);
    expect(view.change({ tickets: [ticket('b')] })).toEqual(['tickets']);
  });

  it('never marks the open tab, and opening a tab clears its dot', () => {
    const view = cues({ ...START, tab: 'party' });
    expect(view.change({ players: [player('me')] })).toEqual([]);
    expect(view.change({ tickets: [] })).toEqual(['tickets']);
    expect(view.change({ tab: 'tickets' })).toEqual([]);
    expect(view.change({ tab: 'party' })).toEqual([]);
  });
});
