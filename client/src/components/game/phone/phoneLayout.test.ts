import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { usePhoneLayout } from './phoneLayout';

let mockIsMobile = true;
vi.mock('@/hooks/use-is-mobile', () => ({ useIsMobile: () => mockIsMobile }));

const KEY = 'scrum-monsters-phone-preview';
const layout = () => renderHook(() => usePhoneLayout()).result.current;

describe('usePhoneLayout', () => {
  beforeEach(() => {
    localStorage.clear();
    mockIsMobile = true;
  });
  afterEach(() => vi.unstubAllEnvs());

  it('is off on a phone without the preview key', () => {
    expect(layout()).toBe(false);
  });

  it('is on on a phone with the preview key', () => {
    localStorage.setItem(KEY, '1');
    expect(layout()).toBe(true);
  });

  it('is off on desktop with the preview key', () => {
    mockIsMobile = false;
    localStorage.setItem(KEY, '1');
    expect(layout()).toBe(false);
  });

  it('is off outside a dev build, whatever the storage says', () => {
    vi.stubEnv('DEV', false);
    localStorage.setItem(KEY, '1');
    expect(layout()).toBe(false);
  });
});

describe('phone.css', () => {
  const css = readFileSync(resolve(__dirname, '../../../styles/phone.css'), 'utf-8').replace(
    /\/\*[\s\S]*?\*\//g,
    '',
  );

  it('has no selector without a class, apart from :root', () => {
    const selectors = [...css.matchAll(/([^{}]+)\{/g)].flatMap((m) =>
      m[1].split(',').map((s) => s.trim()),
    );
    expect(selectors.length).toBeGreaterThan(5);
    expect(selectors.filter((s) => s !== ':root' && !s.startsWith('.'))).toEqual([]);
  });

  it('reads the device insets only in the four variables', () => {
    const uses = css.split('\n').filter((line) => line.includes('env(safe-area-inset'));
    expect(uses.map((line) => line.trim().split(':')[0])).toEqual([
      '--safe-top',
      '--safe-bottom',
      '--safe-left',
      '--safe-right',
    ]);
  });

  it('is imported after the other style sheets', () => {
    const app = readFileSync(resolve(__dirname, '../../../App.tsx'), 'utf-8');
    const imports = [...app.matchAll(/^import '@\/styles\/(\w+)\.css';/gm)].map((m) => m[1]);
    expect(imports.at(-1)).toBe('phone');
  });
});
