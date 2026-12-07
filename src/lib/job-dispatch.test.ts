import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { DISPATCH_SLOTS, dueCrons } from './job-dispatch';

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
    for (const slot of Object.keys(DISPATCH_SLOTS)) {
      const cron = vercel.crons.find((c) => c.path === `/api/cron/dispatch/${slot}`);
      expect(cron?.schedule, slot).toBe(`0 ${Number(slot.slice(1))} * * *`);
    }
  });

  it('runs weekly jobs only on their weekday', () => {
    const thursday = new Date('2026-12-10T03:20:00Z');
    const friday = new Date('2026-12-11T03:20:00Z');
    expect(dueCrons('h03', thursday)).toContain('0 3 * * 4');
    expect(dueCrons('h03', friday)).not.toContain('0 3 * * 4');
    expect(dueCrons('h03', friday)).toContain('0 3 * * *');
    expect(dueCrons('h05', new Date('2026-12-13T05:10:00Z'))).toEqual(['0 4 * * *', '0 5 * * 0']);
    expect(dueCrons('h99', friday)).toBeNull();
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
