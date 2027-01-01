'use server';

import { z } from 'zod';
import prisma from '@/lib/prisma';
import { requireAdmin } from '@/lib/session';
import { revalidateTag } from 'next/cache';
import { after } from 'next/server';
import { discountInputSchema } from '@/lib/validations/discount-input';
import * as Sentry from "@sentry/nextjs";
import { sendAlertEmail } from '@/lib/email';
import { estimateHotScore } from '@/lib/hotness';
import { displayedSaving } from '@/lib/displayed-saving';
import { alertMatchesDiscount } from '@/lib/alert-match';

const SM_MAPPING: Record<string, string> = {
  ab: 'AB Vassilopoulos',
  lidl: 'Lidl',
  sklavenitis: 'Σκλαβενίτης',
  mymarket: 'My Market',
  masoutis: 'Μασούτης',
  bazaar: 'Bazaar',
  kritikos: 'Κρητικός',
  marketin: 'Market In',
  discountmarkt: 'Discount Markt',
  galaxias: 'Γαλαξίας',
};

async function fireAlertsFor(discount: any) {
  const alerts = await prisma.alert.findMany({
    where: {
      isActive: true,
      subscriber: {
        confirmedAt: { not: null },
        unsubscribedAt: null
      }
    },
    include: { subscriber: true },
  });

  // Shared predicate (lib/alert-match) so this admin path and the scraped
  // ingest pipeline match identically; the 6h cooldown is stateful, kept here.
  const now = Date.now();
  const matched = alerts.filter((a) => {
    if (!alertMatchesDiscount(a, discount)) return false;
    if (a.lastTriggeredAt && now - a.lastTriggeredAt.getTime() < 6 * 3600000) return false;
    return true;
  });

  const baseUrl = process.env.NEXT_PUBLIC_BASE_URL || 'https://prosforespantou.gr';
  const supermarketName = SM_MAPPING[discount.supermarket] || discount.supermarket;

  for (const a of matched) {
    // Mark triggered first to enforce the 6h cooldown even if email send fails.
    await prisma.alert.update({
      where: { id: a.id },
      data: { lastTriggeredAt: new Date() },
    });

    // Never throws: a failed email is reported by lib/email.
    await sendAlertEmail({
      email: a.subscriber.email,
      unsubToken: a.subscriber.unsubToken,
      keyword: a.keyword,
      productName: discount.productName,
      supermarketName,
      discountedPrice: Number(discount.discountedPrice),
      originalPrice: discount.originalPrice != null ? Number(discount.originalPrice) : null,
      discountPercent: discount.discountPercent != null ? Number(discount.discountPercent) : null,
      offerUrl: `${baseUrl}/offer/${discount.id}`,
    });
  }
}

export async function createDiscount(input: unknown) {
  return await Sentry.withServerActionInstrumentation('createDiscount', { recordResponse: true }, async () => {
    try {
      await requireAdmin();

      const parsed = discountInputSchema.safeParse(input);
      if (!parsed.success) {
        return { success: false, error: parsed.error.issues[0]?.message || 'Invalid input' };
      }

      const data = parsed.data;
      const storeName = SM_MAPPING[data.supermarket];
      if (!storeName) {
        return { success: false, error: 'Unknown supermarket' };
      }

      const store = await prisma.store.upsert({
        where: { name: storeName },
        update: {},
        create: { name: storeName },
      });

      const rawInput = input as { valid_from?: string | null; valid_until?: string | null };
      const datesMissing = !rawInput.valid_from && !rawInput.valid_until;

      let leafletId: string | null = null;
      let validFrom = data.validFrom;
      let validUntil = data.validUntil;

      if (datesMissing) {
        const now = new Date();
        const activeLeaflet = await prisma.leaflet.findFirst({
          where: {
            storeId: store.id,
            OR: [{ validUntil: null }, { validUntil: { gt: now } }],
          },
          orderBy: { createdAt: 'desc' },
        });
        if (activeLeaflet) {
          leafletId = activeLeaflet.id;
          if (activeLeaflet.validFrom) validFrom = activeLeaflet.validFrom;
          if (activeLeaflet.validUntil) validUntil = activeLeaflet.validUntil;
        }
      }

      const created = await prisma.discount.create({
        data: {
          storeId: store.id,
          supermarket: data.supermarket,
          // Its own source: as 'web' (the default) the store's next import
          // ended it the same night, not having seen it on the store's site.
          source: 'manual',
          productName: data.productName,
          category: data.category,
          originalPrice: data.originalPrice,
          discountedPrice: data.discountedPrice,
          discountPercent: data.discountPercent,
          description: data.description,
          validFrom,
          validUntil,
          // Real dates: the admin typed them, or an active leaflet's window was
          // adopted. Only the pure schema-default fallback counts as fabricated.
          datesFromSource: !datesMissing || leafletId != null,
          leafletId,
          imageUrl: data.imageUrl,
          isActive: data.isActive,
          isFeatured: data.isFeatured,
          featuredUntil: data.featuredUntil,
          featuredLabel: data.featuredLabel,
          hotScore: estimateHotScore({
            productName: data.productName,
            description: data.description,
            category: data.category,
            saving: displayedSaving(data),
            createdAt: new Date(),
          }),
        },
      });

      // after(): a promise nobody waits for is cut off when the answer is sent.
      after(() => fireAlertsFor(created).catch((error) => { Sentry.captureException(error); }));

      revalidateTag('deals:default', 'max');
      return { success: true, id: created.id };
    } catch (error) {
      Sentry.captureException(error);
      console.error('createDiscount failed:', error);
      return { success: false, error: 'Internal server error' };
    }
  });
}
