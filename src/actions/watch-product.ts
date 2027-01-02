'use server';

// «Ειδοποίησέ με» on the website (owner 2026-11-23): email alerts on any
// product — when it goes on offer anywhere, gets cheaper, or reaches the
// person's price. Anybody can type any address, so every alert is confirmed from
// the inbox, also for an address we know: nothing is saved here, the link carries
// the question (lib/watch-link) and the click saves it (actions/subscribe
// confirmSubscription). The answer is the same whoever owns the address.
// Without an address: the one this browser was allowed to remember after such a
// click (lib/alert-memory); then the alert is saved at once.
import prisma from '@/lib/prisma';
import * as Sentry from '@sentry/nextjs';
import { headers } from 'next/headers';
import { z } from 'zod';
import { checkRateLimit } from '@/lib/rate-limit';
import { dayRoom } from '@/lib/day-room';
import { sendWatchConfirmEmail } from '@/lib/email';
import { formMailRoom, NO_MORE_MAIL } from '@/lib/form-mail';
import { loadItemPrices } from '@/lib/list-prices';
import { forgetForAlerts, rememberedPerson } from '@/lib/alert-memory';
import { saveWatch } from '@/lib/product-watches';

// Either an offer (offer pages) or a store item (chain + its code — catalogue
// items that are not on offer, owner 2026-12-02). Plain optional fields: the
// non-strict TS build cannot narrow a Zod union.
const Input = z.object({
  email: z.string().email().max(254).optional(),
  offerId: z.string().uuid().optional(),
  chain: z.string().regex(/^[a-z]{2,20}$/).optional(),
  code: z.string().min(1).max(64).optional(),
  onOffer: z.boolean(),
  onDrop: z.boolean(),
  targetPrice: z.number().positive().max(10000).nullable(),
  // Honeypot: a hidden field only bots fill in.
  website: z.string().max(254).optional(),
});

export async function watchProductByEmail(input: unknown) {
  return await Sentry.withServerActionInstrumentation('watchProductByEmail', { recordResponse: false }, async () => {
    const ip = (await headers()).get('x-forwarded-for') || 'unknown';
    if (!checkRateLimit(`watch-email:${ip}`, 10, 60_000)) {
      return { success: false, error: 'Πολλές προσπάθειες. Δοκίμασε σε λίγο.' };
    }
    const parsed = Input.safeParse(input);
    if (!parsed.success) return { success: false, error: 'Έλεγξε το email και την τιμή.' };
    const d = parsed.data;
    if (d.website && d.website.trim()) return { success: true };
    if (!d.onOffer && !d.onDrop && d.targetPrice == null) return { success: false, error: 'Διάλεξε τουλάχιστον ένα.' };
    try {
      let target = d.chain && d.code ? { chain: d.chain, code: d.code } : null;
      if (d.offerId) {
        const offer = await prisma.discount.findUnique({ where: { id: d.offerId }, select: { supermarket: true, chainItemcode: true } });
        target = offer?.chainItemcode && offer.supermarket ? { chain: offer.supermarket, code: offer.chainItemcode } : null;
      }
      const choices = { onOffer: d.onOffer, onDrop: d.onDrop, targetPrice: d.targetPrice ?? null };
      if (!d.email) {
        const person = await rememberedPerson();
        if (!person) {
          await forgetForAlerts();
          return { success: false, askEmail: true, error: 'Γράψε ξανά το email σου.' };
        }
        if (!target) return { success: false, error: 'Δεν βρέθηκε το προϊόν.' };
        if (!await dayRoom('productWatch')) return { success: false, error: 'Πολλές προσπάθειες. Δοκίμασε σε λίγο.' };
        const res = await saveWatch(prisma as never, { subscriberId: person.id }, { ...target, ...choices });
        if (res.ok) return { success: true, saved: true };
        return { success: false, error: res.error === 'too many watches'
          ? 'Έχεις φτάσει το όριο των ειδοποιήσεων. Αφαίρεσε κάποια και δοκίμασε ξανά.'
          : 'Δεν βρέθηκε το προϊόν.' };
      }
      const item = target && (await loadItemPrices(prisma as never, [target]))[`${target.chain}#${target.code}`];
      if (!item) return { success: false, error: 'Δεν βρέθηκε το προϊόν.' };

      const email = d.email.toLowerCase().trim();
      if (!await formMailRoom(email)) return { success: false, error: NO_MORE_MAIL };
      const known = await prisma.subscriber.findUnique({ where: { email } });
      if (!known && !await dayRoom('subscriber')) return { success: false, error: NO_MORE_MAIL };
      const sub = known ?? await prisma.subscriber.create({ data: { email, source: 'product_watch', preferredStores: [] } });
      const sent = await sendWatchConfirmEmail({
        to: sub.email, confirmToken: sub.confirmToken, unsubToken: sub.unsubToken, productName: item.name,
        watch: { ...target, ...choices },
      });
      return sent.ok ? { success: true } : { success: false, error: 'Το email δεν στάλθηκε. Δοκίμασε ξανά.' };
    } catch (error) {
      Sentry.captureException(error);
      return { success: false, error: 'Κάτι πήγε στραβά. Δοκίμασε ξανά.' };
    }
  });
}

/** «Άλλο email»: this browser forgets the address it remembered. */
export async function forgetAlertEmail() {
  return await Sentry.withServerActionInstrumentation('forgetAlertEmail', { recordResponse: false }, async () => {
    try {
      await forgetForAlerts();
      return { success: true };
    } catch (error) {
      Sentry.captureException(error);
      return { success: false, error: 'Κάτι πήγε στραβά. Δοκίμασε ξανά.' };
    }
  });
}
