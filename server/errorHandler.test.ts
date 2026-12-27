// @vitest-environment node
import http from 'http';
import type { AddressInfo } from 'net';
import { inspect } from 'util';
import express, { type Express } from 'express';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { errorHandler } from './errorHandler';
import { httpLogger } from './logger.js';

function serve(app: Express): Promise<http.Server> {
  return new Promise((resolve) => {
    const server = app.listen(0, '127.0.0.1', () => resolve(server));
  });
}

function get(server: http.Server, path: string, agent: http.Agent): Promise<{ status?: number; body: string }> {
  return new Promise((resolve, reject) => {
    const { port } = server.address() as AddressInfo;
    http
      .get({ host: '127.0.0.1', port, path, agent }, (res) => {
        let body = '';
        res.on('data', (chunk) => (body += chunk));
        res.on('end', () => resolve({ status: res.statusCode, body }));
        res.on('error', reject);
      })
      .on('error', reject);
  });
}

describe('errorHandler', () => {
  let server: http.Server;
  let agent: http.Agent;
  let connections = 0;

  beforeEach(async () => {
    vi.spyOn(httpLogger, 'error').mockImplementation(() => undefined);
    vi.spyOn(httpLogger, 'warn').mockImplementation(() => undefined);
    const app = express();
    app.get('/refused', () => {
      throw Object.assign(new Error('invalid csrf token'), { status: 403 });
    });
    app.get('/broken', () => {
      throw new Error('boom');
    });
    app.post('/json', express.json(), (_req, res) => void res.end());
    app.get('/half-sent', (_req, res) => {
      res.write('partial');
      throw new Error('too late');
    });
    app.use(errorHandler);
    connections = 0;
    server = await serve(app);
    server.on('connection', () => connections++);
    agent = new http.Agent({ keepAlive: true, maxSockets: 1 });
  });

  afterEach(async () => {
    agent.destroy();
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
    vi.restoreAllMocks();
  });

  it('keeps the connection open after a refused request, so the reply always arrives', async () => {
    for (let i = 0; i < 5; i++) {
      expect(await get(server, '/refused', agent)).toEqual({
        status: 403,
        body: JSON.stringify({ message: 'invalid csrf token' }),
      });
    }

    expect(connections).toBe(1);
    expect(httpLogger.warn).toHaveBeenCalledTimes(5);
    expect(httpLogger.error).not.toHaveBeenCalled();
  });

  it('answers 500 without the details, and logs them, when no status is given', async () => {
    const reply = await get(server, '/broken', agent);

    expect(reply).toEqual({ status: 500, body: JSON.stringify({ message: 'Internal Server Error' }) });
    expect(httpLogger.error).toHaveBeenCalledWith(
      { status: 500, stack: expect.stringContaining('boom') },
      expect.any(String),
    );
  });

  it.each(['{"password":"hunter2",', '{"password":hunter2}'])('keeps the request body %s out of the log', async (body) => {
    const { port } = server.address() as AddressInfo;
    const reply = await fetch(`http://127.0.0.1:${port}/json`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body,
    });

    expect(reply.status).toBe(400);
    const [fields] = vi.mocked(httpLogger.warn).mock.calls[0] as unknown as [Record<string, unknown>];
    expect(fields).toEqual({ status: 400, name: 'SyntaxError' });
    expect(inspect(fields, { depth: null })).not.toContain('hunter');
  });

  it('cuts the connection when part of the reply was already sent', async () => {
    await expect(get(server, '/half-sent', agent)).rejects.toThrow();
  });
});
