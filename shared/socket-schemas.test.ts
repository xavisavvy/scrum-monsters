import { describe, it, expect } from 'vitest';
import { FinalizeEstimatePayloadSchema, TargetPlayerPayloadSchema, ClientEventSchemas, UpdateTimerSettingsPayloadSchema, UpdateJiraSettingsPayloadSchema, PlayerSchema, UpdateEstimationSettingsPayloadSchema, EstimationSettingsSchema, AvatarClassSchema } from './socket-schemas';
import { AVATAR_CLASSES } from './gameEvents';
import { isSafeJiraBaseUrl } from './jiraUrl';

describe('ClientEventSchemas', () => {
  it('has exactly 54 entries (parity with ClientToServerEvents)', () => {
    expect(Object.keys(ClientEventSchemas).length).toBe(54);
  });
});

describe('update_game_mode schema', () => {
  const schema = ClientEventSchemas.update_game_mode;
  it('accepts battle and simple', () => {
    expect(schema.safeParse({ gameMode: 'battle' }).success).toBe(true);
    expect(schema.safeParse({ gameMode: 'simple' }).success).toBe(true);
  });
  it('rejects anything else', () => {
    expect(schema.safeParse({ gameMode: 'BATTLE' }).success).toBe(false);
    expect(schema.safeParse({ gameMode: 'chess' }).success).toBe(false);
    expect(schema.safeParse({}).success).toBe(false);
    expect(schema.safeParse(undefined).success).toBe(false);
  });
});

describe('create_lobby initialSettings.gameMode', () => {
  const schema = ClientEventSchemas.create_lobby;
  const base = { lobbyName: 'L', hostName: 'H' };
  it('keeps simple (not stripped)', () => {
    const r = schema.safeParse({ ...base, initialSettings: { gameMode: 'simple' } });
    expect(r.success).toBe(true);
    if (r.success) expect(r.data.initialSettings?.gameMode).toBe('simple');
  });
  it('rejects unknown modes', () => {
    expect(schema.safeParse({ ...base, initialSettings: { gameMode: 'chess' } }).success).toBe(false);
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

describe('Jira base URL restriction (WR-03)', () => {
  const parse = (baseUrl: unknown) =>
    UpdateJiraSettingsPayloadSchema.parse({ jiraSettings: { baseUrl } }).jiraSettings.baseUrl;

  it.each([
    'https://yourcompany.atlassian.net/browse/',
    'http://jira.internal:8080/browse/',
    'HTTPS://Jira.Example.com/browse/',
  ])('keeps %s', url => {
    expect(parse(url)).toBe(url);
  });

  it('keeps an empty string and an absent value', () => {
    expect(parse('')).toBe('');
    expect(UpdateJiraSettingsPayloadSchema.parse({ jiraSettings: {} }).jiraSettings.baseUrl).toBeUndefined();
  });

  it.each([
    'javascript:alert(1)//',
    'JavaScript:alert(1)',
    'data:text/html,<script>alert(1)</script>',
    'jira.example.com/browse/',
    '//evil.example.com/',
    'https://',
    42,
    `https://example.com/${'a'.repeat(2048)}`,
  ])('drops %s to undefined', v => {
    expect(parse(v)).toBeUndefined();
  });

  it('create_lobby with a stale unsafe saved base URL still parses, without the URL', () => {
    const r = ClientEventSchemas.create_lobby.safeParse({
      lobbyName: 'Lobby', hostName: 'Host',
      initialSettings: { jiraSettings: { baseUrl: 'javascript:alert(1)' } },
    });
    expect(r.success).toBe(true);
    if (r.success) {
      const j = (r.data as { initialSettings?: { jiraSettings?: { baseUrl?: string } } }).initialSettings?.jiraSettings;
      expect(j?.baseUrl).toBeUndefined();
    }
  });

  it('isSafeJiraBaseUrl agrees with the schema', () => {
    expect(isSafeJiraBaseUrl('https://jira.example.com/browse/')).toBe(true);
    expect(isSafeJiraBaseUrl('javascript:alert(1)')).toBe(false);
    expect(isSafeJiraBaseUrl(undefined)).toBe(false);
  });
});

describe('TargetPlayerPayloadSchema (55.1-22)', () => {
  it('accepts a target id', () => {
    expect(TargetPlayerPayloadSchema.safeParse({ targetPlayerId: 'abc' }).success).toBe(true);
  });
  it('rejects missing, empty and oversized ids', () => {
    expect(TargetPlayerPayloadSchema.safeParse({}).success).toBe(false);
    expect(TargetPlayerPayloadSchema.safeParse({ targetPlayerId: '' }).success).toBe(false);
    expect(TargetPlayerPayloadSchema.safeParse({ targetPlayerId: 'x'.repeat(65) }).success).toBe(false);
  });
  it('rejects a forged playerId (strict)', () => {
    expect(TargetPlayerPayloadSchema.safeParse({ targetPlayerId: 'x', playerId: 'host' }).success).toBe(false);
  });
  it('is registered for the three events', () => {
    for (const e of ['transfer_host', 'add_co_host', 'remove_co_host'] as const) {
      expect(ClientEventSchemas[e]).toBe(TargetPlayerPayloadSchema);
    }
  });
});

describe('FinalizeEstimatePayloadSchema (Phase 63 D-10)', () => {
  it('is the registered finalize_estimate schema', () => {
    expect(ClientEventSchemas.finalize_estimate).toBe(FinalizeEstimatePayloadSchema);
  });

  it.each([{}, { developers: 5 }, { qa: 8 }, { developers: 3, qa: 5 }, { storyPoints: 5 }, { developers: 3, storyPoints: 5 }])('accepts %j', p => {
    expect(FinalizeEstimatePayloadSchema.safeParse(p).success).toBe(true);
  });

  it.each([
    { estimate: 5 },
    { developers: '5' },
    { qa: Number.NaN },
    { developers: Number.POSITIVE_INFINITY },
    { qa: 5, playerId: 'host' },
    { storyPoints: '5' },
    { storyPoints: Number.NaN },
    { storyPoints: Number.POSITIVE_INFINITY },
    { storyPoints: 5, playerId: 'host' },
    null,
  ])('rejects %j', p => {
    expect(FinalizeEstimatePayloadSchema.safeParse(p).success).toBe(false);
  });
});

describe('break vote and Simple-mode contracts (Phase 57-03)', () => {
  it.each(['submit_score', 'update_discussion_vote'] as const)('%s accepts break, ? and numbers; rejects other strings', (ev) => {
    const schema = ClientEventSchemas[ev];
    expect(schema.safeParse({ score: 'break' }).success).toBe(true);
    expect(schema.safeParse({ score: '?' }).success).toBe(true);
    expect(schema.safeParse({ score: 8 }).success).toBe(true);
    expect(schema.safeParse({ score: 'coffee' }).success).toBe(false);
  });

  it('keeps autoReveal through the settings gateway and defaults it to false', () => {
    const on = UpdateEstimationSettingsPayloadSchema.parse({ estimationSettings: { scaleType: 'fibonacci', autoReveal: true } });
    expect(on.estimationSettings.autoReveal).toBe(true);
    const off = UpdateEstimationSettingsPayloadSchema.parse({ estimationSettings: { scaleType: 'fibonacci' } });
    expect(off.estimationSettings.autoReveal).toBe(false);
  });

  it('keeps autoReveal on create_lobby initialSettings', () => {
    const r = ClientEventSchemas.create_lobby.safeParse({
      lobbyName: 'L', hostName: 'H',
      initialSettings: { estimationSettings: { scaleType: 'fibonacci', autoReveal: true } },
    });
    expect(r.success).toBe(true);
    if (r.success) expect(r.data.initialSettings?.estimationSettings?.autoReveal).toBe(true);
  });

  describe('PlayerSchema.seatIndex', () => {
    const base = { id: 'p', name: 'n', avatar: 'warrior', avatarClass: 'warrior', team: 'developers', isHost: false, hasSubmittedScore: false };
    it('accepts 0, 3 and absent', () => {
      expect(PlayerSchema.safeParse({ ...base, seatIndex: 0 }).success).toBe(true);
      expect(PlayerSchema.safeParse({ ...base, seatIndex: 3 }).success).toBe(true);
      expect(PlayerSchema.safeParse(base).success).toBe(true);
    });
    it('rejects -1 and 1.5', () => {
      expect(PlayerSchema.safeParse({ ...base, seatIndex: -1 }).success).toBe(false);
      expect(PlayerSchema.safeParse({ ...base, seatIndex: 1.5 }).success).toBe(false);
    });
  });
});

describe('throw_item schema (Phase 58)', () => {
  const schema = ClientEventSchemas.throw_item;
  const ok = { targetId: 'p2', throwableId: 'mug' };
  it('accepts a target and an item', () => {
    expect(schema.safeParse(ok).success).toBe(true);
    expect(schema.safeParse({ ...ok, targetId: 'x'.repeat(64) }).success).toBe(true);
  });
  it('rejects an unknown item or a bad targetId', () => {
    expect(schema.safeParse({ ...ok, throwableId: 'anvil' }).success).toBe(false);
    expect(schema.safeParse({ ...ok, targetId: '' }).success).toBe(false);
    expect(schema.safeParse({ ...ok, targetId: 'x'.repeat(65) }).success).toBe(false);
    expect(schema.safeParse({ targetId: 'p2' }).success).toBe(false);
    expect(schema.safeParse(undefined).success).toBe(false);
  });
  it('rejects any extra key, so no coordinates, outcome or sender can be sent', () => {
    for (const extra of [{ x: 1 }, { outcome: 'hit' }, { fromId: 'p1' }]) {
      expect(schema.safeParse({ ...ok, ...extra }).success).toBe(false);
    }
  });
});

describe('set_throw_preference schema (Phase 58)', () => {
  const schema = ClientEventSchemas.set_throw_preference;
  it('accepts a boolean', () => {
    expect(schema.safeParse({ allowThrows: false }).success).toBe(true);
    expect(schema.safeParse({ allowThrows: true }).success).toBe(true);
  });
  it('rejects non-booleans and extra keys', () => {
    expect(schema.safeParse({ allowThrows: 'no' }).success).toBe(false);
    expect(schema.safeParse({}).success).toBe(false);
    expect(schema.safeParse({ allowThrows: false, playerId: 'p1' }).success).toBe(false);
  });
});

describe('EstimationSettingsSchema throwingEnabled (D-22)', () => {
  const base = { scaleType: 'fibonacci' };
  it('keeps true and false', () => {
    expect(EstimationSettingsSchema.parse({ ...base, throwingEnabled: true }).throwingEnabled).toBe(true);
    expect(EstimationSettingsSchema.parse({ ...base, throwingEnabled: false }).throwingEnabled).toBe(false);
  });
  it('leaves it absent when absent (no default)', () => {
    expect(EstimationSettingsSchema.parse(base)).not.toHaveProperty('throwingEnabled');
  });
  it('survives the update_estimation_settings payload', () => {
    const r = UpdateEstimationSettingsPayloadSchema.parse({
      estimationSettings: { ...base, throwingEnabled: false },
    });
    expect(r.estimationSettings.throwingEnabled).toBe(false);
  });
});

describe('AvatarClassSchema', () => {
  it('accepts every registered class', () => {
    for (const id of Object.keys(AVATAR_CLASSES)) {
      expect(AvatarClassSchema.safeParse(id).success, id).toBe(true);
    }
  });
  it.each(['toString', '__proto__', 'necromancer'])('rejects %s', (id) => {
    expect(AvatarClassSchema.safeParse(id).success).toBe(false);
  });
});
