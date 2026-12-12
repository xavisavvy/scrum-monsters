import { describe, it, expect } from 'vitest';
import { ClientEventSchemas, UpdateTimerSettingsPayloadSchema } from './socket-schemas';

describe('ClientEventSchemas', () => {
  it('has exactly 46 entries (parity with ClientToServerEvents)', () => {
    expect(Object.keys(ClientEventSchemas).length).toBe(46);
  });
});

describe('dev_grant_class_xp schema', () => {
  const schema = ClientEventSchemas.dev_grant_class_xp;
  it('accepts Expert and Master', () => {
    expect(schema.safeParse({ tier: 'Expert' }).success).toBe(true);
    expect(schema.safeParse({ tier: 'Master' }).success).toBe(true);
  });
  it('rejects Novice, empty and unknown tiers', () => {
    expect(schema.safeParse({ tier: 'Novice' }).success).toBe(false);
    expect(schema.safeParse({}).success).toBe(false);
    expect(schema.safeParse({ tier: 'Grandmaster' }).success).toBe(false);
  });
});

describe('timer duration clamp (D-12)', () => {
  const parse = (durationMinutes: unknown) =>
    UpdateTimerSettingsPayloadSchema.parse({ timerSettings: { enabled: true, durationMinutes } }).timerSettings
      .durationMinutes;

  it.each([1, 2, 3, 5, 10, 15])('keeps %i', n => {
    expect(parse(n)).toBe(n);
  });

  it.each([7, 0, -1, 1000, 2.5, '5'])('falls back to 3 for %s', v => {
    expect(parse(v)).toBe(3);
  });

  it('create_lobby with an out-of-range timer still parses', () => {
    const r = ClientEventSchemas.create_lobby.safeParse({
      lobbyName: 'Lobby', hostName: 'Host',
      initialSettings: { timerSettings: { enabled: true, durationMinutes: 999 } },
    });
    expect(r.success).toBe(true);
    if (r.success) {
      const t = (r.data as { initialSettings?: { timerSettings?: { durationMinutes: number } } }).initialSettings
        ?.timerSettings;
      expect(t?.durationMinutes).toBe(3);
    }
  });
});
