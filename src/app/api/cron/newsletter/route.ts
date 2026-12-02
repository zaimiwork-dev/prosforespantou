// The daily offers email (lib/newsletter). Vercel cron, 05:00 UTC (07:00
// Athens in winter, 08:00 in summer; on the Hobby plan it fires within that
// hour). This is the one schedule NOT on GitHub Actions: GitHub starts
// scheduled runs hours late, which is fine for a scrape and wrong for a
// morning email, and this route runs for seconds, far inside Vercel's limit.
//
// Auth: Authorization: Bearer ${CRON_SECRET} (Vercel sends it on cron runs).
//   ?preview=1   → the email as HTML; sends nothing
//   ?to=<email>  → only to that existing confirmed subscriber; not counted as
//                  the day's send (for testing)
//   ?force=1     → send even if today's email already went out
// Once a day: scraper_state 'newsletter.lastSent' holds the Athens date, and
// Resend's idempotency key (date + chunk) makes a repeated call a no-op.
import { NextResponse } from 'next/server';
import * as Sentry from '@sentry/nextjs';
import prisma from '@/lib/prisma';
import { getFeed } from '@/actions/get-feed';
import { toDealCard, SITE_ORIGIN } from '@/lib/api/deal-card';
import { athensDate, MIN_OFFERS, newsletterBody, offerCount, pickNewsletter, subjectFor } from '@/lib/newsletter';
import { newsletterEmail, sendNewsletter } from '@/lib/email';

export const maxDuration = 60;
export const dynamic = 'force-dynamic';

const STATE_KEY = 'newsletter.lastSent';

export async function GET(req: Request) {
  if (req.headers.get('authorization') !== `Bearer ${process.env.CRON_SECRET}`) {
    return new Response('Unauthorized', { status: 401 });
  }
  const url = new URL(req.url);
  const preview = url.searchParams.get('preview') === '1';
  const to = url.searchParams.get('to')?.toLowerCase().trim() || null;
  const force = url.searchParams.get('force') === '1';
  const now = new Date();
  const today = athensDate(now);

  try {
    if (!preview && !to && !force) {
      const last = await prisma.scraperState.findUnique({ where: { key: STATE_KEY } });
      if (last?.value === today) return NextResponse.json({ ok: true, skipped: 'already sent today', today });
    }

    const feed = await getFeed({});
    const sections = pickNewsletter(feed.sections.map((s) => ({
      id: s.id, title: s.title, subtitle: s.subtitle, rows: s.rows.map((r) => toDealCard(r as never)),
    })));
    const n = offerCount(sections);
    if (n < MIN_OFFERS) {
      // Not an email anyone should get; the feed is broken or empty.
      Sentry.captureMessage(`Newsletter not sent: only ${n} offers picked`, 'error');
      return NextResponse.json({ ok: false, error: `only ${n} offers` }, { status: 503 });
    }
    const site = process.env.NEXT_PUBLIC_BASE_URL || SITE_ORIGIN;
    const body = newsletterBody(sections, { site, total: feed.total, now });
    const content = { subject: subjectFor(sections, now), ...body };

    if (preview) {
      const e = newsletterEmail(content, '00000000-0000-0000-0000-000000000000');
      return new Response(e.html, { headers: { 'content-type': 'text/html; charset=utf-8', 'x-subject': encodeURIComponent(e.subject) } });
    }

    const recipients = await prisma.subscriber.findMany({
      where: {
        newsletter: true, confirmedAt: { not: null }, unsubscribedAt: null,
        ...(to ? { email: to } : {}),
      },
      select: { email: true, unsubToken: true },
      orderBy: { createdAt: 'asc' },
    });
    if (recipients.length === 0) return NextResponse.json({ ok: true, sent: 0, note: to ? 'not a confirmed newsletter subscriber' : 'no subscribers' });

    const key = to ? `newsletter-test-${today}-${Date.now()}` : `newsletter-${today}`;
    const res = await sendNewsletter(recipients, content, key);
    if (!to && res.sent > 0) {
      const note = `${res.sent} sent, ${res.failed} failed, ${n} offers`;
      await prisma.scraperState.upsert({
        where: { key: STATE_KEY },
        update: { value: today, note },
        create: { key: STATE_KEY, value: today, note },
      });
    }
    if (res.failed > 0) Sentry.captureMessage(`Newsletter: ${res.failed} failed — ${res.errors.join(' | ')}`, 'error');
    return NextResponse.json({ ok: res.failed === 0, today, subject: content.subject, offers: n, ...res }, { status: res.sent > 0 || res.failed === 0 ? 200 : 502 });
  } catch (error) {
    Sentry.captureException(error);
    const message = error instanceof Error ? error.message : 'unknown';
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}
