/**
 * UAT bug #2: BattleScreen and PlayerController both handled Tab on window.
 * On a real key press React flushes the first listener's state update before
 * the next listener runs; PlayerController re-registered its listener
 * mid-dispatch and its Tab handler was skipped, so "Hit Tab for controls"
 * never worked in a team battle. Tab now has one owner: PlayerController's
 * controls modal. This guard fails if another client file starts handling it.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

// Read from disk, not through import.meta.glob('?raw'): an import marks each
// file as loaded with no code, which the coverage report counts as 0/0 lines
// (100%) and so drops every untested file from the totals.
const clientSrc = join(__dirname, '..', '..');

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sourceFiles(path);
    return /\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name) ? [path] : [];
  });
}

const sources = sourceFiles(clientSrc);

describe('Tab key ownership', () => {
  it('reads the client sources', () => {
    expect(sources.length).toBeGreaterThan(50);
  });

  it('is handled only by PlayerController', () => {
    const handlers = sources
      .filter((path) => /(?:\.key|\.code)\s*===\s*['"]Tab['"]/.test(readFileSync(path, 'utf8')))
      .map((path) => path.split(/[\\/]/).pop());

    expect(handlers).toEqual(['PlayerController.tsx']);
  });
});
