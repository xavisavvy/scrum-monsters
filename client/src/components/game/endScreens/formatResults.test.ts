import { describe, it, expect } from 'vitest';
import type { CompletedTicket } from '@shared/gameEvents';
import {
  asTicketList,
  formatAllResults,
  formatTicketResult,
  sumStoryPoints,
  sumTeamStoryPoints,
} from './formatResults';

function ticket(over: Partial<CompletedTicket> & { dev?: number; qa?: number; devP?: boolean; qaP?: boolean } = {}): CompletedTicket {
  const { dev = 5, qa = 3, devP = true, qaP = true, ...rest } = over;
  return {
    id: 't',
    title: 'PROJ-1',
    description: 'd',
    storyPoints: devP && qaP ? dev + qa : devP ? dev : qa,
    completedAt: '2026-01-01',
    teamBreakdown: {
      developers: { participated: devP, consensusScore: devP ? dev : undefined },
      qa: { participated: qaP, consensusScore: qaP ? qa : undefined },
    },
    ...rest,
  };
}

describe('formatTicketResult', () => {
  it('matches the D-08 text exactly', () => {
    expect(formatTicketResult(ticket())).toBe(
      'PROJ-1 - Developers voted 5 QA voted 3, with a combined sprint value of 8'
    );
  });

  it('prints N/A for a missing consensus score', () => {
    expect(formatTicketResult(ticket({ qaP: false }))).toBe(
      'PROJ-1 - Developers voted 5 QA voted N/A, with a combined sprint value of 5'
    );
  });

  it('D-16: nobody took part, host picked one value', () => {
    expect(formatTicketResult(ticket({ devP: false, qaP: false, storyPoints: 5 }))).toContain(
      'Developers voted N/A QA voted N/A, with a combined sprint value of 5'
    );
  });
});

describe('formatAllResults', () => {
  it('joins lines and appends the total after a blank line', () => {
    const a = ticket({ title: 'A-1' });
    const b = ticket({ title: 'B-2', dev: 8, qa: 8 });
    expect(formatAllResults([a, b])).toBe(
      `${formatTicketResult(a)}\n${formatTicketResult(b)}\n\nTotal Story Points: 24`
    );
  });
});

describe('sums', () => {
  it('sumStoryPoints of empty is 0', () => {
    expect(sumStoryPoints([])).toBe(0);
  });

  it('sumTeamStoryPoints only counts participating teams', () => {
    const tickets = [ticket(), ticket({ devP: false }), ticket({ qaP: false })];
    expect(sumTeamStoryPoints(tickets, 'developers')).toBe(10);
    expect(sumTeamStoryPoints(tickets, 'qa')).toBe(6);
  });
});

describe('asTicketList', () => {
  it('returns [] for undefined and null', () => {
    expect(asTicketList(undefined)).toEqual([]);
    expect(asTicketList(null)).toEqual([]);
  });

  it('returns the same array otherwise', () => {
    const list = [ticket()];
    expect(asTicketList(list)).toBe(list);
  });
});
