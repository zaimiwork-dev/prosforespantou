'use server';
import { z } from 'zod';
import prisma from '@/lib/prisma';
import * as Sentry from '@sentry/nextjs';
import { redirect } from 'next/navigation';
import { checkRateLimit } from '@/lib/rate-limit';
import { dayRoom } from '@/lib/day-room';
import { headers } from 'next/headers';
import { sendAlreadyOnListEmail, sendConfirmationEmail } from '@/lib/email';
import { formMailRoom, NO_MORE_MAIL } from '@/lib/form-mail';
import { saveWatch } from '@/lib/product-watches';
import { readWatch, watchFields } from '@/lib/watch-link';
import { mailToken } from '@/lib/mail-token';
import { forgetForAlerts, rememberForAlerts } from '@/lib/alert-memory';

const schema = z.object({
  email: z.string().email().max(254),
  source: z.string().max(64).optional(),
  preferredStores: z.array(z.string().regex(/^[a-z]{2,20}$/)).max(12).optional(),
  // Honeypot — hidden input. Bots auto-fill it; humans never see it.
  // Non-empty value = silent fake-success, no DB write.
  website: z.string().max(254).optional(),
});

export async function subscribe(input: unknown) {
  return await Sentry.withServerActionInstrumentation('subscribe', { recordResponse: false }, async () => {
    try {
      const ip = (await headers()).get('x-forwarded-for') || 'unknown';
      if (!checkRateLimit(`subscribe:${ip}`, 5, 60_000)) {
        return { success: false, rateLimited: true, error: 'Πολλές προσπάθειες. Δοκίμασε σε λίγο.' };
      }

      const parsed = schema.safeParse(input);
      if (!parsed.success) return { success: false, error: 'Μη έγκυρο email' };

      // Bot tripped the honeypot — fake-success so it stops retrying. No row written.
      if (parsed.data.website && parsed.data.website.trim().length > 0) {
        return { success: true, emailSent: false };
      }

      const email = parsed.data.email.toLowerCase().trim();
      if (!await formMailRoom(email)) return { success: false, rateLimited: true, error: NO_MORE_MAIL };
      const existing = await prisma.subscriber.findUnique({ where: { email } });

      // This form is the daily offers email (lib/newsletter). A confirmed
      // address that is not on it yet (it only watches products, or left the
      // daily email) gets a confirmation link that adds it — never added
      // straight away, or anyone could sign someone else's address up. Whoever
      // types an address gets the same answer, on the list or not.
      if (existing && existing.confirmedAt && !existing.unsubscribedAt) {
        const r = existing.newsletter
          ? await sendAlreadyOnListEmail(existing.email, existing.unsubToken)
          : await sendConfirmationEmail(existing.email, existing.confirmToken, existing.unsubToken, { newsletter: true });
        return { success: true, emailSent: r.ok };
      }

      if (!existing && !await dayRoom('subscriber')) return { success: false, rateLimited: true, error: NO_MORE_MAIL };

      // The row changes nothing about what the person gets: anybody can type
      // their address here. `newsletter` and the return of someone who had left
      // (`unsubscribedAt`) wait for the click in the email (confirmSubscription).
      const sub = await prisma.subscriber.upsert({
        where: { email },
        update: {
          source: parsed.data.source,
          preferredStores: parsed.data.preferredStores ?? [],
        },
        create: {
          email,
          source: parsed.data.source,
          preferredStores: parsed.data.preferredStores ?? [],
        },
      });

      // Send via Resend if configured; falls back to console.log otherwise so
      // local dev still works without an API key.
      const r = await sendConfirmationEmail(sub.email, sub.confirmToken, sub.unsubToken, { newsletter: true });
      return { success: true, emailSent: r.ok };
    } catch (error) {
      Sentry.captureException(error);
      return { success: false, error: 'Κάτι πήγε στραβά' };
    }
  });
}

export async function confirmSubscription(formData: FormData) {
  const token = mailToken(formData.get('token'));
  if (!token) redirect('/subscribe/confirm');
  // list=newsletter: the link from subscribe() — this click is the yes to the
  // daily email. The link of a product alert (watch-product) names the product.
  const newsletter = formData.get('list') === 'newsletter';
  const watch = readWatch((field) => formData.get(field));
  const back = `/subscribe/confirm?${new URLSearchParams({ token, ...(watch ? watchFields(watch) : {}) })}`;
  let found = false;
  let problem = '';
  try {
    // Someone who had left everything comes back to alerts only, not to the daily email.
    if (watch) await prisma.subscriber.updateMany({ where: { confirmToken: token, unsubscribedAt: { not: null } }, data: { newsletter: false } });
    const { count } = await prisma.subscriber.updateMany({
      where: { confirmToken: token },
      data: { confirmedAt: new Date(), unsubscribedAt: null, ...(newsletter ? { newsletter: true } : {}) },
    });
    found = count > 0;
    if (found && watch) {
      const sub = await prisma.subscriber.findUnique({ where: { confirmToken: token }, select: { id: true, email: true } });
      const res = await dayRoom('productWatch') ? await saveWatch(prisma as never, { subscriberId: sub.id }, watch) : null;
      if (!res?.ok) problem = res?.error === 'too many watches' ? 'full' : 'failed';
      else if (formData.get('remember') === '1') await rememberForAlerts({ email: sub.email, confirmToken: token });
    }
  } catch (error) {
    Sentry.captureException(error);
    if (watch) problem = 'failed';
  }
  if (problem) redirect(`${back}&problem=${problem}`);
  redirect(found ? `${back}&done=1` : back);
}

export async function unsubscribe(formData: FormData) {
  const token = mailToken(formData.get('token'));
  if (!token) redirect('/subscribe/unsubscribe');
  let found = false;
  try {
    const { count } = await prisma.subscriber.updateMany({
      where: { unsubToken: token },
      data: { unsubscribedAt: new Date() },
    });
    found = count > 0;
    if (found) await forgetForAlerts();
  } catch (error) {
    Sentry.captureException(error);
  }
  if (!found) redirect(`/subscribe/unsubscribe?token=${encodeURIComponent(token)}`);
  redirect(`/subscribe/unsubscribe?token=${encodeURIComponent(token)}&done=1`);
}

// «Δεν θέλω άλλο αυτό το email» in the daily email: leaves the newsletter
// only; «Ειδοποίησέ με» product alerts keep coming.
export async function leaveNewsletter(formData: FormData) {
  const token = mailToken(formData.get('token'));
  if (!token) redirect('/subscribe/unsubscribe');
  let found = false;
  try {
    const { count } = await prisma.subscriber.updateMany({ where: { unsubToken: token }, data: { newsletter: false } });
    found = count > 0;
  } catch (error) {
    Sentry.captureException(error);
  }
  if (!found) redirect(`/subscribe/unsubscribe?token=${encodeURIComponent(token)}&list=newsletter`);
  redirect(`/subscribe/unsubscribe?token=${encodeURIComponent(token)}&list=newsletter&done=1`);
}
