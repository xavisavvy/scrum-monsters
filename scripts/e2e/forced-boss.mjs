#!/usr/bin/env node
/**
 * Runs e2e/new-bosses.spec.ts against one local server per forced boss.
 *
 *   node scripts/e2e/forced-boss.mjs
 *   node scripts/e2e/forced-boss.mjs heisenbug -- --grep "intro card"
 *
 * Boss names before `--` limit the runs; arguments after it go to Playwright.
 * Set E2E_SHOT_DIR to a folder outside the repo to keep screenshots, and E2E_PORT
 * (with a different --output after `--`) to run two at once.
 *
 * The server comes from ./server.mjs and is stopped through its own handle.
 */

/* global AbortController */
import { playwrightCli, portInUse, startProcess, startServer, stopProcess } from './server.mjs';

const PORT = Number(process.env.E2E_PORT) || 5015;
const BOSSES = ['heisenbug', 'meeting-lich', 'bug-hydra'];

let server;
let tests;
const interrupted = new AbortController();

async function interrupt() {
  interrupted.abort();
  await Promise.all([stopProcess(tests), stopProcess(server)]);
}
for (const signal of ['SIGINT', 'SIGTERM', 'SIGBREAK']) process.on(signal, interrupt);

async function runBoss(boss, extraArgs) {
  if (await portInUse(PORT)) {
    throw new Error(`port ${PORT} is already in use. Nothing was started or stopped; free it and run again.`);
  }
  console.log(`\n=== ${boss}: starting the server on port ${PORT} ===`);
  try {
    server = await startServer({ port: PORT, boss, signal: interrupted.signal });
    if (interrupted.signal.aborted) return 1;
    const args = [playwrightCli(), 'test', 'e2e/new-bosses.spec.ts', '--project=chromium', '--workers=4'];
    if (boss === 'bug-hydra') args.push('--grep', '@card-height');
    tests = startProcess([...args, ...extraArgs], { ...process.env, BASE_URL: server.baseURL, E2E_FORCED_BOSS: boss });
    return await tests.exited;
  } catch (error) {
    if (interrupted.signal.aborted) return 1;
    throw error;
  } finally {
    await stopProcess(tests);
    await stopProcess(server);
    if (await portInUse(PORT)) {
      console.error(`port ${PORT} still answers after the server was stopped`);
      process.exitCode = 1;
    }
  }
}

const argv = process.argv.slice(2);
const split = argv.indexOf('--');
const named = split === -1 ? argv : argv.slice(0, split);
const extraArgs = split === -1 ? [] : argv.slice(split + 1);

const unknown = named.filter((boss) => !BOSSES.includes(boss));
if (unknown.length) {
  console.error(`unknown boss: ${unknown.join(', ')} (one of ${BOSSES.join(', ')})`);
  process.exit(1);
}

const failed = [];
try {
  for (const boss of named.length ? named : BOSSES) {
    if (interrupted.signal.aborted) break;
    if ((await runBoss(boss, extraArgs)) !== 0) failed.push(boss);
  }
} catch (error) {
  console.error(`forced-boss: ${error.message}`);
  process.exit(1);
}

if (interrupted.signal.aborted) process.exitCode = 130;
else if (failed.length) {
  console.error(`forced-boss: failed for ${failed.join(', ')}`);
  process.exitCode = 1;
} else console.log('forced-boss: all runs passed');
