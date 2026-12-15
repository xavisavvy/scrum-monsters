import { describe, it, expect, vi, beforeEach } from 'vitest';
import { readFileSync } from 'fs';
import { resolve } from 'path';
import {
  deliverSpellSnapshot,
  subscribeSpellSnapshot,
  resetSpellSnapshotBufferForTests,
  PENDING_SNAPSHOT_TTL_MS,
} from './spellSnapshotBuffer';

const entry = { playerId: 'a', message: 'haste Bob', ageMs: 1000 };

describe('spellSnapshotBuffer', () => {
  beforeEach(() => resetSpellSnapshotBufferForTests());

  it('delivers straight to a mounted subscriber', () => {
    const fn = vi.fn();
    subscribeSpellSnapshot(fn, 0);
    deliverSpellSnapshot([entry], 50);
    expect(fn).toHaveBeenCalledWith([entry]);
  });

  it('holds a snapshot that arrives before the Lobby mounts, with ages advanced by the wait', () => {
    deliverSpellSnapshot([entry], 1000);
    const fn = vi.fn();
    subscribeSpellSnapshot(fn, 1400);
    expect(fn).toHaveBeenCalledWith([{ ...entry, ageMs: 1400 }]);
  });

  it('hands a held snapshot over only once', () => {
    deliverSpellSnapshot([entry], 0);
    const first = vi.fn();
    const unsubscribe = subscribeSpellSnapshot(first, 10);
    unsubscribe();
    const second = vi.fn();
    subscribeSpellSnapshot(second, 20);
    expect(first).toHaveBeenCalledTimes(1);
    expect(second).not.toHaveBeenCalled();
  });

  it('drops a held snapshot older than the TTL', () => {
    deliverSpellSnapshot([entry], 0);
    const fn = vi.fn();
    subscribeSpellSnapshot(fn, PENDING_SNAPSHOT_TTL_MS + 1);
    expect(fn).not.toHaveBeenCalled();
  });

  it('holds again after the subscriber unmounts', () => {
    const fn = vi.fn();
    const unsubscribe = subscribeSpellSnapshot(fn, 0);
    unsubscribe();
    deliverSpellSnapshot([entry], 5);
    expect(fn).not.toHaveBeenCalled();
  });
});

describe('spell snapshot wiring (static)', () => {
  it('the socket layer delivers into the buffer and Lobby subscribes to it', () => {
    const handlers = readFileSync(resolve(__dirname, '../socket/eventHandlers.ts'), 'utf-8');
    expect(handlers).toContain("socket.on('lobby:spell_snapshot'");
    expect(handlers).toContain("socket.off('lobby:spell_snapshot')");
    expect(handlers).toContain('deliverSpellSnapshot(');
    const lobby = readFileSync(resolve(__dirname, '../../components/game/Lobby.tsx'), 'utf-8');
    expect(lobby).toContain('subscribeSpellSnapshot(');
    expect(lobby).not.toContain("socket.on('lobby:spell_snapshot'");
  });
});
