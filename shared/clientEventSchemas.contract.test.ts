import { describe, it, expect } from 'vitest';
import { ClientEventSchemas, ReconnectResultSchema, validatePayload } from './socket-schemas';

/**
 * Contract tests for the central socket validation gateway (Security: M-2).
 * The websocket layer now validates every client event against
 * ClientEventSchemas before the handler runs, so a schema that is stricter
 * than the real client payload would silently break that feature. These tests
 * lock the two failure classes that unit tests don't exercise:
 *   1. no-arg events must accept the `undefined` Socket.IO delivers, and
 *   2. representative real payloads must pass / malformed ones must fail.
 */

// Events the client emits with NO argument → handler receives `undefined`.
const NO_ARG_EVENTS = [
  'leave_lobby', 'start_battle', 'proceed_next_level', 'restart_game',
  'abandon_quest', 'force_reveal', 'youtube_stop', 'heal_party',
  'return_to_lobby', 'client_heartbeat',
] as const;

describe('ClientEventSchemas contract (M-2)', () => {
  it('no-arg events accept undefined (Socket.IO no-payload emit)', () => {
    for (const event of NO_ARG_EVENTS) {
      const schema = ClientEventSchemas[event];
      expect(schema, `${event} missing from registry`).toBeDefined();
      const r = validatePayload(schema as never, undefined);
      expect(r.success, `${event} schema must accept undefined`).toBe(true);
    }
  });

  it('accepts representative valid payloads for key mutating events', () => {
    const valid: Array<[keyof typeof ClientEventSchemas, unknown]> = [
      ['create_lobby', { lobbyName: 'My Lobby', hostName: 'Alice' }],
      ['join_lobby', { lobbyId: 'ABC123', playerName: 'Bob' }],
      ['assign_team', { playerId: 'p1', team: 'developers' }],
      ['change_own_team', { team: 'qa' }],
      ['update_game_mode', { gameMode: 'simple' }],
      ['submit_score', { score: 8 }],
      ['submit_score', { score: '?' }],
      ['lobby_player_pos', { x: 12.5, y: 80, direction: 'left' }],
      ['lobby_player_pos', { x: 12.5, y: 80 }], // direction optional
      ['finalize_estimate', { qa: 5 }], // Phase 63 D-10: per-team picks
      ['finalize_estimate', { storyPoints: 5 }], // Phase 63 D-16: single ticket pick
      ['throw_item', { targetId: 'p2', throwableId: 'mug' }], // Phase 58
      ['set_throw_preference', { allowThrows: false }],
      ['remove_player', { targetPlayerId: 'p2' }], // Phase 64
    ];
    for (const [event, payload] of valid) {
      const r = validatePayload(ClientEventSchemas[event] as never, payload);
      expect(r.success, `${event} should accept ${JSON.stringify(payload)}`).toBe(true);
    }
  });

  it('rejects malformed payloads for those events', () => {
    const invalid: Array<[keyof typeof ClientEventSchemas, unknown]> = [
      ['create_lobby', { lobbyName: '', hostName: 'Alice' }],      // empty name
      ['create_lobby', { hostName: 'Alice' }],                     // missing lobbyName
      ['join_lobby', { lobbyId: 'ABC' }],                          // missing playerName
      ['assign_team', { playerId: 'p1', team: 'ghosts' }],         // invalid team
      ['change_own_team', {}],                                     // missing team
      ['update_game_mode', { gameMode: 'chess' }],                 // unknown mode
      ['submit_score', { score: {} }],                             // wrong type
      ['lobby_player_pos', { x: 'nope', y: 80 }],                  // wrong type
      ['finalize_estimate', { estimate: 5 }],                      // Phase 63 D-10: old shape
      ['finalize_estimate', { storyPoints: '5' }],                 // D-16: numbers only
      ['throw_item', { targetId: 'p2', throwableId: 'anvil' }],    // unknown item
      ['throw_item', { targetId: 'p2', throwableId: 'mug', x: 1 }], // no coordinates
      ['set_throw_preference', { allowThrows: 'no' }],             // wrong type
      ['remove_player', { targetPlayerId: '' }],                   // empty id
      ['remove_player', { targetPlayerId: 'x'.repeat(65) }],       // id too long
      ['remove_player', { targetPlayerId: 'p2', playerId: 'p1' }], // no forged actor
    ];
    for (const [event, payload] of invalid) {
      const r = validatePayload(ClientEventSchemas[event] as never, payload);
      expect(r.success, `${event} should reject ${JSON.stringify(payload)}`).toBe(false);
    }
  });
});

describe('ReconnectResultSchema (Phase 64)', () => {
  it("accepts 'removed' and still rejects an unknown result", () => {
    expect(ReconnectResultSchema.safeParse('removed').success).toBe(true);
    expect(ReconnectResultSchema.safeParse('kicked').success).toBe(false);
  });
});
