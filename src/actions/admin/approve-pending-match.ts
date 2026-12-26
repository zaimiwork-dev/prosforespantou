'use server';

import { z } from 'zod';
import prisma from '@/lib/prisma';
import { requireAdmin } from '@/lib/session';
import { claimOffers } from '@/lib/claim-offers';
import { revalidateTag } from 'next/cache';
import * as Sentry from '@sentry/nextjs';

const inputSchema = z.object({
  pendingMatchId: z.string().uuid(),
  productId: z.string().uuid(),
  category: z.string().min(1).max(100),
});

// The offer is already on screen without a product; approving gives it one.
// `claimed: 0` = the store no longer has the offer, only the name is remembered.
export async function approvePendingMatch(input: unknown) {
  return await Sentry.withServerActionInstrumentation('approvePendingMatch', { recordResponse: true }, async () => {
    try {
      await requireAdmin();

      const parsed = inputSchema.safeParse(input);
      if (!parsed.success) {
        return { success: false, error: parsed.error.issues[0]?.message || 'Invalid input' };
      }

      const { pendingMatchId, productId, category } = parsed.data;

      const pending = await prisma.pendingMatch.findUnique({ where: { id: pendingMatchId } });
      if (!pending) return { success: false, error: 'Pending match not found' };

      const claimed = await claimOffers(prisma, {
        chain: pending.supermarket, rawName: pending.rawName, productId, category, source: 'owner',
      });
      await prisma.pendingMatch.delete({ where: { id: pendingMatchId } });

      if (claimed > 0) revalidateTag('deals:default', 'max');
      return { success: true, claimed };
    } catch (error) {
      Sentry.captureException(error);
      console.error('approvePendingMatch failed:', error);
      return { success: false, error: 'Internal server error' };
    }
  });
}
