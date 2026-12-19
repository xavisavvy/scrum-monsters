/**
 * WR-03 (Phase 57 gap closure): autoReveal can only change in the lobby phase.
 */

import { describe, it, expect, beforeEach } from 'vitest';
import { SessionManager } from './SessionManager';
import { ScopedEventBus } from '../events';
import { PlayerNotHostError, SessionError } from '../errors/SessionErrors';

describe('SessionManager - updateEstimationSettings autoReveal lock', () => {
  let sm: SessionManager;

  beforeEach(() => {
    sm = new SessionManager({ eventBus: new ScopedEventBus() });
  });

  function setup() {
    const lobby = sm.createLobby('Host', 'L');
    const a = sm.joinLobby(lobby.id, 'Alice').player;
    return { lobby, hostId: lobby.hostId, a };
  }

  it('rejects an autoReveal flip during battle and leaves the settings unchanged', () => {
    const { lobby, hostId } = setup();
    lobby.estimationSettings = { autoReveal: false } as unknown as typeof lobby.estimationSettings;
    lobby.gamePhase = 'battle';
    let caught: unknown;
    try {
      sm.updateEstimationSettings(hostId, { autoReveal: true } as never);
    } catch (e) {
      caught = e;
    }
    expect(caught).toBeInstanceOf(SessionError);
    expect((caught as SessionError).code).toBe('ESTIMATION_SETTINGS_LOCKED');
    expect((caught as SessionError).message).toBe('Auto-reveal can only be changed in the lobby.');
    expect(lobby.estimationSettings?.autoReveal).toBe(false);
  });

  it('accepts an unchanged autoReveal in battle and discussion', () => {
    const { lobby, hostId } = setup();
    lobby.estimationSettings = { autoReveal: true } as unknown as typeof lobby.estimationSettings;
    for (const phase of ['battle', 'discussion'] as const) {
      lobby.gamePhase = phase;
      expect(() => sm.updateEstimationSettings(hostId, { autoReveal: true } as never)).not.toThrow();
    }
  });

  it('accepts an autoReveal flip in the lobby', () => {
    const { lobby, hostId } = setup();
    lobby.gamePhase = 'lobby';
    sm.updateEstimationSettings(hostId, { autoReveal: true } as never);
    expect(lobby.estimationSettings?.autoReveal).toBe(true);
  });

  it('treats a missing autoReveal as false on both sides', () => {
    const { lobby, hostId } = setup();
    lobby.estimationSettings = undefined;
    lobby.gamePhase = 'battle';
    expect(() => sm.updateEstimationSettings(hostId, {} as never)).not.toThrow();
    expect(() => sm.updateEstimationSettings(hostId, { autoReveal: false } as never)).not.toThrow();
  });

  it('rejects a non-host before the phase check', () => {
    const { lobby, a } = setup();
    lobby.gamePhase = 'battle';
    expect(() => sm.updateEstimationSettings(a.id, { autoReveal: true } as never)).toThrow(PlayerNotHostError);
  });
});
