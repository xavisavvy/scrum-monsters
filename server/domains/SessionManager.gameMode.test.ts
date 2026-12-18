/**
 * SessionManager game mode tests (Phase 56). Plan 56-04 extends this file.
 */

import { describe, it, expect, beforeEach } from 'vitest';
import { SessionManager } from './SessionManager';
import { ScopedEventBus } from '../events';

describe('SessionManager - createLobby gameMode', () => {
  let sm: SessionManager;

  beforeEach(() => {
    sm = new SessionManager({ eventBus: new ScopedEventBus() });
  });

  it('defaults to a battle lobby', () => {
    expect(sm.createLobby('Host', 'L').gameMode).toBe('battle');
  });

  it('creates a simple lobby when asked', () => {
    expect(sm.createLobby('Host', 'L', { gameMode: 'simple' }).gameMode).toBe('simple');
  });
});
