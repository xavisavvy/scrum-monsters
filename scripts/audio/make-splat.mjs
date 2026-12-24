// Generates the throw splat (D-12). Self-made, so there is no licence question,
// and the same code always writes the same bytes.
//
//   node scripts/audio/make-splat.mjs --out client/public/sounds/splat.wav
import { Buffer } from 'node:buffer';
import { writeFileSync } from 'node:fs';

const SAMPLE_RATE = 22050;
const DURATION_S = 0.25;
const PEAK = 0.7; // of full scale; keep at or below 0.8 so it stays soft
const SEED = 0x5b1a7;

// Noise: low-pass cutoff closes from start to end, then an exponential decay.
const CUTOFF_START_HZ = 3200;
const CUTOFF_END_HZ = 350;
const CUTOFF_TAU_S = 0.05;
const ATTACK_S = 0.004;
const NOISE_TAU_S = 0.055;
// Thump underneath: a sine that drops in pitch.
const THUMP_START_HZ = 140;
const THUMP_END_HZ = 60;
const THUMP_TAU_S = 0.045;
const THUMP_GAIN = 0.6;
const RELEASE_S = 0.02; // fade to silence so the file does not end with a click

const outIndex = process.argv.indexOf('--out');
const out = outIndex === -1 ? undefined : process.argv[outIndex + 1];
if (!out) {
  console.error('usage: node scripts/audio/make-splat.mjs --out <path>');
  process.exit(1);
}

// mulberry32: a small seeded generator
let state = SEED;
function random() {
  state = (state + 0x6d2b79f5) | 0;
  let t = Math.imul(state ^ (state >>> 15), 1 | state);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

const count = Math.round(SAMPLE_RATE * DURATION_S);
const samples = new Float64Array(count);
let low1 = 0;
let low2 = 0;
let phase = 0;
for (let i = 0; i < count; i++) {
  const t = i / SAMPLE_RATE;
  const cutoff = CUTOFF_END_HZ + (CUTOFF_START_HZ - CUTOFF_END_HZ) * Math.exp(-t / CUTOFF_TAU_S);
  const a = 1 - Math.exp((-2 * Math.PI * cutoff) / SAMPLE_RATE);
  low1 += a * (random() * 2 - 1 - low1);
  low2 += a * (low1 - low2);

  const thumpHz = THUMP_END_HZ + (THUMP_START_HZ - THUMP_END_HZ) * Math.exp(-t / THUMP_TAU_S);
  phase += (2 * Math.PI * thumpHz) / SAMPLE_RATE;

  const attack = Math.min(1, t / ATTACK_S);
  const release = Math.min(1, (count - 1 - i) / (RELEASE_S * SAMPLE_RATE));
  samples[i] =
    attack *
    release *
    (low2 * Math.exp(-t / NOISE_TAU_S) + THUMP_GAIN * Math.sin(phase) * Math.exp(-t / THUMP_TAU_S));
}

const loudest = samples.reduce((max, s) => Math.max(max, Math.abs(s)), 0);
const scale = (PEAK * 32767) / loudest;

const dataBytes = count * 2;
const wav = Buffer.alloc(44 + dataBytes);
wav.write('RIFF', 0);
wav.writeUInt32LE(36 + dataBytes, 4);
wav.write('WAVE', 8);
wav.write('fmt ', 12);
wav.writeUInt32LE(16, 16); // fmt chunk size
wav.writeUInt16LE(1, 20); // PCM
wav.writeUInt16LE(1, 22); // mono
wav.writeUInt32LE(SAMPLE_RATE, 24);
wav.writeUInt32LE(SAMPLE_RATE * 2, 28); // bytes per second
wav.writeUInt16LE(2, 32); // block align
wav.writeUInt16LE(16, 34); // bits per sample
wav.write('data', 36);
wav.writeUInt32LE(dataBytes, 40);
for (let i = 0; i < count; i++) {
  wav.writeInt16LE(Math.round(samples[i] * scale), 44 + i * 2);
}
writeFileSync(out, wav);
