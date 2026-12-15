import { describe, it, expect } from 'vitest';
import { WebglContextLossReportSchema as S } from './telemetry';

describe('WebglContextLossReportSchema', () => {
  it('accepts the legacy {recovered} body', () => {
    expect(S.safeParse({ recovered: true }).success).toBe(true);
  });
  it('accepts a full body', () => {
    expect(S.safeParse({
      recovered: false, lossCount: 2, renderer: 'ANGLE (Intel, Intel(R) UHD Graphics 620 ...)',
      gpuClass: 'integrated', phase: 'battle', players: 12, deviceMemory: 8,
      hardwareConcurrency: 4, quality: 'low',
    }).success).toBe(true);
  });
  it('rejects unknown keys', () => {
    expect(S.safeParse({ recovered: true, userAgent: 'x' }).success).toBe(false);
  });
  it('rejects out-of-range or malformed fields', () => {
    expect(S.safeParse({ recovered: true, renderer: 'a'.repeat(201) }).success).toBe(false);
    expect(S.safeParse({ recovered: true, phase: 'Battle; DROP' }).success).toBe(false);
    expect(S.safeParse({ recovered: true, players: -1 }).success).toBe(false);
    expect(S.safeParse({ recovered: true, players: 1.5 }).success).toBe(false);
    expect(S.safeParse({ recovered: true, gpuClass: 'gtx' }).success).toBe(false);
    expect(S.safeParse({ players: 3 }).success).toBe(false);
  });
});
