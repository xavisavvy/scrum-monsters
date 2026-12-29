import { describe, expect, it } from 'vitest';
import { invitePath } from './invitePath';

describe('invitePath', () => {
  it('shares a lobby by its code', () => {
    expect(invitePath({ id: 'X7K2M9' })).toBe('/join/X7K2M9');
  });

  it.each(['DAILY-STANDUP', 'SPRINT'])('shares the recurring room %s by its room link', (id) => {
    expect(invitePath({ id, isRecurringRoom: true })).toBe(`/room/${id.toLowerCase()}`);
  });
});
