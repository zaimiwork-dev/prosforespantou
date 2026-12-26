// Self-healing imports (2026-12-17, lib/retry-failed). Daily in the
// scrape-chains `retry-failed` job (dispatch slot h09, after the morning
// imports): every import job whose latest run in the last 26 h failed is
// started once more, 2 minutes apart (a struggling database is not hit by all
// of them at once), then this waits for them to finish and reports. So is every
// daily job that was not started at all (a slot that GitHub or Vercel missed).
//
// Env: GH_TOKEN (the job's github.token, actions: write), GITHUB_REPOSITORY,
//      GITHUB_RUN_ID (this run — not looked at), DRY_RUN=1 (list only),
//      CRON_SOURCE (the repo variable: only with 'vercel' do the slots have a fixed hour),
//      RETRY_GAP_MS (default 120000), WAIT_MINUTES (default 150).
// Writes `retried=<n>` to $GITHUB_OUTPUT. Exit 1 when a retried job failed
// again — a red step the owner sees.
import fs from 'node:fs';
import { jobConclusion, jobCrons, jobTimeouts, neverStarted, pickRetries, scheduledJobs, stillToCome } from '../lib/retry-failed.ts';

const token = process.env.GH_TOKEN;
const repo = process.env.GITHUB_REPOSITORY || 'zaimiwork-dev/prosforespantou';
const ownRun = Number(process.env.GITHUB_RUN_ID || 0);
const DRY_RUN = process.env.DRY_RUN === '1';
const GAP_MS = Number(process.env.RETRY_GAP_MS ?? 120000);
const WAIT_MINUTES = Number(process.env.WAIT_MINUTES ?? 150);
const WORKFLOW = 'scrape-chains.yml';
// Only jobs that run on a schedule; probes and one-off tools are never retried.
const workflowYaml = fs.readFileSync(`.github/workflows/${WORKFLOW}`, 'utf8');
const allowed = scheduledJobs(workflowYaml);
const timeouts = jobTimeouts(workflowYaml);
if (!token) { console.error('❌ GH_TOKEN is not set'); process.exit(1); }

const api = async (path, init = {}) => {
  for (let attempt = 1; ; attempt++) {
    const res = await fetch(`https://api.github.com/repos/${repo}${path}`, {
      ...init,
      headers: { authorization: `Bearer ${token}`, accept: 'application/vnd.github+json', 'x-github-api-version': '2022-11-28', ...(init.headers ?? {}) },
    });
    if (res.ok) return res.status === 204 ? null : res.json();
    if (attempt >= 3 || res.status < 500) throw new Error(`${init.method ?? 'GET'} ${path} → ${res.status} ${(await res.text()).slice(0, 200)}`);
    await new Promise((r) => setTimeout(r, 5000 * attempt));
  }
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function runsSince(iso) {
  const runs = [];
  for (let page = 1; page <= 5; page++) {
    const r = await api(`/actions/workflows/${WORKFLOW}/runs?created=%3E%3D${encodeURIComponent(iso)}&per_page=100&page=${page}`);
    runs.push(...r.workflow_runs);
    if (r.workflow_runs.length < 100) break;
  }
  return runs.filter((r) => r.id !== ownRun);
}

async function jobsOf(runs) {
  const jobs = [];
  for (const run of runs) {
    const r = await api(`/actions/runs/${run.id}/jobs?per_page=100`);
    for (const j of r.jobs) {
      const startedAt = j.started_at ?? run.created_at;
      const conclusion = j.status === 'completed' ? jobConclusion({ name: j.name, conclusion: j.conclusion, startedAt, completedAt: j.completed_at }, timeouts) : null;
      jobs.push({ name: j.name, conclusion, startedAt, runId: run.id });
    }
  }
  return jobs;
}

const since = new Date(Date.now() - 26 * 3600e3).toISOString();
const runs = await runsSince(since);
const jobs = await jobsOf(runs);
const failed = pickRetries(jobs, allowed);
const crons = jobCrons(workflowYaml);
const missed = process.env.CRON_SOURCE === 'vercel' ? neverStarted([...jobs, ...stillToCome(runs, jobs, crons.keys())], crons, new Date()) : [];
const retries = [...new Set([...failed, ...missed])];
console.log(`🔁 ${runs.length} runs of ${allowed.size} scheduled jobs since ${since}; jobs whose latest run failed: ${failed.join(', ') || 'none'}; not started at all: ${missed.join(', ') || 'none'}`);
if (process.env.GITHUB_OUTPUT) fs.appendFileSync(process.env.GITHUB_OUTPUT, `retried=${DRY_RUN ? 0 : retries.length}\n`);
if (DRY_RUN || retries.length === 0) {
  if (DRY_RUN) console.log('   (dry run — nothing started)');
  process.exit(0);
}

const startedAt = new Date(Date.now() - 60e3).toISOString();
for (const [i, chain] of retries.entries()) {
  if (i > 0) await sleep(GAP_MS);
  await api(`/actions/workflows/${WORKFLOW}/dispatches`, { method: 'POST', body: JSON.stringify({ ref: 'main', inputs: { chain } }) });
  console.log(`   ▶ started ${chain}`);
}

// Wait for the retries (every run started after the first dispatch) to finish.
const deadline = Date.now() + WAIT_MINUTES * 60e3;
let mine = [];
while (Date.now() < deadline) {
  await sleep(60e3);
  mine = (await runsSince(startedAt)).filter((r) => r.event === 'workflow_dispatch');
  if (mine.length >= retries.length && mine.every((r) => r.status === 'completed')) break;
}
const after = (await jobsOf(mine)).filter((j) => j.conclusion && j.conclusion !== 'skipped');
const stillFailed = pickRetries(after, allowed).filter((c) => retries.includes(c));
for (const j of after) console.log(`   ${j.conclusion === 'success' ? '✓' : '✗'} ${j.name}: ${j.conclusion}`);
const running = mine.filter((r) => r.status !== 'completed').length;
if (running) console.log(`   ⏳ ${running} still running after ${WAIT_MINUTES} min`);
if (stillFailed.length) {
  console.error(`❌ failed again: ${stillFailed.join(', ')}`);
  process.exitCode = 1;
} else {
  console.log(`✅ retried ${retries.length}: ${running ? 'none failed so far' : 'all succeeded'}`);
}
