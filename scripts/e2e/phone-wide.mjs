#!/usr/bin/env node
/**
 * Runs the wide phone specs, e2e/phone-wide/*.spec.ts, locally and in parts.
 *
 *   node scripts/e2e/phone-wide.mjs
 *   node scripts/e2e/phone-wide.mjs battle lobby --jobs 2
 *   node scripts/e2e/phone-wide.mjs battle -- --grep "voting"
 *
 * Every wide spec must skip itself without E2E_PHONE_WIDE, because CI runs all
 * specs. Put this line at the top of each file:
 *
 *   test.skip(!process.env.E2E_PHONE_WIDE);
 *
 * A file may start with a line such as `// bosses: heisenbug, meeting-lich`.
 * A second line such as `// items: bomb:2,cleanse:1` starts its servers with
 * DEV_START_ITEMS: every player is topped up to those counts when a battle starts.
 * Without one no items are granted. Without a bosses line the boss is bug-hydra. Each file and boss pair is one part with a
 * server and a Playwright output folder of its own (chromium, one worker). Up to
 * 4 parts run at once (--jobs N). Keep a part around a minute; one over 90 s is
 * marked `long`. Names pick parts by file name; arguments after `--` go to
 * Playwright.
 *
 * Keep the browsers of all parts together (--jobs times workers) at 3 or 4. With
 * 8, lobbies take longer than the helpers wait and specs fail on old code too.
 *
 * Ports start at E2E_PORT or 5020 and skip busy ones. Specs get BASE_URL,
 * E2E_FORCED_BOSS and, if you set it, E2E_SHOT_DIR (keep it outside the repo).
 * Snapshots are never written.
 */

/* global AbortController, Buffer */
import { spawn } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';

import { playwrightCli, portInUse, ROOT, startOnFreePort, stopProcess } from './server.mjs';

const DIR = 'e2e/phone-wide';
const FIRST_PORT = Number(process.env.E2E_PORT) || 5020;
/** Parts run one worker each, so this is also the number of browsers. See the header. */
const DEFAULT_JOBS = 4;
const LONG_SECONDS = 90;
const BOSSES = [
  'bug-hydra', 'sprint-demon', 'deadline-dragon', 'tech-debt-golem', 'scope-creep-beast', 'heisenbug', 'meeting-lich',
];

function refuse(message) {
  console.error(`phone-wide: ${message}`);
  process.exit(1);
}

const argv = process.argv.slice(2);
const split = argv.indexOf('--');
const own = split === -1 ? [...argv] : argv.slice(0, split);
const extraArgs = split === -1 ? [] : argv.slice(split + 1);

if (argv.some((arg) => /^(-u|--update-snapshots)/.test(arg))) refuse('snapshots are not updated here.');

let jobs = DEFAULT_JOBS;
const flag = own.findIndex((arg) => arg === '--jobs' || arg.startsWith('--jobs='));
if (flag !== -1) {
  const inline = own[flag].split('=')[1];
  jobs = Number(inline ?? own[flag + 1]);
  own.splice(flag, inline === undefined ? 2 : 1);
  if (!Number.isInteger(jobs) || jobs < 1) refuse('--jobs takes a whole number, 1 or more.');
}

const stem = (file) => path.basename(file).replace(/\.spec\.ts$/, '');
const folder = path.join(ROOT, DIR);
const files = existsSync(folder) ? readdirSync(folder).filter((file) => file.endsWith('.spec.ts')).sort() : [];
if (!files.length) refuse(`no spec found in ${DIR}. Nothing was run.`);

const wanted = own.map(stem);
const unknown = wanted.filter((name) => !files.some((file) => stem(file) === name));
if (unknown.length) refuse(`no spec named ${unknown.join(', ')} in ${DIR} (there are ${files.map(stem).join(', ')}).`);

function bossesOf(file) {
  const line = /^\uFEFF?\/\/ *bosses:(.*)/.exec(readFileSync(path.join(folder, file), 'utf8'));
  if (!line) return ['bug-hydra'];
  const bosses = line[1].split(',').map((boss) => boss.trim()).filter(Boolean);
  const bad = bosses.filter((boss) => !BOSSES.includes(boss));
  if (bad.length || !bosses.length) refuse(`${file}: unknown boss ${bad.join(', ')} (one of ${BOSSES.join(', ')}).`);
  return bosses;
}

/** The value of the `// items:` line among the leading comment lines, or undefined. */
function itemsOf(file) {
  const header = /^\uFEFF?(?:\/\/[^\n]*\n)*/.exec(readFileSync(path.join(folder, file), 'utf8'))[0];
  return /^\uFEFF?\/\/ *items:(.*)$/m.exec(header)?.[1].replace(/\s/g, '') || undefined;
}

const parts = files
  .filter((file) => !wanted.length || wanted.includes(stem(file)))
  .flatMap((file) =>
    bossesOf(file).map((boss) => ({ file, boss, items: itemsOf(file), name: `${stem(file)} ${boss}` })),
  );

const run = `test-results/phone-wide-${Date.now()}-${process.pid}`;
const interrupted = new AbortController();
const live = new Set();

async function interrupt() {
  interrupted.abort();
  await Promise.all([...live].map(stopProcess));
}
for (const signal of ['SIGINT', 'SIGTERM', 'SIGBREAK']) process.on(signal, interrupt);

/** Playwright with its output held back, so parts that run together stay readable. */
function startTests(args, env) {
  const child = spawn(process.execPath, args, { cwd: ROOT, env, stdio: ['ignore', 'pipe', 'pipe'] });
  const chunks = [];
  child.stdout.on('data', (chunk) => chunks.push(chunk));
  child.stderr.on('data', (chunk) => chunks.push(chunk));
  const exited = new Promise((resolve) => {
    child.once('close', (code) => resolve(code ?? 1));
    child.once('error', (error) => {
      chunks.push(Buffer.from(error.message));
      resolve(1);
    });
  });
  const running = () => child.exitCode === null && child.signalCode === null;
  return { child, exited, running, output: () => Buffer.concat(chunks).toString() };
}

async function runPart(part) {
  const started = Date.now();
  let server;
  let tests;
  let ok = false;
  try {
    server = await startOnFreePort(FIRST_PORT, { boss: part.boss, items: part.items, signal: interrupted.signal });
    live.add(server);
    part.port = server.port;
    if (!interrupted.signal.aborted) {
      console.log(`phone-wide: ${part.name} on port ${server.port}`);
      const args = [
        playwrightCli(), 'test', `${DIR}/${part.file}`, '--project=chromium', '--workers=1', '--reporter=list',
        '--update-snapshots=none', `--output=${run}/${stem(part.file)}-${part.boss}`,
      ];
      tests = startTests([...args, ...extraArgs], {
        ...process.env,
        BASE_URL: server.baseURL,
        E2E_PHONE_WIDE: '1',
        E2E_FORCED_BOSS: part.boss,
      });
      live.add(tests);
      ok = (await tests.exited) === 0;
      console.log(`\n=== ${part.name} ===\n${tests.output()}`);
    }
  } catch (error) {
    if (!interrupted.signal.aborted) console.error(`phone-wide: ${part.name}: ${error.message}`);
  } finally {
    await stopProcess(tests);
    await stopProcess(server);
    live.delete(tests);
    live.delete(server);
    if (server && (await portInUse(server.port))) {
      console.error(`phone-wide: port ${server.port} still answers after the server was stopped`);
      ok = false;
    }
  }
  part.seconds = Math.round((Date.now() - started) / 1000);
  part.result = ok ? 'passed' : 'FAILED';
}

const queue = [...parts];
await Promise.all(
  Array.from({ length: Math.min(jobs, queue.length) }, async () => {
    while (queue.length && !interrupted.signal.aborted) await runPart(queue.shift());
  }),
);

const width = Math.max(...parts.map((part) => part.name.length), 4);
console.log(`\n${'part'.padEnd(width)}  result   seconds`);
for (const { name, result = 'not run', seconds } of parts) {
  const long = seconds > LONG_SECONDS ? '  long' : '';
  console.log(`${name.padEnd(width)}  ${result.padEnd(7)}  ${String(seconds ?? '-').padStart(7)}${long}`);
}

if (interrupted.signal.aborted) process.exitCode = 130;
else if (parts.some((part) => part.result !== 'passed')) process.exitCode = 1;
