'use server';

import { z } from 'zod';
import prisma from '@/lib/prisma';
import { requireAdmin } from '@/lib/session';
import { claimOffers } from '@/lib/claim-offers';
import { revalidateTag } from 'next/cache';
import * as Sentry from '@sentry/nextjs';

const inputSchema = z.object({
  supermarket: z.string().min(1).max(32),
  // Confidence is on a 0–100 scale in PendingMatch.aiConfidence.
  minConfidence: z.number().int().min(0).max(100),
  maxRows: z.number().int().positive().max(10_000).optional(),
});

export async function bulkApprovePendingMatches(input: unknown) {
  return await Sentry.withServerActionInstrumentation(
    'bulkApprovePendingMatches',
    { recordResponse: true },
    async () => {
      try {
        await requireAdmin();

        const parsed = inputSchema.safeParse(input);
        if (!parsed.success) {
          return { success: false as const, error: parsed.error.issues[0]?.message || 'Invalid input' };
        }

        const { supermarket, minConfidence, maxRows = 2000 } = parsed.data;

        const candidates = await prisma.pendingMatch.findMany({
          where: {
            supermarket,
            suggestedProductId: { not: null },
            aiConfidence: { gte: minConfidence },
          },
          take: maxRows,
        });

        if (candidates.length === 0) {
          return { success: true as const, approved: 0, skipped: 0, remaining: await prisma.pendingMatch.count({ where: { supermarket } }) };
        }

        let approved = 0;
        let skipped = 0;

        // The same step as the single approve. No category: the bulk default must
        // not replace the one the store's own aisle gave.
        for (const pending of candidates) {
          if (!pending.suggestedProductId) { skipped++; continue; }
          try {
            await claimOffers(prisma, {
              chain: pending.supermarket, rawName: pending.rawName, productId: pending.suggestedProductId, source: 'owner',
            });
            await prisma.pendingMatch.delete({ where: { id: pending.id } });
            approved++;
          } catch (err) {
            console.error('bulkApprovePendingMatches: per-row failure', pending.id, err);
            skipped++;
          }
        }

        if (approved > 0) revalidateTag('deals:default', 'max');

        const remaining = await prisma.pendingMatch.count({ where: { supermarket } });
        return { success: true as const, approved, skipped, remaining };
      } catch (error) {
        Sentry.captureException(error);
        console.error('bulkApprovePendingMatches failed:', error);
        return { success: false as const, error: 'Internal server error' };
      }
    }
  );
}
