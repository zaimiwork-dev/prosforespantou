'use server';

import { z } from 'zod';
import prisma from '@/lib/prisma';
import { requireAdmin } from '@/lib/session';
import { claimOffers } from '@/lib/claim-offers';
import { revalidateTag } from 'next/cache';
import * as Sentry from '@sentry/nextjs';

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

const inputSchema = z.object({
  pendingMatchId: z.string().uuid(),
  category: z.string().min(1).max(100),
});

export async function createSkuFromPending(input: unknown) {
  return await Sentry.withServerActionInstrumentation('createSkuFromPending', { recordResponse: true }, async () => {
    try {
      await requireAdmin();

      const parsed = inputSchema.safeParse(input);
      if (!parsed.success) return { success: false, error: parsed.error.issues[0]?.message || 'Invalid input' };

      const { pendingMatchId, category } = parsed.data;

      const pending = await prisma.pendingMatch.findUnique({ where: { id: pendingMatchId } });
      if (!pending) return { success: false, error: 'Pending match not found' };
      if (!pending.imageUrl) return { success: false, error: 'No image on pending match — cannot create SKU' };

      const storeName = SM_MAPPING[pending.supermarket];
      if (!storeName) return { success: false, error: 'Unknown supermarket' };

      const store = await prisma.store.upsert({
        where: { name: storeName },
        update: {},
        create: { name: storeName },
      });

      const newProduct = await prisma.product.create({
        data: {
          name: pending.rawName,
          description: pending.rawName,
          imageUrl: pending.imageUrl,
          supermarket: pending.supermarket,
          storeId: store.id,
        },
      });

      // The offer is already on screen without a product: it gets the new one.
      await claimOffers(prisma, {
        chain: pending.supermarket, rawName: pending.rawName, productId: newProduct.id, category, source: 'owner',
      });

      await prisma.pendingMatch.delete({ where: { id: pendingMatchId } });

      revalidateTag('deals:default', 'max');
      return { success: true, productId: newProduct.id };
    } catch (error) {
      Sentry.captureException(error);
      console.error('createSkuFromPending failed:', error);
      return { success: false, error: 'Internal server error' };
    }
  });
}
