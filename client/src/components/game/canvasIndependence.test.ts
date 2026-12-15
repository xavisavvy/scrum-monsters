/**
 * D-07: the boss HP bar, vote cards and battle screen are plain DOM. They must
 * never import the WebGL canvas, so a lost context cannot take them down.
 */
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const componentsDir = path.resolve(__dirname, '..');

function walk(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const full = path.join(dir, e.name);
    return e.isDirectory() ? walk(full) : [full];
  });
}

const all = walk(componentsDir).filter((f) => /\.tsx?$/.test(f) && !/\.test\./.test(f));
const named = ['BossDisplay.tsx', 'BattleScreen.tsx', 'ScoreSubmission.tsx', 'Discussion.tsx'];
const guarded = all.filter((f) => {
  const base = path.basename(f);
  return named.includes(base) || base.includes('HealthBar') || base.includes('Vote');
});

describe('canvas independence', () => {
  it('guards BossDisplay.tsx and BattleScreen.tsx', () => {
    const bases = guarded.map((f) => path.basename(f));
    expect(bases).toContain('BossDisplay.tsx');
    expect(bases).toContain('BattleScreen.tsx');
  });

  it.each(guarded.map((f) => [path.basename(f), f]))('%s does not touch WebGL', (_n, file) => {
    const src = fs.readFileSync(file, 'utf8');
    expect(src).not.toContain('TavernScene');
    expect(src).not.toContain('@react-three/fiber');
    expect(src).not.toContain('@react-three/drei');
  });

  it('only Lobby.tsx imports TavernScene', () => {
    const importers = all
      .filter((f) => path.basename(f) !== 'TavernScene.tsx')
      .filter((f) => /from\s+['"][^'"]*TavernScene['"]/.test(fs.readFileSync(f, 'utf8')))
      .map((f) => path.basename(f));
    expect(importers).toEqual(['Lobby.tsx']);
  });
});
