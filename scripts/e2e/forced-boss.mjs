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
 * The server is one Node process with no npx or shell around it, so it is
 * stopped through its own handle. Nothing is ever looked up by name or port.
 */

/* global fetch, setTimeout, AbortSignal */
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const PORT = Number(process.env.E2E_PORT) || 5015;
const BASE_URL = `http://127.0.0.1:${PORT}`;
const HEALTH_TIMEOUT_MS = 60_000;
const BOSSES = ['heisenbug', 'meeting-lich', 'bug-hydra'];

// Resolved, not a relative path: in a git worktree node_modules sits higher up.
const require = createRequire(path.join(ROOT, 'package.json'));
const PLAYWRIGHT_CLI = path.join(path.dirname(require.resolve('@playwright/test/package.json')), 'cli.js');

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** Connecting is the test: on Windows a second listener on :: succeeds while the port is held. */
function answers(host) {
  return new Promise((resolve) => {
    const socket = net.connect({ port: PORT, host }, () => {
      socket.destroy();
      resolve(true);
    });
    socket.on('error', () => resolve(false));
  });
}

const portInUse = async () => (await Promise.all(['127.0.0.1', '::1'].map(answers))).includes(true);

/** A child and a promise for its exit code, attached at spawn so an early exit is never missed. */
function start(args, env) {
  const child = spawn(process.execPath, args, { cwd: ROOT, env, stdio: 'inherit' });
  const exited = new Promise((resolve) => {
    child.once('exit', (code) => resolve(code ?? 1));
    child.once('error', (error) => {
      console.error(error.message);
      resolve(1);
    });
  });
  const running = () => child.exitCode === null && child.signalCode === null;
  return { child, exited, running };
}

async function stop(proc) {
  if (!proc?.running()) return;
  proc.child.kill();
  await proc.exited;
}

function serverEnv(boss) {
  const env = { ...process.env, NODE_ENV: 'development', PORT: String(PORT), LOG_LEVEL: 'warn', DEV_FORCE_BOSS: boss };
  // No database, cache or login service, whatever this shell has set.
  for (const key of Object.keys(env)) {
    if (/^(DATABASE_URL|UPSTASH_|AUTH0_)/i.test(key)) delete env[key];
  }
  return env;
}

let server;
let tests;
let interrupted = false;

async function interrupt() {
  interrupted = true;
  await Promise.all([stop(tests), stop(server)]);
}
for (const signal of ['SIGINT', 'SIGTERM', 'SIGBREAK']) process.on(signal, interrupt);

async function waitForHealth() {
  const deadline = Date.now() + HEALTH_TIMEOUT_MS;
  while (Date.now() < deadline) {
    if (interrupted) return;
    if (!server.running()) throw new Error('the server exited before it was healthy');
    try {
      const response = await fetch(`${BASE_URL}/api/health`, { signal: AbortSignal.timeout(2000) });
      if (response.ok) return;
    } catch {
      // Not listening yet.
    }
    await sleep(500);
  }
  throw new Error(`no answer from /api/health within ${HEALTH_TIMEOUT_MS / 1000} s`);
}

async function runBoss(boss, extraArgs) {
  if (await portInUse()) {
    throw new Error(`port ${PORT} is already in use. Nothing was started or stopped; free it and run again.`);
  }
  console.log(`\n=== ${boss}: starting the server on port ${PORT} ===`);
  try {
    server = start(['--import', 'tsx', 'server/index.ts'], serverEnv(boss));
    await waitForHealth();
    if (interrupted) return 1;
    const args = [PLAYWRIGHT_CLI, 'test', 'e2e/new-bosses.spec.ts', '--project=chromium', '--workers=4'];
    if (boss === 'bug-hydra') args.push('--grep', '@card-height');
    tests = start([...args, ...extraArgs], { ...process.env, BASE_URL, E2E_FORCED_BOSS: boss });
    return await tests.exited;
  } finally {
    await stop(tests);
    await stop(server);
    if (await portInUse()) {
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
    if (interrupted) break;
    if ((await runBoss(boss, extraArgs)) !== 0) failed.push(boss);
  }
} catch (error) {
  console.error(`forced-boss: ${error.message}`);
  process.exit(1);
}

if (interrupted) process.exitCode = 130;
else if (failed.length) {
  console.error(`forced-boss: failed for ${failed.join(', ')}`);
  process.exitCode = 1;
} else console.log('forced-boss: all runs passed');
