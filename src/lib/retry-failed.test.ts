import { describe, expect, it } from 'vitest';
import { pickRetries, scheduledJobs } from './retry-failed';

const job = (name: string, conclusion: string | null, startedAt: string) => ({ name, conclusion, startedAt });

describe('pickRetries', () => {
  it('re-runs a job whose latest run failed (12-17 night: DB pool exhausted)', () => {
    expect(pickRetries([
      job('ab-offers', 'failure', '2026-12-17T03:01:00Z'),
      job('lidl-offers', 'success', '2026-12-17T06:15:00Z'),
      job('marketin', 'timed_out', '2026-12-17T02:45:00Z'),
    ])).toEqual(['ab-offers', 'marketin']);
  });

  it('not when a later run of the same job succeeded (e.g. re-run by hand)', () => {
    expect(pickRetries([
      job('ab-offers', 'failure', '2026-12-17T03:01:00Z'),
      job('ab-offers', 'success', '2026-12-17T13:30:00Z'),
    ])).toEqual([]);
  });

  it('starts the resolvers job by its input name, and a failed matrix part re-runs the job', () => {
    expect(pickRetries([
      job('resolvers', 'failure', '2026-12-17T04:10:00Z'),
      job('barcode-lookups (ab)', 'failure', '2026-12-17T00:30:00Z'),
      job('barcode-lookups (masoutis)', 'success', '2026-12-17T00:30:00Z'),
    ])).toEqual(['barcode-lookups', 'resolvers-all']);
  });

  it('never re-runs probes, the watchdog, itself, skipped or cancelled jobs', () => {
    expect(pickRetries([
      job('ab-offers-probe', 'failure', '2026-12-17T03:00:00Z'),
      job('pipeline-health', 'failure', '2026-12-17T08:00:00Z'),
      job('retry-failed', 'failure', '2026-12-17T09:00:00Z'),
      job('galaxias', 'skipped', '2026-12-17T02:15:00Z'),
      job('bazaar-offers', 'cancelled', '2026-12-17T02:30:00Z'),
    ])).toEqual([]);
  });

  it('a later run that skipped the job does not hide its failure; one still running does', () => {
    expect(pickRetries([
      job('ab-offers', 'failure', '2026-12-17T03:01:00Z'),
      job('ab-offers', 'skipped', '2026-12-17T06:00:00Z'),
    ])).toEqual(['ab-offers']);
    expect(pickRetries([
      job('ab-offers', 'failure', '2026-12-17T03:01:00Z'),
      job('ab-offers', null, '2026-12-17T09:05:00Z'),
    ])).toEqual([]);
  });

  it('only the allowed (scheduled) jobs when a list is given', () => {
    expect(pickRetries([
      job('ab-offers', 'failure', '2026-12-17T03:01:00Z'),
      job('verify-comparisons', 'failure', '2026-12-17T11:00:00Z'),
    ], new Set(['ab-offers']))).toEqual(['ab-offers']);
  });
});

describe('scheduledJobs', () => {
  it('lists the jobs whose `if:` listens for the dispatcher cron, past comments', () => {
    const yml = [
      'jobs:',
      '  barcode-lookups:',
      '    # comment',
      '',
      '    if: ((vars.CRON_SOURCE != \'vercel\' && github.event.schedule) || github.event.inputs.cron) == \'30 0 * * *\'',
      '    runs-on: ubuntu-latest',
      '  ab-offers-probe:',
      "    if: github.event.inputs.chain == 'ab-offers-probe'",
      '  resolvers:',
      '    timeout-minutes: 5',
      "    if: github.event.inputs.cron == '0 4 * * *'",
      '',
    ].join('\n');
    expect([...scheduledJobs(yml)].sort()).toEqual(['barcode-lookups', 'resolvers']);
  });
});
