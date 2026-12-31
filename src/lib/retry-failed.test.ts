import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { jobConclusion, jobCrons, jobTimeouts, neverStarted, pickRetries, scheduledJobs, stillToCome } from './retry-failed';

const job = (name: string, conclusion: string | null, startedAt: string) => ({ name, conclusion, startedAt });

describe('pickRetries', () => {
  it('starts a leaflet\'s reading and its import together, once', () => {
    const at = '2026-12-31T07:00:00Z';
    expect(pickRetries([{ name: 'masoutis-paper-read', conclusion: 'failure', startedAt: at }, { name: 'masoutis-paper', conclusion: 'failure', startedAt: at }])).toEqual(['masoutis-paper']);
  });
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
      job('bazaar', 'cancelled', '2026-12-17T02:30:00Z'),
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

describe('neverStarted', () => {
  const crons = new Map([
    ['ab-offers', ['0 3 * * *', '10 22 * * *']], ['bazaar', ['30 2 * * *', '30 7 * * *']], ['resolvers', ['0 4 * * *']],
    ['wolt', ['0 5 * * 0']], ['pipeline-health', ['0 8 * * *']], ['kritikos-offers', ['0 2 * * *']],
  ]);
  const now = new Date('2026-12-25T09:20:00Z');
  const all = [job('ab-offers', 'success', '2026-12-25T03:10:00Z'), job('bazaar', 'success', '2026-12-25T07:40:00Z'), job('resolvers', null, '2026-12-25T05:30:00Z')];

  it('nothing, after a night when every slot was started', () => {
    expect(neverStarted(all, crons, now)).toEqual([]);
  });

  it('the jobs of a slot GitHub refused, also when other runs list them as skipped', () => {
    expect(neverStarted([job('ab-offers', 'skipped', '2026-12-25T07:40:00Z'), job('ab-offers', 'success', '2026-12-24T22:10:00Z'), all[1]], crons, now)).toEqual(['ab-offers', 'resolvers-all']);
  });

  it('not a job that an unfinished run has yet to reach', () => {
    const run = (status: string) => [{ id: 7, status, created_at: '2026-12-25T07:05:00Z' }];
    const listed = [{ ...job('ab-offers', 'skipped', '2026-12-25T07:05:00Z'), runId: 7 }, { ...job('resolvers', null, '2026-12-25T07:05:00Z'), runId: 7 }];
    const missed = (status: string) => neverStarted([...listed, ...stillToCome(run(status), listed, crons.keys())], crons, now);
    expect(missed('in_progress')).toEqual(['ab-offers']);
    expect(missed('completed')).toEqual(['ab-offers', 'bazaar']);
  });

  it('waits until the hour of a slot is over', () => {
    const before = [all[0], job('bazaar', 'success', '2026-12-25T02:40:00Z'), all[2]];
    expect(neverStarted(before, crons, new Date('2026-12-25T07:50:00Z'))).toEqual([]);
    expect(neverStarted(before, crons, now)).toEqual(['bazaar']);
  });

  it('knows from the workflow file what each job listens for', () => {
    const real = jobCrons(readFileSync('.github/workflows/scrape-chains.yml', 'utf8'));
    expect(real.get('ab-offers')).toEqual(['0 3 * * *', '10 22 * * *']);
    expect(real.get('resolvers')).toEqual(['0 4 * * *']);
    expect(neverStarted([], real, now)).toEqual(expect.arrayContaining(['ab-catalog', 'mymarket-catalog', 'resolvers-all']));
    // Started by nobody at night, once a week, or itself.
    for (const chain of ['kritikos-offers', 'retry-failed', 'pipeline-health']) expect(neverStarted([], real, now)).not.toContain(chain);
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

describe('a job cut off by its time limit', () => {
  const yml = [
    'jobs:',
    '  mymarket-offers:',
    "    if: github.event.inputs.cron == '0 0 * * *'",
    '    # comment',
    '    timeout-minutes: 60',
    '    steps:',
    '      - run: x',
    '  no-limit:',
    '    runs-on: ubuntu-latest',
    '  barcode-lookups:',
    '    timeout-minutes: 350',
    '',
  ].join('\n');
  const timeouts = jobTimeouts(yml);

  it('reads each job\'s own limit', () => {
    expect([...timeouts]).toEqual([['mymarket-offers', 60], ['barcode-lookups', 350]]);
  });

  it('counts as failed, although GitHub calls it cancelled (My Market, 12-22)', () => {
    const cut = { name: 'mymarket-offers', conclusion: 'cancelled', startedAt: '2026-12-22T00:28:03Z', completedAt: '2026-12-22T01:28:19Z' };
    expect(jobConclusion(cut, timeouts)).toBe('timed_out');
    expect(pickRetries([{ ...cut, conclusion: jobConclusion(cut, timeouts) }])).toEqual(['mymarket-offers']);
  });

  it('a run someone stopped earlier stays cancelled; other results are untouched', () => {
    const at = { startedAt: '2026-12-22T00:28:00Z', completedAt: '2026-12-22T00:40:00Z' };
    expect(jobConclusion({ name: 'barcode-lookups (ab)', conclusion: 'cancelled', ...at }, timeouts)).toBe('cancelled');
    expect(jobConclusion({ name: 'no-limit', conclusion: 'cancelled', ...at }, timeouts)).toBe('cancelled');
    expect(jobConclusion({ name: 'mymarket-offers', conclusion: 'success', ...at }, timeouts)).toBe('success');
  });
});
