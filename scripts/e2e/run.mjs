#!/usr/bin/env node
/**
 * Runs browser specs against a local server of its own.
 *
 *   node scripts/e2e/run.mjs e2e/battle.spec.ts
 *   node scripts/e2e/run.mjs e2e/battle.spec.ts -- --grep "boss health"
 *   node scripts/e2e/run.mjs                      every spec except e2e/visual
 *
 * Arguments after `--` go to Playwright (chromium unless a --project is given).
 * Three tests run at a time unless --workers is given.
 * The server takes the first free port from 5030, so BASE_URL is set, Playwright
 * starts no server of its own and no .env file is read.
 *
 * Visual snapshots are never written: the baselines are made in the Linux
 * container only.
 */
/* global AbortController */
import { existsSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';

import { playwrightCli, ROOT, startOnFreePort, startProcess, stopProcess } from './server.mjs';

const FIRST_PORT = 5030;

const argv = process.argv.slice(2);
const split = argv.indexOf('--');
const named = split === -1 ? argv : argv.slice(0, split);
const extraArgs = split === -1 ? [] : argv.slice(split + 1);

function refuse(message) {
  console.error(`run: ${message}`);
  process.exit(1);
}

const slashed = (file) => file.split(path.sep).join('/');
const isVisual = (file) => /(^|\/)e2e\/visual(\/|$)/i.test(file.replace(/\\/g, '/'));

if (argv.some((arg) => /^(-u|--update-snapshots)/.test(arg))) {
  refuse('snapshots are not updated here; the baselines are made in the Linux container only.');
}
if ([...named, ...extraArgs].some(isVisual)) {
  refuse('e2e/visual only runs in the Linux container.');
}

function allSpecs() {
  return readdirSync(path.join(ROOT, 'e2e'), { recursive: true })
    .map((file) => `e2e/${slashed(file)}`)
    .filter((file) => file.endsWith('.spec.ts') && !isVisual(file))
    .sort();
}

/** Only real files: Playwright reads a folder or a fragment as a filter, which could reach e2e/visual. */
function specPath(name) {
  const full = path.resolve(name);
  if (!existsSync(full) || !statSync(full).isFile()) refuse(`not a spec file: ${name}`);
  const file = slashed(path.relative(ROOT, full));
  if (isVisual(file)) refuse('e2e/visual only runs in the Linux container.');
  return file;
}

const specs = named.length ? named.map(specPath) : allSpecs();
const given = (flag) => extraArgs.some((arg) => arg === flag || arg.startsWith(`${flag}=`));

const args = [playwrightCli(), 'test', ...specs, '--update-snapshots=none'];
if (!given('--project')) args.push('--project=chromium');
// With one browser per two cores (Playwright's default) the software-drawn lobby
// takes longer to load than the 15s the specs allow.
if (!given('--workers')) args.push('--workers=3');
if (!given('--output')) args.push(`--output=test-results/run-${Date.now()}-${process.pid}`);
if (!given('--reporter')) args.push('--reporter=list');

let server;
let tests;
const interrupted = new AbortController();

async function interrupt() {
  interrupted.abort();
  await Promise.all([stopProcess(tests), stopProcess(server)]);
}
for (const signal of ['SIGINT', 'SIGTERM', 'SIGBREAK']) process.on(signal, interrupt);

try {
  server = await startOnFreePort(FIRST_PORT, { signal: interrupted.signal });
  if (!interrupted.signal.aborted) {
    console.log(`run: server on port ${server.port}`);
    tests = startProcess([...args, ...extraArgs], { ...process.env, BASE_URL: server.baseURL });
    process.exitCode = await tests.exited;
  }
} catch (error) {
  if (!interrupted.signal.aborted) {
    console.error(`run: ${error.message}`);
    process.exitCode = 1;
  }
} finally {
  await stopProcess(tests);
  await stopProcess(server);
}

if (interrupted.signal.aborted) process.exitCode = 130;
