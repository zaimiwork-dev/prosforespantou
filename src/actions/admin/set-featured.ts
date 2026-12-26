'use server';

import { z } from 'zod';
import prisma from '@/lib/prisma';
import { requireAdmin } from '@/lib/session';
import { revalidateTag } from 'next/cache';
import * as Sentry from '@sentry/nextjs';

const inputSchema = z.object({
  discountId: z.string().uuid(),
  featured: z.boolean(),
  durationDays: z.number().int().min(1).max(60).optional(),
  label: z.string().max(40).optional(),
});

export async function setFeatured(input: unknown) {
  return await Sentry.withServerActionInstrumentation('setFeatured', { recordResponse: true }, async () => {
    try {
      await requireAdmin();

      const parsed = inputSchema.safeParse(input);
      if (!parsed.success) return { success: false, error: parsed.error.issues[0]?.message || 'Invalid input' };

      const { discountId, featured, durationDays = 7, label } = parsed.data;

      const featuredUntil = featured
        ? new Date(Date.now() + durationDays * 24 * 60 * 60 * 1000)
        : null;

      // Raw SQL: Prisma's update() would also move updated_at, which means «the
      // store still had this offer» (scripts/lib/update-offers.mjs).
      const found = await prisma.$executeRaw`
        UPDATE discounts
        SET is_featured = ${featured}, featured_until = ${featuredUntil?.toISOString() ?? null}::text::timestamp, featured_label = ${featured ? (label ?? null) : null}
        WHERE id = ${discountId}::uuid`;
      if (!found) return { success: false, error: 'Offer not found' };

      revalidateTag(`offer:${discountId}`, 'max');
      revalidateTag('deals:default', 'max');
      return { success: true, featuredUntil };
    } catch (error) {
      Sentry.captureException(error);
      console.error('setFeatured failed:', error);
      return { success: false, error: 'Internal server error' };
    }
  });
}
