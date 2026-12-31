// Self-healing imports (2026-12-17). On 12-17, 14 of 19 night imports failed
// while the database pool was exhausted (02:20–08:00 UTC). A few were re-run
// by hand; at 22:00 UTC nine stores' catalogues/offers were still on the
// failed run, i.e. a day old. A daily pass (scrape-chains job `retry-failed`,
// slot h09) now does the re-run: every scheduled job whose LATEST run in the
// last day failed is started once more.

import { DISPATCH_SLOTS } from './job-dispatch.ts';

export type JobRun = {
  /** GitHub job name: the job id, plus « (matrix value)» for matrix jobs. */
  name: string;
  conclusion: string | null;
  startedAt: string;
};

// Jobs that are not imports, or whose failure IS the signal: never re-run.
const NEVER = new Set(['retry-failed', 'pipeline-health', 'claude-auth-check']);
// Job id → the `chain` input that starts it (the same name, except these).
const INPUT_OF: Record<string, string> = { resolvers: 'resolvers-all', 'masoutis-paper-read': 'masoutis-paper' };
const FAILED = new Set(['failure', 'timed_out']);

/**
 * The jobs of scrape-chains.yml that run on a schedule: their `if:` listens for
 * the dispatcher's `cron` input. Manual-only jobs (probes, one-off checks,
 * resolver-only runs) are never started by the retry pass.
 */
export function scheduledJobs(workflowYaml: string): Set<string> {
  const ids = new Set<string>();
  const re = /^ {2}([a-z0-9-]+):\r?\n(?:(?: {4}.*| *)\r?\n)*? {4}if:.*inputs\.cron/gm;
  for (const m of workflowYaml.matchAll(re)) ids.add(m[1]);
  return ids;
}

/** Job id → the schedule strings its `if:` listens for. */
export function jobCrons(workflowYaml: string): Map<string, string[]> {
  const out = new Map<string, string[]>();
  const re = /^ {2}([a-z0-9-]+):\r?\n(?:(?: {4}.*| *)\r?\n)*? {4}if:(.*inputs\.cron.*)/gm;
  for (const m of workflowYaml.matchAll(re)) out.set(m[1], [...m[2].matchAll(/'(\S+ \S+ \S+ \S+ \S+)'/g)].map((c) => c[1]));
  return out;
}

/** Job id → its `timeout-minutes`. */
export function jobTimeouts(workflowYaml: string): Map<string, number> {
  const out = new Map<string, number>();
  const re = /^ {2}([a-z0-9-]+):\r?\n(?:(?: {4}.*| *)\r?\n)*? {4}timeout-minutes: *(\d+)/gm;
  for (const m of workflowYaml.matchAll(re)) out.set(m[1], Number(m[2]));
  return out;
}

/**
 * GitHub reports a job that hit its `timeout-minutes` as «cancelled», the same
 * word as a run someone stopped. The running time tells them apart (12-22: the
 * My Market import was cut off after 60 min and the retry pass skipped it).
 */
export function jobConclusion(
  job: { name: string; conclusion: string | null; startedAt: string; completedAt?: string | null },
  timeouts: Map<string, number>
): string | null {
  if (job.conclusion !== 'cancelled' || !job.completedAt) return job.conclusion;
  const limit = timeouts.get(jobId(job.name));
  const ran = (Date.parse(job.completedAt) - Date.parse(job.startedAt)) / 60e3;
  return limit && ran >= limit ? 'timed_out' : 'cancelled';
}

const jobId = (name: string): string => name.replace(/\s*\(.*\)\s*$/, '').trim(); // «barcode-lookups (ab)» → «barcode-lookups»

/**
 * The jobs an unfinished run does not list yet: it waits its turn, or they wait for
 * another job of it (ΑΒ's leaflet for ΑΒ's catalogue). For neverStarted: they may still come.
 */
export function stillToCome(runs: { id: number; status: string; created_at: string }[], jobs: (JobRun & { runId: number })[], ids: Iterable<string>): JobRun[] {
  const all = [...ids];
  return runs.filter((r) => r.status !== 'completed').flatMap((r) => {
    const listed = new Set(jobs.filter((j) => j.runId === r.id).map((j) => jobId(j.name)));
    return all.filter((id) => !listed.has(id)).map((name) => ({ name, conclusion: null, startedAt: r.created_at }));
  });
}

/**
 * The `chain` inputs of the daily jobs that nobody started: GitHub refused the
 * dispatch or Vercel skipped the slot, so there is no failed run to find. `jobs` must
 * reach back 26 h. A slot counts once its hour is over (Vercel starts anywhere in it).
 */
export function neverStarted(jobs: JobRun[], crons: Map<string, string[]>, now: Date): string[] {
  const HOUR = 3600e3;
  const lastSlot = new Map<string, number>();
  for (const [slot, list] of Object.entries(DISPATCH_SLOTS)) {
    let start = new Date(now).setUTCHours(Number(slot.slice(1)), 0, 0, 0);
    if (start + HOUR + 5 * 60e3 > now.getTime()) start -= 24 * HOUR;
    for (const cron of list) if (cron.endsWith(' * * *')) lastSlot.set(cron, start);
  }
  const out: string[] = [];
  for (const [id, list] of crons) {
    const due = Math.max(...list.map((cron) => lastSlot.get(cron) ?? -Infinity));
    if (due === -Infinity || NEVER.has(id) || id.endsWith('-probe')) continue;
    // Every run lists every job, those it did not start as «skipped».
    const ran = jobs.some((j) => jobId(j.name) === id && j.conclusion !== 'skipped' && Date.parse(j.startedAt) >= due);
    if (!ran) out.push(INPUT_OF[id] ?? id);
  }
  return [...new Set(out)].sort();
}

/**
 * The `chain` inputs to start again: each job whose latest run failed. With
 * `allowed`, only those job ids (scheduledJobs of the workflow file).
 */
export function pickRetries(jobs: JobRun[], allowed?: Set<string>): string[] {
  const latest = new Map<string, JobRun>();
  for (const j of jobs) {
    const id = jobId(j.name);
    if (!id || NEVER.has(id) || id.endsWith('-probe') || (allowed && !allowed.has(id))) continue;
    // Every run lists every job; the ones it did not start are «skipped». Those
    // (and cancelled ones) say nothing about the job. A run still going (null)
    // does: it is the latest attempt, so no retry on top of it.
    if (j.conclusion === 'skipped' || j.conclusion === 'cancelled') continue;
    // A matrix job counts as failed if any of its parts failed in its latest run.
    const prev = latest.get(id);
    if (!prev || j.startedAt > prev.startedAt) latest.set(id, j);
    else if (j.startedAt === prev.startedAt && FAILED.has(j.conclusion ?? '')) latest.set(id, j);
  }
  // One input can start two jobs (a leaflet's reading and its import): once is enough.
  return [...new Set([...latest.entries()].filter(([, j]) => FAILED.has(j.conclusion ?? '')).map(([id]) => INPUT_OF[id] ?? id))].sort();
}
