'use server';

import { z } from 'zod';
import * as Sentry from '@sentry/nextjs';
import prisma from '@/lib/prisma';
import { requireAdmin } from '@/lib/session';

const InputSchema = z.object({
  search: z.string().max(200).default(''),
  supermarket: z.string().max(40).default('all'),
  limit: z.number().int().min(1).max(100).default(50),
  offset: z.number().int().min(0).max(1_000_000).default(0),
});

/**
 * Fetches products from the master catalog with optional filtering. For the
 * admin's library tab, which shows its own message when this throws.
 */
export async function getProducts(input: z.input<typeof InputSchema> = {}) {
  return await Sentry.withServerActionInstrumentation('getProducts', { recordResponse: false }, async () => {
    await requireAdmin();
    const parsed = InputSchema.safeParse(input);
    if (!parsed.success) throw new Error('Invalid input');
    const { search, supermarket, limit, offset } = parsed.data;
    try {
      // Never offer a record folded into its GTIN's Product (scripts/fold-onto-gtin).
      const where: any = { mergedIntoId: null };

      if (supermarket !== "all") {
        where.supermarket = supermarket;
      }

      if (search) {
        where.OR = [
          { name: { contains: search, mode: 'insensitive' } },
          { description: { contains: search, mode: 'insensitive' } },
          { barcode: { contains: search, mode: 'insensitive' } },
        ];
      }

      const [products, total] = await Promise.all([
        prisma.product.findMany({
          where,
          take: limit,
          skip: offset,
          orderBy: { updatedAt: 'desc' },
        }),
        prisma.product.count({ where })
      ]);

      return { products, total };
    } catch (error) {
      Sentry.captureException(error);
      console.error('Error fetching products:', error);
      throw new Error('Failed to fetch products');
    }
  });
}
