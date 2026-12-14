import { describe, it, expect } from 'vitest';
import { ClientEventSchemas, UpdateTimerSettingsPayloadSchema, UpdateJiraSettingsPayloadSchema } from './socket-schemas';
import { isSafeJiraBaseUrl } from './jiraUrl';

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
