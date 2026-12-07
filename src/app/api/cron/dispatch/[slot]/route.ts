// Starts this hour's store jobs on GitHub on time (see lib/job-dispatch.ts for
// why: GitHub's own scheduler runs them 5–10 h late). One Vercel cron per slot
// in vercel.json calls /api/cron/dispatch/<slot>.
//
// Auth: Authorization: Bearer ${CRON_SECRET} (Vercel sends it on cron runs).
// Needs GITHUB_DISPATCH_TOKEN: a fine-grained GitHub token for this repository
// only, permission «Actions: Read and write». The owner sets it in Vercel.
//   ?dry=1 → checks the token can see the workflow; starts nothing
import { NextResponse } from 'next/server';
import * as Sentry from '@sentry/nextjs';
import { DISPATCH_REPO, DISPATCH_WORKFLOW, dueCrons } from '@/lib/job-dispatch';

export const maxDuration = 30;
export const dynamic = 'force-dynamic';

export async function GET(req: Request, { params }: { params: Promise<{ slot: string }> }) {
  if (req.headers.get('authorization') !== `Bearer ${process.env.CRON_SECRET}`) {
    return new Response('Unauthorized', { status: 401 });
  }
  const { slot } = await params;
  const crons = dueCrons(slot, new Date());
  if (!crons) return NextResponse.json({ error: `unknown slot ${slot}` }, { status: 404 });

  const token = process.env.GITHUB_DISPATCH_TOKEN;
  if (!token) {
    Sentry.captureMessage(`job dispatch ${slot}: GITHUB_DISPATCH_TOKEN is not set`, 'error');
    return NextResponse.json({ slot, crons, error: 'GITHUB_DISPATCH_TOKEN is not set' }, { status: 500 });
  }
  const headers = {
    authorization: `Bearer ${token}`,
    accept: 'application/vnd.github+json',
    'x-github-api-version': '2022-11-28',
    'user-agent': 'prosfores-job-dispatch',
  };
  const workflowUrl = `https://api.github.com/repos/${DISPATCH_REPO}/actions/workflows/${DISPATCH_WORKFLOW}`;

  if (new URL(req.url).searchParams.get('dry') === '1') {
    const res = await fetch(workflowUrl, { headers, cache: 'no-store' });
    return NextResponse.json({ slot, crons, tokenSeesWorkflow: res.ok, status: res.status });
  }

  const results: { cron: string; status: number; error?: string }[] = [];
  for (const cron of crons) {
    try {
      const res = await fetch(`${workflowUrl}/dispatches`, {
        method: 'POST',
        headers: { ...headers, 'content-type': 'application/json' },
        body: JSON.stringify({ ref: 'main', inputs: { chain: 'scheduled', cron } }),
        cache: 'no-store',
      });
      results.push({ cron, status: res.status, ...(res.ok ? {} : { error: (await res.text()).slice(0, 300) }) });
    } catch (err) {
      results.push({ cron, status: 0, error: String(err).slice(0, 300) });
    }
  }
  const failed = results.filter((r) => r.status < 200 || r.status >= 300);
  if (failed.length) {
    Sentry.captureMessage(`job dispatch ${slot}: ${failed.length} of ${results.length} failed`, { level: 'error', extra: { failed } });
  }
  return NextResponse.json({ slot, results }, { status: failed.length ? 502 : 200 });
}
