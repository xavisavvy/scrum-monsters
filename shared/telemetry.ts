/**
 * Shared schema for the client WebGL context-loss telemetry report (D-07).
 *
 * The extra fields exist so ops can diagnose which devices and scenes lose
 * GL contexts. `renderer` is free text: it must only ever be logged, never
 * used as a metric label (unbounded cardinality).
 */
import { z } from 'zod';

export const GPU_CLASSES = ['integrated', 'discrete', 'apple', 'unknown'] as const;

export const WebglContextLossReportSchema = z.object({
  recovered: z.boolean(),
  lossCount: z.number().int().min(0).max(1000).optional(),
  renderer: z.string().max(200).optional(),
  gpuClass: z.enum(GPU_CLASSES).optional(),
  phase: z.string().max(32).regex(/^[a-z_]+$/).optional(),
  players: z.number().int().min(0).max(200).optional(),
  deviceMemory: z.number().min(0).max(1024).optional(),
  hardwareConcurrency: z.number().int().min(0).max(1024).optional(),
  quality: z.enum(['low', 'medium', 'high']).optional(),
}).strict();

export type WebglContextLossReport = z.infer<typeof WebglContextLossReportSchema>;
