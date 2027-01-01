'use server';

import { z } from 'zod';
import prisma from '@/lib/prisma';
import { requireAdmin } from '@/lib/session';
import { revalidateTag } from 'next/cache';
import * as Sentry from "@sentry/nextjs";
import { SUPERMARKETS } from '@/lib/constants';
import { dayEnd, dayStart } from '@/lib/validations/discount-input';
import { athensToday } from '../../scripts/lib/athens-dates.mjs';
import { pruneExpiredDatelessLeaflets } from '@/lib/leaflet-prune';

// z.url() also takes «javascript:…», and the address becomes a link on the page.
const webAddress = z.string().url().regex(/^https?:\/\//i);

const leafletSchema = z.object({
  supermarket: z.string().min(1),
  title: z.string().optional(),
  validFrom: z.string().optional(),
  validUntil: z.string().optional(),
  pdfUrl: webAddress.optional(),
  pageImages: z.array(webAddress).optional(),
  autoDeleteDays: z.number().int().positive().nullable().optional(),
});

// The dateless-leaflet prune used to be exported from here — every export of a
// 'use server' file is a public endpoint, and this one had no admin check. It
// now lives in lib/leaflet-prune and runs nightly (scripts/prune-leaflets.mjs)
// and inside listLeaflets below, after requireAdmin().

export async function createLeaflet(input) {
  return await Sentry.withServerActionInstrumentation('createLeaflet', { recordResponse: true }, async () => {
    try {
      await requireAdmin();

      const parsed = leafletSchema.safeParse(input);
      if (!parsed.success) {
        return { success: false, error: parsed.error.issues[0]?.message || 'Invalid input' };
      }

      const { supermarket, title, validFrom, validUntil, pdfUrl, pageImages, autoDeleteDays } = parsed.data;

      const smDef = SUPERMARKETS.find((s) => s.id === supermarket);
      const storeName = smDef?.name ?? supermarket;

      const store = await prisma.store.upsert({
        where: { name: storeName },
        update: {},
        create: { name: storeName },
      });

      const leaflet = await prisma.leaflet.create({
        data: {
          title,
          validFrom: validFrom ? dayStart(validFrom) : null,
          validUntil: validUntil ? dayEnd(validUntil) : null,
          pdfUrl,
          pageImages: pageImages ?? [],
          autoDeleteDays: validFrom ? null : (autoDeleteDays ?? null),
          storeId: store.id
        }
      });

      revalidateTag('leaflets', 'max');
      return { success: true, id: leaflet.id };
    } catch (error) {
      Sentry.captureException(error);
      console.error('createLeaflet failed:', error);
      return { success: false, error: 'Internal server error' };
    }
  });
}

export async function listLeaflets() {
  return await Sentry.withServerActionInstrumentation('listLeaflets', { recordResponse: true }, async () => {
    try {
      await requireAdmin();
      await pruneExpiredDatelessLeaflets(prisma);
      const leaflets = await prisma.leaflet.findMany({
        orderBy: { createdAt: 'desc' },
        include: { store: { select: { name: true } } },
        take: 100,
      });
      return {
        success: true,
        leaflets: leaflets.map((l) => ({
          id: l.id,
          title: l.title,
          storeName: l.store?.name ?? '',
          // The day in Greece: midnight there is still the day before in London.
          validFrom: l.validFrom ? athensToday(l.validFrom) : null,
          validUntil: l.validUntil ? athensToday(l.validUntil) : null,
          pdfUrl: l.pdfUrl,
          createdAt: l.createdAt.toISOString(),
          autoDeleteDays: l.autoDeleteDays,
        })),
      };
    } catch (error) {
      Sentry.captureException(error);
      return { success: false, error: 'Internal server error', leaflets: [] };
    }
  });
}

export async function deleteLeaflet(id) {
  return await Sentry.withServerActionInstrumentation('deleteLeaflet', { recordResponse: true }, async () => {
    try {
      await requireAdmin();
      await prisma.leaflet.delete({ where: { id } });
      revalidateTag('leaflets', 'max');
      return { success: true };
    } catch (error) {
      Sentry.captureException(error);
      return { success: false, error: 'Internal server error' };
    }
  });
}
