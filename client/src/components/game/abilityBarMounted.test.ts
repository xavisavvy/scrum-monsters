/**
 * Phase 52 gap (UAT Tests 7 and 8): the class ability bar was only mounted by
 * phases/BattlePhase, which the live app never renders (BattleScreen draws the
 * battle), so no player could use a class ability. This guard keeps the bar
 * and its socket wiring on the live battle screen.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

// Read from disk, not through an import: see tabKeyOwnership.test.ts.
const battleScreen = readFileSync(join(__dirname, 'BattleScreen.tsx'), 'utf8');

describe('ability bar on the live battle screen', () => {
  it('renders AbilityBar', () => {
    expect(battleScreen).toMatch(/<AbilityBar\s*\/>/);
  });

  it('wires the ability socket events', () => {
    expect(battleScreen).toMatch(/useAbilitySync\(\);/);
  });
});
