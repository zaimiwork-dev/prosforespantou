import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { DISPATCH_SLOTS, DISPATCH_WORKFLOWS, WATCH_SLOT, dueCrons, dueJobs, startJob } from './job-dispatch';

const workflow = readFileSync('.github/workflows/scrape-chains.yml', 'utf8');
const vercel = JSON.parse(readFileSync('vercel.json', 'utf8')) as { crons: { path: string; schedule: string }[] };
const scheduled = [...workflow.matchAll(/^\s*- cron: '([^']+)'/gm)].map((m) => m[1]);

describe('job dispatch', () => {
  it('starts every GitHub schedule from exactly one slot', () => {
    const slotted = Object.values(DISPATCH_SLOTS).flat();
    expect([...slotted].sort()).toEqual([...scheduled].sort());
    expect(new Set(slotted).size).toBe(slotted.length);
  });

  it('has a daily Vercel cron at each slot hour', () => {
    for (const slot of [...Object.keys(DISPATCH_SLOTS), ...Object.keys(DISPATCH_WORKFLOWS)]) {
      const cron = vercel.crons.find((c) => c.path === `/api/cron/dispatch/${slot}`);
      expect(cron?.schedule, slot).toBe(`0 ${Number(slot.slice(1))} * * *`);
    }
  });

  it('runs weekly jobs only on their weekday', () => {
    const friday = new Date('2026-12-11T03:20:00Z');
    expect(dueCrons('h03', friday)).toContain('0 3 * * *');
    expect(dueCrons('h03', friday)).toContain('15 3 * * *');
    expect(dueCrons('h05', new Date('2026-12-14T05:10:00Z'))).toEqual(['0 4 * * *']);
    expect(dueCrons('h05', new Date('2026-12-13T05:10:00Z'))).toEqual(['0 4 * * *', '0 5 * * 0']);
    expect(dueCrons('h99', friday)).toBeNull();
  });

  it('starts the data check and the backup, and nothing twice', () => {
    const noon = new Date('2026-12-24T12:10:00Z');
    expect(dueJobs('h12', noon)).toEqual([{ name: 'db-backup.yml', workflow: 'db-backup.yml' }]);
    expect(dueJobs('h08', noon)).toEqual([
      { name: '0 8 * * *', workflow: 'scrape-chains.yml', inputs: { chain: 'scheduled', cron: '0 8 * * *' } },
      { name: '30 8 * * *', workflow: 'scrape-chains.yml', inputs: { chain: 'scheduled', cron: '30 8 * * *' } },
    ]);
    expect(dueJobs('h99', noon)).toBeNull();
    expect(DISPATCH_WORKFLOWS[WATCH_SLOT]).toBe('data-check.yml');
    for (const [slot, file] of Object.entries(DISPATCH_WORKFLOWS)) {
      expect(DISPATCH_SLOTS[slot]).toBeUndefined();
      const text = readFileSync(`.github/workflows/${file}`, 'utf8');
      expect(text).toContain('workflow_dispatch:');
      // GitHub's own late start is ignored, or everything would run twice a day …
      expect(text).toContain("github.event_name != 'schedule' || vars.CRON_SOURCE != 'vercel'");
    }
    // … except the alarm: its evening look works also when Vercel starts nothing.
    const alarm = readFileSync('.github/workflows/data-check.yml', 'utf8').split('\n  alarm:\n')[1];
    expect(alarm).toContain('if: ${{ !cancelled() }}');
  });

  it('asks a second time when GitHub does not answer, and only then', async () => {
    const job = { name: '0 3 * * *', workflow: 'scrape-chains.yml', inputs: { chain: 'scheduled', cron: '0 3 * * *' } };
    const start = async (...answers: (number | 'hangs')[]) => {
      const asked: string[] = [];
      const send = (async (url: string, init: RequestInit) => {
        const answer = answers[asked.length];
        asked.push(`${url} ${init.body} ${init.signal instanceof AbortSignal}`);
        if (answer === 'hangs') throw new DOMException('timed out', 'TimeoutError');
        return new Response(answer === 204 ? null : 'no', { status: answer });
      }) as unknown as typeof fetch;
      const { status, error } = await startJob(job, {}, send, 0);
      return { status, error, asked };
    };
    const good = await start(204);
    expect(good).toMatchObject({ status: 204, error: undefined });
    expect(good.asked).toEqual(['https://api.github.com/repos/zaimiwork-dev/prosforespantou/actions/workflows/scrape-chains.yml/dispatches {"ref":"main","inputs":{"chain":"scheduled","cron":"0 3 * * *"}} true']);
    expect(await start('hangs', 204)).toMatchObject({ status: 204, asked: { length: 2 } });
    expect(await start(502, 204)).toMatchObject({ status: 204, asked: { length: 2 } });
    expect(await start('hangs', 'hangs', 204)).toMatchObject({ status: 0, asked: { length: 2 } });
    // A wrong key or a wrong name stays wrong.
    expect(await start(401, 204)).toMatchObject({ status: 401, error: 'no', asked: { length: 1 } });
  });

  it('lets every scheduled job listen for the dispatched cron', () => {
    const jobIfs = [...workflow.matchAll(/^ {4}if: (.*)$/gm)].map((m) => m[1])
      .filter((line) => scheduled.some((cron) => line.includes(`'${cron}'`)));
    expect(jobIfs.length).toBeGreaterThan(20);
    for (const line of jobIfs) expect(line).toContain('github.event.inputs.cron');
    // Only the pipeline-health watchdog still answers GitHub's own schedule when CRON_SOURCE=vercel.
    const ungated = jobIfs.filter((line) => !line.includes("vars.CRON_SOURCE != 'vercel'"));
    expect(ungated).toHaveLength(1);
    expect(ungated[0]).toContain("'pipeline-health'");
    expect(workflow).toContain('          - scheduled\n');
    expect(workflow).toMatch(/group: .*github\.event\.inputs\.cron/);
  });
});
