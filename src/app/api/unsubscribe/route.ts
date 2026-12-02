// One-click unsubscribe (RFC 8058): the «Unsubscribe» button Gmail and other
// inboxes show next to the sender, from the List-Unsubscribe header of the
// daily offers email (lib/email newsletterEmail). The inbox POSTs here with
// the body «List-Unsubscribe=One-Click»; no page, no confirmation.
//
// GET never changes anything — link scanners and previews fetch URLs — it
// sends the person to the page with the confirm button instead.
import { NextResponse } from 'next/server';
import * as Sentry from '@sentry/nextjs';
import { z } from 'zod';
import prisma from '@/lib/prisma';

export const dynamic = 'force-dynamic';

const Input = z.object({ token: z.string().uuid(), list: z.enum(['newsletter']).optional() });

export async function POST(req: Request) {
  const url = new URL(req.url);
  const parsed = Input.safeParse({ token: url.searchParams.get('token'), list: url.searchParams.get('list') ?? undefined });
  if (!parsed.success) return NextResponse.json({ ok: false }, { status: 400 });
  try {
    await prisma.subscriber.updateMany({
      where: { unsubToken: parsed.data.token },
      data: parsed.data.list === 'newsletter' ? { newsletter: false } : { unsubscribedAt: new Date() },
    });
    return NextResponse.json({ ok: true });
  } catch (error) {
    Sentry.captureException(error);
    return NextResponse.json({ ok: false }, { status: 500 });
  }
}

export async function GET(req: Request) {
  const url = new URL(req.url);
  const token = url.searchParams.get('token') ?? '';
  const list = url.searchParams.get('list') === 'newsletter' ? '&list=newsletter' : '';
  return NextResponse.redirect(new URL(`/subscribe/unsubscribe?token=${encodeURIComponent(token)}${list}`, url.origin));
}
