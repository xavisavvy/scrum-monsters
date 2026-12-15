/**
 * Public client telemetry routes.
 *
 * POST /api/telemetry/webgl-context-loss is unauthenticated and CSRF-exempt
 * (fire-and-forget pings, `credentials: 'omit'`), so it carries its own
 * limiter, size cap and strict body validation. The `renderer` string is
 * free text and is only ever logged, never used as a metric label.
 */
import rateLimit from 'express-rate-limit';
import type { Express, RequestHandler } from 'express';
import { WebglContextLossReportSchema } from '@shared/telemetry';
import { webglContextLossTotal } from './metrics.js';
import { httpLogger } from './logger.js';

const MAX_BODY_BYTES = 4096;

export function createTelemetryLimiter(
  opts: { limit?: number; windowMs?: number; skipInTest?: boolean } = {},
): RequestHandler {
  return rateLimit({
    windowMs: opts.windowMs ?? 60_000,
    limit: opts.limit ?? 30,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    skip: () => (opts.skipInTest ?? true) && process.env.NODE_ENV === 'test',
  });
}

export function registerTelemetryRoutes(
  app: Express,
  opts: { limiter?: RequestHandler } = {},
): void {
  const limiter = opts.limiter ?? createTelemetryLimiter();

  const sizeGuard: RequestHandler = (req, res, next) => {
    if (Number(req.headers['content-length']) > MAX_BODY_BYTES) {
      res.status(413).end();
      return;
    }
    next();
  };

  app.post('/api/telemetry/webgl-context-loss', limiter, sizeGuard, (req, res) => {
    const parsed = WebglContextLossReportSchema.safeParse(req.body);
    if (!parsed.success) {
      // No body content logged: invalid input must not be able to flood logs.
      httpLogger.debug('webgl context loss report rejected');
      res.status(400).end();
      return;
    }
    const data = parsed.data;
    webglContextLossTotal.inc({
      recovered: String(data.recovered),
      gpu_class: data.gpuClass ?? 'unknown',
    });
    httpLogger.info(
      {
        recovered: data.recovered,
        lossCount: data.lossCount,
        renderer: data.renderer,
        gpuClass: data.gpuClass,
        phase: data.phase,
        players: data.players,
        deviceMemory: data.deviceMemory,
        hardwareConcurrency: data.hardwareConcurrency,
        quality: data.quality,
      },
      'webgl context loss report',
    );
    res.status(204).end();
  });
}
