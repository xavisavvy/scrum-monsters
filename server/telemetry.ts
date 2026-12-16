/**
 * Public client telemetry routes.
 *
 * POST /api/telemetry/webgl-context-loss is unauthenticated and CSRF-exempt
 * (fire-and-forget pings, `credentials: 'omit'`), so it carries its own
 * limiter, size cap and strict body validation. The `renderer` string is
 * free text and is only ever logged, never used as a metric label.
 *
 * The size cap is enforced by the route's own body parser, which stops
 * reading at MAX_BODY_BYTES whether or not Content-Length is sent (Review
 * WR-04). The app-wide parsers must skip these paths (exceptTelemetry), or
 * they would read and parse up to their own 100 kB default first.
 */
import express from 'express';
import rateLimit from 'express-rate-limit';
import type { ErrorRequestHandler, Express, RequestHandler } from 'express';
import { WebglContextLossReportSchema } from '@shared/telemetry';
import { webglContextLossTotal } from './metrics.js';
import { httpLogger } from './logger.js';

const MAX_BODY_BYTES = 4096;
const WEBGL_CONTEXT_LOSS_PATH = '/api/telemetry/webgl-context-loss';
const TELEMETRY_PATHS = new Set([WEBGL_CONTEXT_LOSS_PATH]);

/**
 * Wraps an app-wide body parser so it leaves the telemetry routes alone;
 * they parse their own bodies with a 4 KB cap.
 */
export function exceptTelemetry(parser: RequestHandler): RequestHandler {
  return (req, res, next) => {
    // Express routing ignores case and a trailing slash, so match the same way;
    // otherwise /API/Telemetry/... would reach the route already parsed.
    const path = req.path.toLowerCase().replace(/\/+$/, '');
    if (TELEMETRY_PATHS.has(path)) {
      next();
      return;
    }
    parser(req, res, next);
  };
}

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

  // Rejects a declared Content-Length over the cap before reading, and stops a
  // chunked body as soon as it passes the cap.
  const bodyParser = express.json({ limit: MAX_BODY_BYTES });
  // Body-parser errors (too large, malformed JSON) end here, with no body
  // content logged, instead of reaching the app's generic error handler.
  const bodyErrors: ErrorRequestHandler = (err, _req, res, _next) => {
    const status = (err as { status?: number }).status === 413 ? 413 : 400;
    res.status(status).end();
  };

  const handler: RequestHandler = (req, res) => {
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
  };

  app.post(WEBGL_CONTEXT_LOSS_PATH, limiter, bodyParser, handler, bodyErrors);
}
