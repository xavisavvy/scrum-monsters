/**
 * The gameplay metrics are actually recorded (UAT bug #6: 13 of 17 declared
 * metrics were never recorded, so /metrics showed nothing about gameplay).
 */
import { describe, it, expect, afterEach } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { Counter, Gauge, Histogram, type Metric } from 'prom-client';
import * as metricsModule from './metrics';
import {
  activeLobbies,
  activePlayers,
  playersByPhase,
  votesSubmitted,
  voteValueDistribution,
  timeToConsensus,
  consensusBonusRate,
  damageDealt,
  bossDefeated,
  gamesCompleted,
  recordRoundConsensus,
  recordVote,
  updateLobbyGauges,
} from './metrics';
import { registerGameplayMetrics } from './gameplayMetrics';
import { ScopedEventBus } from './events';
import { gameState } from './gameState';
import { estimationManager, sessionManager } from './domains/index.js';
import type { Lobby } from '@shared/gameEvents';

/** Histogram values carry the series name (_bucket/_sum/_count); counters and gauges don't. */
type SeriesValue = { value: number; labels: Record<string, string | number>; metricName?: string };

async function series(metric: Metric): Promise<SeriesValue[]> {
  return (await metric.get()).values as SeriesValue[];
}

/** Current value of a counter or gauge series. */
async function value(metric: Metric, labels: Record<string, string> = {}): Promise<number> {
  const match = (await series(metric)).find((v) =>
    Object.entries(labels).every(([k, l]) => v.labels[k] === l),
  );
  return match?.value ?? 0;
}

/** Number of observations recorded by a histogram. */
async function observations(metric: Metric): Promise<number> {
  return (await series(metric)).find((v) => v.metricName?.endsWith('_count'))?.value ?? 0;
}

describe('updateLobbyGauges', () => {
  it('counts lobbies, players and players per phase', async () => {
    updateLobbyGauges([
      { gamePhase: 'battle', players: [{}, {}, {}] },
      { gamePhase: 'lobby', players: [{}] },
      { gamePhase: 'battle', players: [{}, {}] },
    ]);

    expect(await value(activeLobbies)).toBe(3);
    expect(await value(activePlayers)).toBe(6);
    expect(await value(playersByPhase, { phase: 'battle' })).toBe(5);
    expect(await value(playersByPhase, { phase: 'lobby' })).toBe(1);
    expect(await value(playersByPhase, { phase: 'discussion' })).toBe(0);
  });

  it('drops a phase back to 0 once its lobbies move on', async () => {
    updateLobbyGauges([{ gamePhase: 'reveal', players: [{}] }]);
    updateLobbyGauges([{ gamePhase: 'discussion', players: [{}] }]);

    expect(await value(playersByPhase, { phase: 'reveal' })).toBe(0);
    expect(await value(playersByPhase, { phase: 'discussion' })).toBe(1);
  });
});

describe('recordVote', () => {
  it('counts an abstain but leaves it out of the value distribution', async () => {
    const votesBefore = await value(votesSubmitted, { team: 'qa' });
    const valuesBefore = await observations(voteValueDistribution);

    recordVote('qa', '?');
    recordVote('qa', 8);

    expect(await value(votesSubmitted, { team: 'qa' })).toBe(votesBefore + 2);
    expect(await observations(voteValueDistribution)).toBe(valuesBefore + 1);
  });
});

describe('recordRoundConsensus', () => {
  it('reports the share of rounds that reached consensus', async () => {
    recordRoundConsensus(true);
    recordRoundConsensus(false);
    recordRoundConsensus(true);
    recordRoundConsensus(true);

    // This file's module instance starts at zero rounds.
    expect(await value(consensusBonusRate)).toBe(0.75);
  });
});

describe('registerGameplayMetrics', () => {
  it('records damage dealt to a boss', async () => {
    const bus = new ScopedEventBus();
    registerGameplayMetrics(bus);
    const before = await observations(damageDealt);

    bus.emit('combat:boss_damaged', { lobbyId: 'L1', playerId: 'p1', damage: 25, bossHealth: 75 });

    expect(await observations(damageDealt)).toBe(before + 1);
  });

  it('counts each boss once, even when attacks at 0 HP re-announce the defeat', async () => {
    const bus = new ScopedEventBus();
    registerGameplayMetrics(bus);
    const before = await value(bossDefeated);

    bus.emit('combat:boss_defeated', { lobbyId: 'L2', bossId: 'golem' });
    bus.emit('combat:boss_defeated', { lobbyId: 'L2', bossId: 'golem' });
    expect(await value(bossDefeated)).toBe(before + 1);

    // The next ticket's battle brings a new boss.
    bus.emit('combat:battle_initialized', { lobbyId: 'L2', bossId: 'golem', bossMaxHp: 100 });
    bus.emit('combat:boss_defeated', { lobbyId: 'L2', bossId: 'golem' });
    expect(await value(bossDefeated)).toBe(before + 2);
  });

  it('counts a game once as a victory or a defeat, and again after play-again', async () => {
    const bus = new ScopedEventBus();
    registerGameplayMetrics(bus);
    const wins = await value(gamesCompleted, { outcome: 'victory' });
    const losses = await value(gamesCompleted, { outcome: 'defeat' });

    bus.emit('session:phase_changed', { lobbyId: 'L3', oldPhase: 'discussion', newPhase: 'victory' });
    bus.emit('session:phase_changed', { lobbyId: 'L3', oldPhase: 'discussion', newPhase: 'victory' });
    bus.emit('session:phase_changed', { lobbyId: 'L4', oldPhase: 'battle', newPhase: 'game_over' });

    expect(await value(gamesCompleted, { outcome: 'victory' })).toBe(wins + 1);
    expect(await value(gamesCompleted, { outcome: 'defeat' })).toBe(losses + 1);

    bus.emit('session:phase_changed', { lobbyId: 'L3', oldPhase: 'victory', newPhase: 'lobby' });
    bus.emit('session:phase_changed', { lobbyId: 'L3', oldPhase: 'discussion', newPhase: 'victory' });
    expect(await value(gamesCompleted, { outcome: 'victory' })).toBe(wins + 2);
  });

  it('subscribes only once per bus', async () => {
    const bus = new ScopedEventBus();
    registerGameplayMetrics(bus);
    registerGameplayMetrics(bus);
    const before = await observations(damageDealt);

    bus.emit('combat:boss_damaged', { lobbyId: 'L5', playerId: 'p1', damage: 10, bossHealth: 90 });

    expect(await observations(damageDealt)).toBe(before + 1);
  });
});

describe('voting in gameState records vote metrics', () => {
  const gs = gameState as unknown as { lobbies: Map<string, Lobby> };
  let lobbyId = '';

  function battleLobby(): Lobby {
    lobbyId = `metrics-${Math.random().toString(36).slice(2, 10)}`;
    return {
      id: lobbyId,
      name: 'metrics',
      hostId: 'mv-d1',
      players: [
        { id: 'mv-d1', name: 'Dev1', team: 'developers', isHost: true, hasSubmittedScore: false, level: 1 },
        { id: 'mv-d2', name: 'Dev2', team: 'developers', isHost: false, hasSubmittedScore: false, level: 1 },
      ],
      teams: { developers: [], qa: [], spectators: [] },
      gamePhase: 'battle',
      tickets: [],
      completedTickets: [],
      votingStartedAt: Date.now() - 12_000,
      estimationSettings: { scaleType: 'fibonacci' },
    } as unknown as Lobby;
  }

  afterEach(() => {
    estimationManager.cleanupLobby(lobbyId);
    gs.lobbies.delete(lobbyId);
    (sessionManager as unknown as { lobbies: Map<string, Lobby> }).lobbies.delete(lobbyId);
    const index = (sessionManager as unknown as { playerToLobby: Map<string, string> }).playerToLobby;
    for (const id of ['mv-d1', 'mv-d2']) index.delete(id);
  });

  it('counts first votes only, times the round, and scores its consensus', async () => {
    const lobby = battleLobby();
    gs.lobbies.set(lobby.id, lobby);
    (sessionManager as unknown as { lobbies: Map<string, Lobby> }).lobbies.set(lobby.id, lobby);
    const index = (sessionManager as unknown as { playerToLobby: Map<string, string> }).playerToLobby;
    for (const p of lobby.players) index.set(p.id, lobby.id);
    gameState.syncPlayerToLobby('mv-d1', lobby);
    gameState.syncPlayerToLobby('mv-d2', lobby);

    const votesBefore = await value(votesSubmitted, { team: 'developers' });
    const timedBefore = await observations(timeToConsensus);

    estimationManager.castVote('mv-d1', 5);
    estimationManager.castVote('mv-d1', 8); // changes Dev1's vote: not a new vote
    expect(await value(votesSubmitted, { team: 'developers' })).toBe(votesBefore + 1);
    expect(await observations(timeToConsensus)).toBe(timedBefore);

    estimationManager.castVote('mv-d2', 8); // last vote: round complete
    expect(await value(votesSubmitted, { team: 'developers' })).toBe(votesBefore + 2);
    expect(await observations(timeToConsensus)).toBe(timedBefore + 1);
    // the last vote completed the round and the manager revealed it (both voted 8)
    expect(lobby.gamePhase).toBe('discussion');
    expect(await value(consensusBonusRate)).toBeGreaterThan(0);
  });
});

describe('every declared metric is recorded somewhere', () => {
  // Guards against the metrics layer drifting out of use again: a metric
  // registered in metrics.ts must be updated by server code, either directly
  // or through a metrics.ts helper that server code calls.
  const serverDir = __dirname;
  // Normalize CRLF: Windows checkouts (core.autocrlf) would otherwise defeat
  // the `\n}\n` helper-body match below and fail every recording-site check.
  const metricsSource = readFileSync(join(serverDir, 'metrics.ts'), 'utf8').replace(/\r\n/g, '\n');

  function serverSources(dir: string): string[] {
    return readdirSync(dir).flatMap((name) => {
      const path = join(dir, name);
      if (statSync(path).isDirectory()) return name === 'test' ? [] : serverSources(path);
      return /\.ts$/.test(name) && !/\.test\.ts$/.test(name) && name !== 'metrics.ts' ? [path] : [];
    });
  }
  const otherCode = serverSources(serverDir).map((f) => readFileSync(f, 'utf8')).join('\n');
  const usedOutside = (name: string) => new RegExp(`\\b${name}\\b`).test(otherCode);

  // Helper bodies in metrics.ts that server code actually calls.
  const calledHelperBodies = [...metricsSource.matchAll(/export function (\w+)\([\s\S]*?\n}\n/g)]
    .filter(([, name]) => usedOutside(name))
    .map(([body]) => body)
    .join('\n');

  const declared = [...metricsSource.matchAll(/export const (\w+) = new (?:Counter|Gauge|Histogram)\(/g)].map(
    ([, name]) => name,
  );

  it('finds every metric metrics.ts exports', () => {
    const exported = Object.entries(metricsModule)
      .filter(([, v]) => v instanceof Counter || v instanceof Gauge || v instanceof Histogram)
      .map(([name]) => name)
      .sort();
    expect([...declared].sort()).toEqual(exported);
  });

  it.each(declared)('%s has a recording site', (name) => {
    const recorded = usedOutside(name) || new RegExp(`\\b${name}\\.(inc|dec|set|observe|labels)\\(`).test(calledHelperBodies);
    expect(recorded, `${name} is declared in metrics.ts but nothing records it`).toBe(true);
  });
});
