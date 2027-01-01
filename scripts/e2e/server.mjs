/**
 * One local server for the browser runners in this folder: start, health wait, stop.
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

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const HEALTH_TIMEOUT_MS = 60_000;
/** Chrome and fetch refuse to talk to these. */
const BLOCKED_PORTS = [5060, 5061];

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export function playwrightCli() {
  // Resolved, not a relative path: in a git worktree node_modules sits higher up.
  const require = createRequire(path.join(ROOT, 'package.json'));
  return path.join(path.dirname(require.resolve('@playwright/test/package.json')), 'cli.js');
}

/** Connecting is the test: on Windows a second listener on :: succeeds while the port is held. */
function answers(port, host) {
  return new Promise((resolve) => {
    const socket = net.connect({ port, host }, () => {
      socket.destroy();
      resolve(true);
    });
    socket.on('error', () => resolve(false));
  });
}

export async function portInUse(port) {
  return (await Promise.all(['127.0.0.1', '::1'].map((host) => answers(port, host)))).includes(true);
}

/**
 * Two runners started together both see a port as free, and the loser's health
 * check would then be answered by the winner's server. So a port is claimed first,
 * by listening on a partner port for as long as the server lives. The system
 * drops the claim when this process ends, so it never goes stale.
 */
function claim(port) {
  return new Promise((resolve) => {
    const lock = net.createServer();
    lock.unref();
    lock.once('error', () => resolve(null));
    lock.listen({ port: port < 45_000 ? port + 20_000 : port - 20_000, host: '127.0.0.1', exclusive: true }, () =>
      resolve(() => lock.close()),
    );
  });
}

const busy = (port) =>
  Object.assign(new Error(`port ${port} is already in use. Nothing was started or stopped; free it and run again.`), {
    code: 'PORT_BUSY',
  });

/** A child and a promise for its exit code, attached at spawn so an early exit is never missed. */
export function startProcess(args, env) {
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

export async function stopProcess(proc) {
  if (!proc) return;
  if (proc.running()) {
    proc.child.kill();
    await proc.exited;
  }
  proc.release?.();
}

function serverEnv(port, boss, items) {
  const env = { ...process.env, NODE_ENV: 'development', PORT: String(port), LOG_LEVEL: 'warn' };
  if (boss) env.DEV_FORCE_BOSS = boss;
  else delete env.DEV_FORCE_BOSS;
  if (items) env.DEV_START_ITEMS = items;
  else delete env.DEV_START_ITEMS;
  // No database, cache or login service, whatever this shell has set.
  for (const key of Object.keys(env)) {
    if (/^(DATABASE_URL|UPSTASH_|AUTH0_)/i.test(key)) delete env[key];
  }
  return env;
}

async function waitForHealth(server, signal) {
  const deadline = Date.now() + HEALTH_TIMEOUT_MS;
  while (Date.now() < deadline) {
    if (signal?.aborted) throw new Error('interrupted');
    if (!server.running()) throw new Error('the server exited before it was healthy');
    try {
      const response = await fetch(`${server.baseURL}/api/health`, { signal: AbortSignal.timeout(2000) });
      if (response.ok) return;
    } catch {
      // Not listening yet.
    }
    await sleep(500);
  }
  throw new Error(`no answer from /api/health within ${HEALTH_TIMEOUT_MS / 1000} s`);
}

/**
 * Starts the app on `port` and resolves once /api/health answers. Without `boss`
 * no boss is forced, and without `items` (DEV_START_ITEMS) none are granted, whatever
 * this shell has set. Aborting `signal` during the start stops the server again.
 * Stop it with stopProcess.
 */
export async function startServer({ port, boss, items, signal }) {
  const release = await claim(port);
  if (!release) throw busy(port);
  if (await portInUse(port)) {
    release();
    throw busy(port);
  }
  const server = {
    ...startProcess(['--import', 'tsx', 'server/index.ts'], serverEnv(port, boss, items)),
    port,
    baseURL: `http://127.0.0.1:${port}`,
    release,
  };
  try {
    await waitForHealth(server, signal);
  } catch (error) {
    await stopProcess(server);
    throw error;
  }
  return server;
}

/** The first port from `from` upwards that nothing answers on and no runner has claimed. */
export async function nextFreePort(from) {
  for (let port = from; port < from + 100; port++) {
    if (BLOCKED_PORTS.includes(port) || (await portInUse(port))) continue;
    const release = await claim(port);
    if (!release) continue;
    release();
    return port;
  }
  throw new Error(`no free port from ${from} to ${from + 99}`);
}

/** startServer on the next free port, moving on if another runner takes it first. */
export async function startOnFreePort(from, options) {
  for (;;) {
    const port = await nextFreePort(from);
    try {
      return await startServer({ ...options, port });
    } catch (error) {
      if (error.code !== 'PORT_BUSY') throw error;
      from = port + 1;
    }
  }
}
