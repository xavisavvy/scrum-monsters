import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { LobbySettingsStorage } from './lobbySettingsStorage';
import { EstimationSettingsSchema } from '@shared/socket-schemas';

describe('LobbySettingsStorage autoAdvance (Phase 42-02a / FIX-05)', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('default settings have autoAdvance === false', () => {
    const s = LobbySettingsStorage.loadSettings();
    expect(s.estimationSettings?.autoAdvance).toBe(false);
  });

  it('round-trips autoAdvance: true through saveSettings/loadSettings', () => {
    LobbySettingsStorage.updateEstimationSettings({
      scaleType: 'fibonacci',
      autoAdvance: true,
    });
    const s = LobbySettingsStorage.loadSettings();
    expect(s.estimationSettings?.autoAdvance).toBe(true);
  });

  it('preserves autoAdvance: true when validating well-formed payload', () => {
    localStorage.setItem(
      'scrum-monsters-lobby-settings',
      JSON.stringify({
        estimationSettings: { scaleType: 'fibonacci', autoAdvance: true },
      }),
    );
    const s = LobbySettingsStorage.loadSettings();
    expect(s.estimationSettings?.autoAdvance).toBe(true);
  });

  it('coerces non-boolean autoAdvance to false (tampered storage)', () => {
    localStorage.setItem(
      'scrum-monsters-lobby-settings',
      JSON.stringify({
        estimationSettings: { scaleType: 'fibonacci', autoAdvance: 'not-a-bool' },
      }),
    );
    const s = LobbySettingsStorage.loadSettings();
    expect(s.estimationSettings?.autoAdvance).toBe(false);
  });
});

describe('EstimationSettingsSchema autoAdvance (Phase 42-02a / FIX-05)', () => {
  it('parses without autoAdvance and defaults to false', () => {
    const result = EstimationSettingsSchema.parse({ scaleType: 'fibonacci' });
    expect(result.autoAdvance).toBe(false);
  });

  it('preserves autoAdvance: true when provided', () => {
    const result = EstimationSettingsSchema.parse({
      scaleType: 'fibonacci',
      autoAdvance: true,
    });
    expect(result.autoAdvance).toBe(true);
  });

  it('rejects non-boolean autoAdvance via zod validation', () => {
    expect(() =>
      EstimationSettingsSchema.parse({
        scaleType: 'fibonacci',
        autoAdvance: 'oops' as any,
      }),
    ).toThrow();
  });
});

describe('LobbySettingsStorage gameMode (Phase 56 / D-11)', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('defaults to battle on a fresh browser', () => {
    expect(LobbySettingsStorage.loadSettings().gameMode).toBe('battle');
  });

  it('round-trips updateGameMode and preserves other categories', () => {
    LobbySettingsStorage.updateEstimationSettings({ scaleType: 'doubling', autoAdvance: true });
    LobbySettingsStorage.updateGameMode('simple');
    const s = LobbySettingsStorage.loadSettings();
    expect(s.gameMode).toBe('simple');
    expect(s.estimationSettings?.scaleType).toBe('doubling');
    expect(s.timerSettings).toBeDefined();
    expect(s.jiraSettings).toBeDefined();
  });

  it.each(['chess', 42])('falls back to battle for corrupt value %s', (bad) => {
    localStorage.setItem('scrum-monsters-lobby-settings', JSON.stringify({ gameMode: bad }));
    expect(LobbySettingsStorage.loadSettings().gameMode).toBe('battle');
  });

  describe('cookie fallback', () => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const store = LobbySettingsStorage as any;
    beforeEach(() => {
      store.useLocalStorage = false;
      LobbySettingsStorage.clearSettings();
    });
    afterEach(() => {
      LobbySettingsStorage.clearSettings();
      store.useLocalStorage = true;
    });

    it('writes sm-lobby-mode and loads it back, then clears it', () => {
      LobbySettingsStorage.saveSettings({ gameMode: 'simple' });
      expect(document.cookie).toContain('sm-lobby-mode=simple');
      expect(LobbySettingsStorage.loadSettings().gameMode).toBe('simple');
      LobbySettingsStorage.clearSettings();
      expect(document.cookie).not.toContain('sm-lobby-mode');
      expect(LobbySettingsStorage.loadSettings().gameMode).toBe('battle');
    });

    it.each(['chess', 'Simple', ''])('falls back to battle for bad mode cookie %j (WR-05)', (bad) => {
      document.cookie = `sm-lobby-mode=${encodeURIComponent(bad)}; path=/`;
      expect(LobbySettingsStorage.loadSettings().gameMode).toBe('battle');
    });

    it('keeps a valid mode cookie and sanitizes the others', () => {
      document.cookie = 'sm-lobby-mode=simple; path=/';
      document.cookie = `sm-lobby-timer=${encodeURIComponent('{"enabled":"yes"}')}; path=/`;
      const loaded = LobbySettingsStorage.loadSettings();
      expect(loaded.gameMode).toBe('simple');
      expect(typeof loaded.timerSettings?.enabled).toBe('boolean');
    });
  });
});

describe('LobbySettingsStorage autoReveal (SIMPLE-10)', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('defaults autoReveal to false', () => {
    expect(LobbySettingsStorage.loadSettings().estimationSettings?.autoReveal).toBe(false);
  });

  it('round-trips autoReveal: true', () => {
    LobbySettingsStorage.updateEstimationSettings({ scaleType: 'fibonacci', autoReveal: true });
    expect(LobbySettingsStorage.loadSettings().estimationSettings?.autoReveal).toBe(true);
  });

  it('coerces a non-boolean autoReveal to false', () => {
    localStorage.setItem(
      'scrum-monsters-lobby-settings',
      JSON.stringify({ estimationSettings: { scaleType: 'fibonacci', autoReveal: 'yes' } }),
    );
    expect(LobbySettingsStorage.loadSettings().estimationSettings?.autoReveal).toBe(false);
  });
});

describe('LobbySettingsStorage throwingEnabled (Phase 58 D-22)', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('defaults to on', () => {
    expect(LobbySettingsStorage.loadSettings().estimationSettings?.throwingEnabled).toBe(true);
  });

  it('round-trips false', () => {
    LobbySettingsStorage.updateEstimationSettings({ scaleType: 'fibonacci', throwingEnabled: false });
    expect(LobbySettingsStorage.loadSettings().estimationSettings?.throwingEnabled).toBe(false);
  });

  it.each(['no', 0, null, undefined])('turns a non-boolean (%j) into on', (bad) => {
    localStorage.setItem(
      'scrum-monsters-lobby-settings',
      JSON.stringify({ estimationSettings: { scaleType: 'fibonacci', throwingEnabled: bad } }),
    );
    expect(LobbySettingsStorage.loadSettings().estimationSettings?.throwingEnabled).toBe(true);
  });
});
