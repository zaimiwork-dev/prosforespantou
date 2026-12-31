import { readdirSync, readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';

// CAPTURE_DIR: the daily data check reads the stores and must leave no trace.
const readers = [
  ...readdirSync('src/scripts/adapters').filter((f) => f.endsWith('.mjs')).map((f) => `src/scripts/adapters/${f}`),
  'src/scripts/ab-leaflet.mjs', 'src/scripts/dm-leaflet.mjs', 'src/scripts/masoutis-paper.mjs',
];

describe('looking at a store writes nothing', () => {
  afterEach(() => { vi.unstubAllEnvs(); vi.resetModules(); });

  it('CAPTURE_DIR alone switches DRY_RUN on', async () => {
    vi.stubEnv('CAPTURE_DIR', 'somewhere');
    vi.stubEnv('DRY_RUN', '');
    vi.resetModules();
    await import('./ingest-offers.mjs');
    expect(process.env.DRY_RUN).toBe('1');
  });
  it('without it nothing changes', async () => {
    vi.stubEnv('CAPTURE_DIR', '');
    vi.stubEnv('DRY_RUN', '');
    vi.resetModules();
    await import('./ingest-offers.mjs');
    expect(process.env.DRY_RUN).toBe('');
  });
  it('every store reader loads that file first, and reads its switches after it', () => {
    expect(readers.length).toBeGreaterThan(9);
    for (const file of readers) expect(readFileSync(file, 'utf8'), file).toMatch(/^import [^;]*from '\.\.?\/lib\/ingest-offers\.mjs';$/m);
  });
});
