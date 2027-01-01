// GET /api/v1/barcodes/:code — the app's scanner (2026-12-24): the product whose
// pack carries this number, with every price we can prove today, the same rows as
// its own page (lib/barcode-scan). `items` is empty for a barcode we do not hold;
// it holds more than one only when stores disagree about what the number is.
// The number is digits only: 8, 12, 13 or 14 of them.
import * as Sentry from '@sentry/nextjs';
import { z } from 'zod';
import prisma from '@/lib/prisma';
import { findScanned } from '@/lib/barcode-scan';
import { resolveImage } from '@/lib/api/deal-card';
import { ok, fail, rateLimited, timed } from '@/lib/api/respond';
import { properWords } from '@/lib/proper-words';

const Params = z.object({ code: z.string().regex(/^(\d{8}|\d{12,14})$/) });

export async function GET(req: Request, ctx: { params: Promise<{ code: string }> }) {
  const parsed = Params.safeParse(await ctx.params);
  if (!parsed.success) return fail(400, 'invalid barcode');
  if (rateLimited(req, 'barcodes')) return fail(429, 'too many requests');
  const { code } = parsed.data;
  try {
    const t0 = performance.now();
    const found = await findScanned(prisma as never, code);
    return timed(ok({
      code,
      // Photo made absolute: the app has no origin to resolve a site path against.
      items: found.map((f) => ({ ...f.item, name: properWords(f.item.name), imageUrl: resolveImage({ imageUrl: f.item.imageUrl }), prices: f.prices })),
    }), { db: performance.now() - t0 });
  } catch (error) {
    Sentry.captureException(error);
    console.error('[api/v1] barcode unavailable:', error);
    return fail(500, 'barcode unavailable');
  }
}
