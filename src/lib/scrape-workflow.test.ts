import { readFileSync } from 'node:fs';
import yaml from 'js-yaml';
import { describe, expect, it } from 'vitest';

type Step = { run?: string; if?: string; env?: Record<string, string> };
const workflow = yaml.load(readFileSync('.github/workflows/scrape-chains.yml', 'utf8')) as { jobs: Record<string, { steps: Step[] }> };

describe('scrape-chains.yml', () => {
  it('copies the photos of a catalogue also when it was not read to the end', () => {
    // Such a catalogue is red (the script exits 1), and a step without its own `if` is then skipped.
    const photos = Object.entries(workflow.jobs).flatMap(([job, { steps }]) => steps.slice(1)
      .filter((s, i) => s.run === 'node src/scripts/mirror-catalog.mjs' && steps[i].run !== 'npx prisma generate').map((s) => ({ job, if: s.if })));
    expect(photos.length).toBeGreaterThan(5);
    for (const step of photos) expect(step, step.job).toMatchObject({ if: '${{ !cancelled() }}' });
  });

  it('keeps the storage key and the cron key away from Claude, who reads files from outside', () => {
    const claude = Object.values(workflow.jobs).flatMap((job) => job.steps).filter((s) => s.run?.includes('claude -p'));
    expect(claude).toHaveLength(3);
    for (const step of claude) expect(step.env).toMatchObject({ R2_SECRET_ACCESS_KEY: '', CRON_SECRET: '' });
  });
});
