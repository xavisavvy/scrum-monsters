import { describe, it, expect } from 'vitest';
import { ClientEventSchemas } from './socket-schemas';

describe('ClientEventSchemas', () => {
  it('has exactly 49 entries (parity with ClientToServerEvents)', () => {
    expect(Object.keys(ClientEventSchemas).length).toBe(49);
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
