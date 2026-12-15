import { describe, it, expect } from 'vitest';
import { classifyRenderer, guessAutoLevel, readRendererFromContext } from './gpuProbe';

describe('classifyRenderer', () => {
  const cases: Array<[string | null, string]> = [
    ['ANGLE (Intel, Intel(R) UHD Graphics 620 Direct3D11 vs_5_0 ps_5_0, D3D11)', 'integrated'],
    ['ANGLE (Intel, Intel(R) Iris(R) Xe Graphics Direct3D11 vs_5_0 ps_5_0, D3D11)', 'integrated'],
    ['Intel(R) HD Graphics 4000', 'integrated'],
    ['ANGLE (AMD, AMD Radeon(TM) Graphics Direct3D11 vs_5_0 ps_5_0, D3D11)', 'integrated'],
    ['AMD Radeon Vega 8 Graphics', 'integrated'],
    ['ANGLE (AMD, AMD Radeon RX 6700 XT Direct3D11 vs_5_0 ps_5_0, D3D11)', 'discrete'],
    ['ANGLE (NVIDIA, NVIDIA GeForce RTX 3060 Direct3D11 vs_5_0 ps_5_0, D3D11)', 'discrete'],
    ['Apple M1', 'apple'],
    ['Apple GPU', 'apple'],
    ['ANGLE (Apple, ANGLE Metal Renderer: Apple M2, Unspecified Version)', 'apple'],
    ['Mali-G78', 'integrated'],
    ['Adreno (TM) 650', 'integrated'],
    [null, 'unknown'],
    ['', 'unknown'],
    ['WebKit WebGL', 'unknown'],
  ];
  it.each(cases)('%s -> %s', (input, expected) => {
    expect(classifyRenderer(input)).toBe(expected);
  });
});

describe('guessAutoLevel', () => {
  it('maps classes and falls back to hardware hints', () => {
    expect(guessAutoLevel({ gpuClass: 'integrated' })).toBe('low');
    expect(guessAutoLevel({ gpuClass: 'apple' })).toBe('high');
    expect(guessAutoLevel({ gpuClass: 'discrete' })).toBe('high');
    expect(guessAutoLevel({ gpuClass: 'unknown', hardwareConcurrency: 4 })).toBe('low');
    expect(guessAutoLevel({ gpuClass: 'unknown', deviceMemory: 4 })).toBe('low');
    expect(guessAutoLevel({ gpuClass: 'unknown', hardwareConcurrency: 8, deviceMemory: 8 })).toBe('medium');
    expect(guessAutoLevel({ gpuClass: 'unknown' })).toBe('medium');
  });
});

describe('readRendererFromContext', () => {
  it('handles null, a working context and a throwing one', () => {
    expect(readRendererFromContext(null)).toBeNull();
    const gl = {
      RENDERER: 0x1f01,
      getExtension: () => ({ UNMASKED_RENDERER_WEBGL: 0x9246 }),
      getParameter: () => 'X',
    } as unknown as WebGLRenderingContext;
    expect(readRendererFromContext(gl)).toBe('X');
    const bad = {
      getExtension: () => {
        throw new Error('no');
      },
    } as unknown as WebGLRenderingContext;
    expect(readRendererFromContext(bad)).toBeNull();
  });

  it('truncates long strings to 200 chars', () => {
    const gl = {
      RENDERER: 1,
      getExtension: () => null,
      getParameter: () => 'a'.repeat(500),
    } as unknown as WebGLRenderingContext;
    expect(readRendererFromContext(gl)?.length).toBe(200);
  });
});
