// @vitest-environment node
/**
 * Class mastery against a real Postgres (Phase 60 D-22).
 *
 * Runs only with TEST_DATABASE_URL set, against a database on this machine that already has
 * the migrations applied. CI does this in the validate-migrations job.
 */

import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { users } from '../shared/schema';
import { ClassMasteryManager } from './domains/ClassMasteryManager';
import { ScopedEventBus } from './events';
import { PgStorage } from './storage';

const LOCAL_HOSTS = ['localhost', '127.0.0.1'];

/**
 * Whether every host the driver would connect to is this machine. It asks the driver, which
 * reads some URLs differently from `new URL` (`?host=`, `#@`). Nothing connects here.
 */
function isLocalDatabase(connectionString: string): boolean {
  const hosts = postgres(connectionString).options.host;
  return hosts.length > 0 && hosts.every((host) => LOCAL_HOSTS.includes(host));
}

describe('the guard on TEST_DATABASE_URL', () => {
  it.each([
    'postgresql://postgres:postgres@localhost:5432/test',
    'postgresql://postgres:postgres@127.0.0.1:55432/test',
  ])('allows %s', (url) => {
    expect(isLocalDatabase(url)).toBe(true);
  });

  it.each([
    'postgresql://app:secret@db.example.com:5432/scrummonsters',
    'postgresql://app:secret@localhost.example.com/test',
    'postgresql://app:secret@localhost,db.example.com/test',
    'postgresql://app:secret@localhost/test?host=db.example.com',
    'postgresql://app:secret@localhost#@db.example.com/test',
  ])('refuses %s', (url) => {
    expect(isLocalDatabase(url)).toBe(false);
  });
});

const url = process.env.TEST_DATABASE_URL;
const skipNote = url ? '' : ' (skipped: TEST_DATABASE_URL is not set)';

describe.skipIf(!url)(`class mastery in Postgres${skipNote}`, () => {
  let storage: PgStorage | undefined;
  let userId: number | undefined;

  beforeAll(async () => {
    if (!isLocalDatabase(url!)) {
      throw new Error('TEST_DATABASE_URL must point at localhost or 127.0.0.1');
    }
    storage = new PgStorage(url!, { max: 1 });
    const user = await storage.createUser({ username: `mastery-proof-${randomUUID()}` });
    userId = user.id;
    await storage.updateClassMastery(userId, 'artificer', 1000, 'Expert');
    await storage.updateClassMastery(userId, 'artificer', 5000, 'Master');
  });

  afterAll(async () => {
    if (!storage) return;
    // The mastery rows go with the user (on delete cascade).
    if (userId !== undefined) {
      await drizzle(storage.getSql()).delete(users).where(eq(users.id, userId));
    }
    await storage.close();
  });

  it('keeps one artificer row, with the values saved last', async () => {
    const rows = await storage!.getAllClassMastery(userId!);

    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ avatarClass: 'artificer', classXP: 5000, currentTier: 'Master' });
  });

  it('is Master for a new ClassMasteryManager that loads the user', async () => {
    const manager = new ClassMasteryManager({
      eventBus: new ScopedEventBus(),
      getPlayerClass: () => 'artificer',
      getVoters: () => [],
      storage,
    });

    await manager.loadAllClassMastery('lobby1', 'player1', userId!);

    expect(manager.getMasteryTier('lobby1', 'player1', 'artificer')).toBe('Master');
  });
});
