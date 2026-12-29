#!/usr/bin/env node
/**
 * Proves the desktop screens have not changed (Phase 66).
 *
 *   node scripts/e2e/desktop-check.mjs --compare
 *   node scripts/e2e/desktop-check.mjs --capture [--force]
 *
 * The reference lives outside the repo, in DESKTOP_REF_DIR or
 * `.scrum-monsters-desktop-ref` in your home folder, so every worktree compares
 * against the same one. A comparison writes only into its own
 * runs/{time}-{process id} folder there, so several can run at once. What fails
 * it is in e2e/desktop-reference.spec.ts; the pixel percentages and *.diff.png
 * pictures are for a person to look at and never decide the result.
 * E2E_PORT sets the first port tried (5016).
 *
 * To rebuild a lost reference, take it from the commit it came from (meta.json
 * in the old reference, or the last commit before client/, server/ or shared/
 * changed in Phase 66):
 *
 *   git worktree add --detach .claude/worktrees/desktop-ref <commit>
 *   cp scripts/e2e/server.mjs scripts/e2e/desktop-check.mjs .claude/worktrees/desktop-ref/scripts/e2e/
 *   cp e2e/desktop-reference.spec.ts .claude/worktrees/desktop-ref/e2e/
 *   cd .claude/worktrees/desktop-ref && node scripts/e2e/desktop-check.mjs --capture
 *   cd - && git worktree remove --force .claude/worktrees/desktop-ref
 *
 * The walk uses e2e/helpers, so copy those too if the old ones no longer fit.
 */
/* global AbortController */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';

import { playwrightCli, ROOT, startOnFreePort, startProcess, stopProcess } from './server.mjs';

const REF_DIR = path.resolve(process.env.DESKTOP_REF_DIR || path.join(homedir(), '.scrum-monsters-desktop-ref'));
const META = path.join(REF_DIR, 'meta.json');
const FIRST_PORT = Number(process.env.E2E_PORT) || 5016;

const argv = process.argv.slice(2);
const capture = argv.includes('--capture');
const force = argv.includes('--force');

function refuse(message) {
  console.error(`desktop-check: ${message}`);
  process.exit(1);
}

const git = (...args) => execFileSync('git', args, { cwd: ROOT, encoding: 'utf8' }).trim();

if (capture === argv.includes('--compare') || argv.some((a) => !['--capture', '--compare', '--force'].includes(a))) {
  refuse('use --compare, or --capture [--force]');
}
if (capture && existsSync(META) && !force) {
  refuse(`a reference already exists in ${REF_DIR}. --force replaces it; only do that on unchanged desktop code.`);
}
if (capture && git('status', '--porcelain', '--', 'client', 'server', 'shared')) {
  refuse('client/, server/ or shared/ has uncommitted changes, so the reference would not match any commit.');
}
if (!capture && !existsSync(META)) {
  refuse(`no reference in ${REF_DIR}. See the header of this script for how to rebuild it.`);
}

// A capture is built beside the reference and swapped in only when every screen was read.
const staging = `${REF_DIR}.capturing-${process.pid}`;
const stamp = new Date().toISOString().replace(/[:.]/g, '-');
const runDir = capture ? `${staging}-output` : path.join(REF_DIR, 'runs', `${stamp}-${process.pid}`);
mkdirSync(runDir, { recursive: true });
if (capture) mkdirSync(staging, { recursive: true });
else console.log(`desktop-check: comparing against ${JSON.parse(readFileSync(META, 'utf8')).commit}, writing ${runDir}`);

let server;
let tests;
const interrupted = new AbortController();

async function interrupt() {
  interrupted.abort();
  await Promise.all([stopProcess(tests), stopProcess(server)]);
}
for (const signal of ['SIGINT', 'SIGTERM', 'SIGBREAK']) process.on(signal, interrupt);

let code = 1;
try {
  server = await startOnFreePort(FIRST_PORT, { boss: 'bug-hydra', signal: interrupted.signal });
  if (!interrupted.signal.aborted) {
    console.log(`desktop-check: server on port ${server.port}`);
    const args = [
      playwrightCli(),
      'test',
      'e2e/desktop-reference.spec.ts',
      '--project=chromium',
      '--workers=1',
      '--reporter=list',
      '--update-snapshots=none',
      `--output=${path.join(runDir, 'playwright')}`,
    ];
    tests = startProcess(args, {
      ...process.env,
      BASE_URL: server.baseURL,
      E2E_DESKTOP_REF: capture ? 'capture' : 'compare',
      DESKTOP_REF_DIR: capture ? staging : REF_DIR,
      E2E_DESKTOP_RUN_DIR: runDir,
    });
    code = await tests.exited;
  }
} catch (error) {
  console.error(`desktop-check: ${error.message}`);
} finally {
  await stopProcess(tests);
  await stopProcess(server);
}

if (interrupted.signal.aborted) code = 130;

if (capture) {
  if (code === 0) {
    const meta = { commit: git('rev-parse', 'HEAD'), capturedAt: new Date().toISOString() };
    writeFileSync(path.join(staging, 'meta.json'), `${JSON.stringify(meta, null, 2)}\n`);
    rmSync(REF_DIR, { recursive: true, force: true });
    renameSync(staging, REF_DIR);
    console.log(`desktop-check: reference written to ${REF_DIR} from ${meta.commit}`);
  } else {
    rmSync(staging, { recursive: true, force: true });
    console.error('desktop-check: capture failed; the reference was left as it was');
  }
  // Playwright's traces of a failed capture stay, to show why.
  if (code === 0) rmSync(runDir, { recursive: true, force: true });
  else console.error(`desktop-check: see ${runDir}`);
} else {
  console.log(`desktop-check: ${code === 0 ? 'desktop is unchanged' : 'desktop check FAILED'} (${runDir})`);
}

process.exitCode = code;
