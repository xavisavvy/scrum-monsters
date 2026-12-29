// @vitest-environment node
import fs from 'fs';
import os from 'os';
import path from 'path';
import { describe, it, expect, vi, beforeAll, afterAll } from 'vitest';
import type { Server } from 'http';
import express, { type Express } from 'express';
import request from 'supertest';

const createServer = vi.fn(async () => ({ middlewares: () => undefined }));
vi.mock('vite', () => ({ createServer, createLogger: () => ({}) }));
vi.mock('../vite.config', () => ({ default: {} }));

describe('setupVite', () => {
  it("doesn't forward browser console errors, which would end the dev server", async () => {
    const { setupVite } = await import('./vite');

    await setupVite({ use: vi.fn() } as unknown as Express, {} as Server);

    expect(createServer).toHaveBeenCalledWith(
      expect.objectContaining({ server: expect.objectContaining({ forwardConsole: false }) }),
    );
  });
});

describe('serveStatic', () => {
  let dist: string;
  let app: Express;

  beforeAll(async () => {
    dist = fs.mkdtempSync(path.join(os.tmpdir(), 'serve-static-'));
    fs.mkdirSync(path.join(dist, 'images'));
    fs.writeFileSync(path.join(dist, 'index.html'), '<html><head></head><body>game shell</body></html>');
    fs.writeFileSync(path.join(dist, 'images', 'boss.png'), 'png bytes');
    const { serveStatic } = await import('./vite');
    app = express();
    serveStatic(app, dist);
  });

  afterAll(() => fs.rmSync(dist, { recursive: true, force: true }));

  it.each(['/images/new-boss.png', '/images/new-boss.png?v=2', '/assets/index-old123.js', '/favicon.ico', '/api/missing.json', '/joint/x.png'])(
    'answers not found for the missing file %s, so no proxy saves the page as that file',
    async (url) => {
      const res = await request(app).get(url);

      expect(res.status).toBe(404);
      expect(res.headers['content-type']).toMatch(/^text\/plain/);
      expect(res.headers['cache-control']).toBe('no-store');
      expect(res.headers.vary).toBe('*');
      expect(res.text).not.toContain('game shell');
    },
  );

  it('serves a file that exists', async () => {
    const res = await request(app).get('/images/boss.png');

    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toBe('image/png');
  });

  it.each(['/', '/about', '/game/ABC123', '/game/ABC123?from=v1.2', '/no-such-page'])(
    'serves the page for %s',
    async (url) => {
      const res = await request(app).get(url);

      expect(res.status).toBe(200);
      expect(res.headers['content-type']).toMatch(/^text\/html/);
      expect(res.text).toContain('game shell');
    },
  );

  it.each([
    '/join/ABC123', '/join/abc123', '/join/not-a-code', '/join/ABC123.', '/game/ABC123.',
    '/room/daily-standup', '/room/Daily-Standup', '/room/daily-standup.',
  ])('answers %s with the invitation itself, for apps that follow no redirect', async (url) => {
    const res = await request(app).get(url);

    expect(res.status).toBe(200);
    expect(res.text).toContain('<title>Your party needs you!</title>');
    expect(res.headers).not.toHaveProperty('location');
    expect(res.headers).not.toHaveProperty('set-cookie');
  });
});
