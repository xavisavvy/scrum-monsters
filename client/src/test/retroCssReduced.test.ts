import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, it, expect } from 'vitest';

const css = readFileSync(resolve(__dirname, '../styles/retro.css'), 'utf-8');

function block(selectorStart: string): string {
  const i = css.indexOf(selectorStart);
  expect(i).toBeGreaterThanOrEqual(0);
  const open = css.indexOf('{', i);
  const close = css.indexOf('}', open);
  return css.slice(open + 1, close);
}

describe('retro.css hue-cycle cost (55.1-27)', () => {
  it('registers --hue with inherits: false', () => {
    expect(block('@property --hue')).toMatch(/inherits:\s*false/);
    expect(css).not.toMatch(/inherits:\s*true/);
  });

  it('does not animate on :root', () => {
    expect(block(':root {')).not.toMatch(/animation\s*:/);
  });

  it('turns the animation off under data-animations="reduced"', () => {
    const i = css.indexOf('html[data-animations="reduced"],');
    expect(i).toBeGreaterThanOrEqual(0);
    expect(block('html[data-animations="reduced"],')).toMatch(/animation:\s*none/);
  });
});
