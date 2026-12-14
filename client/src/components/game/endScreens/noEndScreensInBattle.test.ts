import { describe, it, expect } from 'vitest';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

function stripComments(src: string): string {
  return src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');
}

describe('end screens stay out of BattleScreen (and vice versa)', () => {
  const battleSrc = readFileSync(join(__dirname, '..', 'BattleScreen.tsx'), 'utf8');
  const battle = stripComments(battleSrc);

  it.each(["case 'victory'", "case 'next_level'", "case 'game_over'", 'GameOverPhase', 'copyFeedback', 'playSuccess'])(
    'BattleScreen has no %s',
    needle => {
      expect(battle).not.toContain(needle);
    }
  );

  it('BattleScreen keeps the ability bar, ability sync and body class', () => {
    expect(battle).toMatch(/<AbilityBar\s*\/>/);
    expect(battle).toMatch(/useAbilitySync\(\);/);
    expect(battle).toContain('battle-mode-no-scroll');
  });

  it('the legacy phases folder is gone', () => {
    expect(existsSync(join(__dirname, '..', 'phases'))).toBe(false);
  });

  const files = readdirSync(__dirname).filter(f => /\.tsx?$/.test(f) && !f.includes('.test.'));
  it.each(files)('%s has no battle-only widgets or raw HTML', file => {
    const src = stripComments(readFileSync(join(__dirname, file), 'utf8'));
    for (const banned of [
      'PlayerHUD',
      'EmoteModal',
      'ComboNotification',
      'CountdownOverlay',
      'battle-screen',
      'battle-mode-no-scroll',
      'ScoreSubmission',
      'dangerouslySetInnerHTML',
    ]) {
      expect(src, `${file} contains ${banned}`).not.toContain(banned);
    }
  });
});
