import { describe, it, expect, vi, beforeEach } from 'vitest';
import express from 'express';
import request from 'supertest';
import http from 'http';
import type { AddressInfo } from 'net';
import { registerTelemetryRoutes, createTelemetryLimiter, exceptTelemetry } from './telemetry';
import { webglContextLossTotal } from './metrics';
import { httpLogger } from './logger';

const URL = '/api/telemetry/webgl-context-loss';

// Mirrors server/index.ts: the app-wide parsers skip the telemetry routes.
function makeApp(limiter = createTelemetryLimiter()) {
  const app = express();
  app.use(exceptTelemetry(express.json()));
  app.use(exceptTelemetry(express.urlencoded({ extended: false })));
  registerTelemetryRoutes(app, { limiter });
  return app;
}

/** POST a body in chunks with no Content-Length header; resolves the status code. */
function postChunked(app: express.Express, chunks: string[]): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = app.listen(0, '127.0.0.1', () => {
      const { port } = server.address() as AddressInfo;
      const req = http.request(
        {
          host: '127.0.0.1', port, path: URL, method: 'POST',
          headers: { 'Content-Type': 'application/json', 'Transfer-Encoding': 'chunked' },
        },
        (res) => {
          res.resume();
          res.on('end', () => server.close(() => resolve(res.statusCode ?? 0)));
        },
      );
      req.on('error', (err) => {
        // The server may close the socket after rejecting mid-upload.
        server.close(() => reject(err));
      });
      for (const c of chunks) req.write(c);
      req.end();
    });
  });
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

  // Review WR-04: the cap must hold without a Content-Length header.
  it('rejects an oversized chunked body (no Content-Length) with 413', async () => {
    const before = await count('true', 'unknown');
    const body = JSON.stringify({ recovered: true, renderer: 'x'.repeat(5000) });
    const status = await postChunked(makeApp(), [body.slice(0, 1000), body.slice(1000)]);
    expect(status).toBe(413);
    expect(await count('true', 'unknown')).toBe(before);
  });

  it('applies the cap to case and trailing-slash variants of the path', async () => {
    const big = { recovered: true, renderer: 'x'.repeat(5000) };
    await request(makeApp()).post(URL.toUpperCase()).send(big).expect(413);
    await request(makeApp()).post(`${URL}/`).send(big).expect(413);
  });

  it('accepts a small chunked body', async () => {
    const status = await postChunked(makeApp(), ['{"recovered":', 'false}']);
    expect(status).toBe(204);
  });

  it('rejects malformed JSON with 400', async () => {
    await request(makeApp()).post(URL).set('Content-Type', 'application/json').send('{"recovered":').expect(400);
  });

  it('exceptTelemetry still parses bodies on other routes', async () => {
    const app = makeApp();
    app.post('/api/other', (req, res) => { res.json(req.body); });
    await request(app).post('/api/other').send({ a: 1 }).expect(200, { a: 1 });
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
