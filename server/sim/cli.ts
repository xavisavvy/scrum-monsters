/**
 * `npm run sim` entrypoint (BAL-02, D-20). Dev tool only: nothing in the server imports it.
 *
 * Flags: --quick (3 seeds), --seeds N (default 30), --baseline (inert effects),
 *        --out <path> (also write markdown), --json <path> (write MatrixResult),
 *        --strict (exit 1 if any cell is off target; needs 30 seeds, else exit 2).
 */
import { writeFileSync } from 'node:fs';

interface CliArgs {
  seeds: number;
  baseline: boolean;
  out?: string;
  json?: string;
  strict: boolean;
}

function parseArgs(argv: string[]): CliArgs {
  const args: CliArgs = { seeds: 30, baseline: false, strict: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--quick') args.seeds = 3;
    else if (a === '--seeds') {
      const n = Number(argv[++i]);
      if (!Number.isInteger(n) || n < 1) throw new Error('--seeds needs a positive integer');
      args.seeds = n;
    } else if (a === '--baseline') args.baseline = true;
    else if (a === '--out') args.out = argv[++i];
    else if (a === '--json') args.json = argv[++i];
    else if (a === '--strict') args.strict = true;
    else throw new Error(`unknown argument: ${a}`);
  }
  return args;
}

async function main(): Promise<number> {
  const args = parseArgs(process.argv.slice(2));
  // Set before the simulator (and the logger it pulls in) loads.
  process.env.LOG_LEVEL ??= 'silent';
  const { runMatrix, formatReport, PIN_SEEDS } = await import('./report');
  if (args.strict && args.seeds !== PIN_SEEDS) {
    process.stderr.write(
      `sim: --strict needs ${PIN_SEEDS} seeds (the pinned medians only hold there), got ${args.seeds}\n`,
    );
    return 2;
  }

  const started = Date.now();
  const result = runMatrix({ seedsPerCell: args.seeds, effects: args.baseline ? 'inert' : 'live' });
  const markdown = formatReport(result);
  process.stdout.write(markdown + '\n');
  if (args.out) writeFileSync(args.out, markdown + '\n');
  if (args.json) writeFileSync(args.json, JSON.stringify(result, null, 2) + '\n');

  const onTarget = result.cells.filter((c) => c.onTarget).length;
  process.stderr.write(
    `sim: ${result.cells.length} cells x ${args.seeds} seeds in ${((Date.now() - started) / 1000).toFixed(1)}s, ${onTarget} on target\n`,
  );
  return args.strict && onTarget < result.cells.length ? 1 : 0;
}

main().then(
  (code) => process.exit(code),
  (err) => {
    process.stderr.write(`sim failed: ${err instanceof Error ? err.stack : String(err)}\n`);
    process.exit(2);
  },
);
