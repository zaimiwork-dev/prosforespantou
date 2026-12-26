// Starts this hour's store jobs on GitHub on time (see lib/job-dispatch.ts for
// why: GitHub's own scheduler runs them 5–10 h late). One Vercel cron per slot
// in vercel.json calls /api/cron/dispatch/<slot>.
//
// Once a day (WATCH_SLOT) it also looks after GitHub: the owner hears about it
// when GitHub takes no work or the alarm that runs there has stopped (lib/alarm).
//
// Auth: Authorization: Bearer ${CRON_SECRET} (Vercel sends it on cron runs).
// Needs GITHUB_DISPATCH_TOKEN: a fine-grained GitHub token for this repository
// only, permission «Actions: Read and write». The owner sets it in Vercel.
//   ?dry=1 → checks the token can see the workflow and when it ends; starts nothing
import { NextResponse } from 'next/server';
import * as Sentry from '@sentry/nextjs';
import prisma from '@/lib/prisma';
import { githubTroubles } from '@/lib/alarm';
import { isCronCaller } from '@/lib/cron-auth';
import { DISPATCH_REPO, DISPATCH_WORKFLOW, WATCH_SLOT, dueJobs, keyEnd, startJob } from '@/lib/job-dispatch';
import { tellOwner } from '@/lib/tell-owner';

export const maxDuration = 60;
export const dynamic = 'force-dynamic';

const workflowUrl = (file: string) => `https://api.github.com/repos/${DISPATCH_REPO}/actions/workflows/${file}`;
export async function GET(req: Request, { params }: { params: Promise<{ slot: string }> }) {
  if (!isCronCaller(req)) {
    return new Response('Unauthorized', { status: 401 });
  }
  const { slot } = await params;
  const jobs = dueJobs(slot, new Date());
  if (!jobs) return NextResponse.json({ error: `unknown slot ${slot}` }, { status: 404 });

  const token = process.env.GITHUB_DISPATCH_TOKEN;
  if (!token) {
    Sentry.captureMessage(`job dispatch ${slot}: GITHUB_DISPATCH_TOKEN is not set`, 'error');
    if (slot === WATCH_SLOT) await watchGitHub('the key is missing', null);
    return NextResponse.json({ slot, jobs, error: 'GITHUB_DISPATCH_TOKEN is not set' }, { status: 500 });
  }
  const headers = {
    authorization: `Bearer ${token}`,
    accept: 'application/vnd.github+json',
    'x-github-api-version': '2022-11-28',
    'user-agent': 'prosfores-job-dispatch',
  };

  if (new URL(req.url).searchParams.get('dry') === '1') {
    const res = await fetch(workflowUrl(jobs[0]?.workflow ?? DISPATCH_WORKFLOW), { headers, cache: 'no-store' });
    return NextResponse.json({ slot, jobs, tokenSeesWorkflow: res.ok, status: res.status, keyEnds: keyEnd(res) });
  }

  // All at once: one start that hangs must not cost the other stores their night.
  const started = await Promise.all(jobs.map((job) => startJob(job, headers)));
  const keyEnds = started.find((s) => s.keyEnds)?.keyEnds ?? null;
  const results = started.map(({ job, status, error }) => ({ job, status, ...(error !== undefined && { error }) }));
  const failed = results.filter((r) => r.status < 200 || r.status >= 300);
  if (failed.length) {
    Sentry.captureMessage(`job dispatch ${slot}: ${failed.length} of ${results.length} failed`, { level: 'error', extra: { failed } });
  }
  if (slot === WATCH_SLOT) {
    const status = failed[0]?.status;
    await watchGitHub(status === undefined ? null : status ? `answer ${status}` : 'no answer', keyEnds);
  }
  return NextResponse.json({ slot, results }, { status: failed.length ? 502 : 200 });
}

// The jobs have been started by now: whatever goes wrong here must not look like a failed start.
async function watchGitHub(refused: string | null, keyEnds: Date | null) {
  try {
    if (keyEnds) {
      const value = keyEnds.toISOString();
      await prisma.scraperState.upsert({ where: { key: 'github.key' }, update: { value }, create: { key: 'github.key', value } });
    }
    const last = await prisma.scraperState.findUnique({ where: { key: 'done.alarm' }, select: { updatedAt: true } });
    const now = new Date();
    const { error } = await tellOwner(prisma, githubTroubles({ refused, lastLook: last?.updatedAt }, now), ['github'], now);
    if (error) Sentry.captureMessage(`alarm: the owner could not be told (${error})`, 'error');
  } catch (err) {
    Sentry.captureException(err);
  }
}
