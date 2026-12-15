import { describe, it, expect, vi, beforeEach } from 'vitest';
import express from 'express';
import request from 'supertest';
import { registerTelemetryRoutes, createTelemetryLimiter } from './telemetry';
import { webglContextLossTotal } from './metrics';
import { httpLogger } from './logger';

const URL = '/api/telemetry/webgl-context-loss';

function makeApp(limiter = createTelemetryLimiter()) {
  const app = express();
  app.use(express.json());
  registerTelemetryRoutes(app, { limiter });
  return app;
}

async function count(recovered: string, gpu_class: string): Promise<number> {
  const { values } = await webglContextLossTotal.get();
  return values.find(v => v.labels.recovered === recovered && v.labels.gpu_class === gpu_class)?.value ?? 0;
}

describe('telemetry route', () => {
  beforeEach(() => { vi.restoreAllMocks(); });

  it('counts a legacy body with gpu_class unknown', async () => {
    const before = await count('false', 'unknown');
    await request(makeApp()).post(URL).send({ recovered: false }).expect(204);
    expect(await count('false', 'unknown')).toBe(before + 1);
  });

  it('counts a full body and logs one structured info line', async () => {
    const info = vi.spyOn(httpLogger, 'info').mockImplementation((() => undefined) as never);
    const before = await count('false', 'integrated');
    const body = {
      recovered: false, lossCount: 2, renderer: 'ANGLE Intel', gpuClass: 'integrated',
      phase: 'battle', players: 12, deviceMemory: 8, hardwareConcurrency: 4, quality: 'low',
    };
    await request(makeApp()).post(URL).send(body).expect(204);
    expect(await count('false', 'integrated')).toBe(before + 1);
    expect(info).toHaveBeenCalledTimes(1);
    expect(info.mock.calls[0][0]).toMatchObject({
      renderer: 'ANGLE Intel', phase: 'battle', players: 12, deviceMemory: 8,
      hardwareConcurrency: 4, quality: 'low', lossCount: 2,
    });
  });

  it('rejects unknown keys with 400 and no count or log', async () => {
    const info = vi.spyOn(httpLogger, 'info').mockImplementation((() => undefined) as never);
    const before = await count('true', 'unknown');
    await request(makeApp()).post(URL).send({ recovered: true, userAgent: 'x' }).expect(400);
    expect(await count('true', 'unknown')).toBe(before);
    expect(info).not.toHaveBeenCalled();
  });

  it('rejects oversized bodies with 413', async () => {
    const before = await count('true', 'unknown');
    await request(makeApp()).post(URL)
      .send({ recovered: true, renderer: 'x'.repeat(5000) })
      .expect(413);
    expect(await count('true', 'unknown')).toBe(before);
  });

  it('rate limits per IP', async () => {
    const app = makeApp(createTelemetryLimiter({ limit: 3, skipInTest: false }));
    for (let i = 0; i < 3; i++) await request(app).post(URL).send({ recovered: true }).expect(204);
    await request(app).post(URL).send({ recovered: true }).expect(429);
  });

  it('uses exactly the bounded label names', () => {
    expect((webglContextLossTotal as unknown as { labelNames: string[] }).labelNames).toEqual(['recovered', 'gpu_class']);
  });
});
