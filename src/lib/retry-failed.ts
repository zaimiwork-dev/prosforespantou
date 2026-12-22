// Self-healing imports (2026-12-17). On 12-17, 14 of 19 night imports failed
// while the database pool was exhausted (02:20–08:00 UTC). A few were re-run
// by hand; at 22:00 UTC nine stores' catalogues/offers were still on the
// failed run, i.e. a day old. A daily pass (scrape-chains job `retry-failed`,
// slot h09) now does the re-run: every scheduled job whose LATEST run in the
// last day failed is started once more.

export type JobRun = {
  /** GitHub job name: the job id, plus « (matrix value)» for matrix jobs. */
  name: string;
  conclusion: string | null;
  startedAt: string;
};

// Jobs that are not imports, or whose failure IS the signal: never re-run.
const NEVER = new Set(['retry-failed', 'pipeline-health', 'claude-auth-check']);
// Job id → the `chain` input that starts it (the same name, except these).
const INPUT_OF: Record<string, string> = { resolvers: 'resolvers-all' };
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
  const limit = timeouts.get(job.name.replace(/\s*\(.*\)\s*$/, '').trim());
  const ran = (Date.parse(job.completedAt) - Date.parse(job.startedAt)) / 60e3;
  return limit && ran >= limit ? 'timed_out' : 'cancelled';
}

/**
 * The `chain` inputs to start again: each job whose latest run failed. With
 * `allowed`, only those job ids (scheduledJobs of the workflow file).
 */
export function pickRetries(jobs: JobRun[], allowed?: Set<string>): string[] {
  const latest = new Map<string, JobRun>();
  for (const j of jobs) {
    const id = j.name.replace(/\s*\(.*\)\s*$/, '').trim(); // «barcode-lookups (ab)» → «barcode-lookups»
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
  return [...latest.entries()]
    .filter(([, j]) => FAILED.has(j.conclusion ?? ''))
    .map(([id]) => INPUT_OF[id] ?? id)
    .sort();
}
