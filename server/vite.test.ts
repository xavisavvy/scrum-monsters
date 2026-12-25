// @vitest-environment node
import { describe, it, expect, vi } from 'vitest';
import type { Server } from 'http';
import type { Express } from 'express';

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
