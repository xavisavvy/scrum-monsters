import { describe, expect, it } from 'vitest';
import { invitePath } from './invitePath';

describe('invitePath', () => {
  it('shares a lobby by its code', () => {
    expect(invitePath('X7K2M9')).toBe('/join/X7K2M9');
  });

  it.each(['DAILY-STANDUP', 'QA-TEAM', 'RETROSPECTIVE'])('shares the recurring room %s by its room link', (id) => {
    expect(invitePath(id)).toBe(`/room/${id.toLowerCase()}`);
  });
});
