// POST /api/v1/reports — «Λάθος τιμή ή στοιχείο; Πες μας» from the app's
// product pages (owner 2026-12-02). Stored for the admin panel's «Αναφορές»
// tab (actions/admin/price-reports). Anonymous: no device id, no contact.
// Body: { offerId? | chain+code?, reason, note?, name?, price? }.
import * as Sentry from '@sentry/nextjs';
import { z } from 'zod';
import prisma from '@/lib/prisma';
import { dayRoom } from '@/lib/day-room';
import { ok, fail, rateLimited, preflight, readJson } from '@/lib/api/respond';

export const OPTIONS = preflight;

const Body = z.object({
  offerId: z.string().uuid().optional(),
  chain: z.string().regex(/^[a-z]{2,20}$/).optional(),
  code: z.string().min(1).max(64).optional(),
  reason: z.enum(['price', 'ended', 'details', 'other']),
  note: z.string().trim().max(500).optional(),
  name: z.string().trim().max(200).optional(),
  price: z.number().positive().max(100000).optional(),
}).refine((b) => Boolean(b.offerId) || Boolean(b.chain && b.code), { message: 'offerId or chain+code' });

export async function POST(req: Request) {
  if (rateLimited(req, 'reports', 10)) return fail(429, 'too many reports');
  const parsed = Body.safeParse(await readJson(req));
  if (!parsed.success) return fail(400, 'invalid body');
  const b = parsed.data;
  try {
    let chain = b.chain ?? null;
    let code = b.code ?? null;
    let name = b.name ?? null;
    let price = b.price ?? null;
    if (b.offerId) {
      const offer = await prisma.discount.findUnique({
        where: { id: b.offerId },
        select: { supermarket: true, chainItemcode: true, productName: true, discountedPrice: true },
      });
      if (!offer) return fail(404, 'unknown offer');
      chain = offer.supermarket;
      code = offer.chainItemcode;
      name ??= offer.productName;
      price ??= offer.discountedPrice;
    }
    if (!await dayRoom('priceReport')) return fail(429, 'too many reports');
    await prisma.priceReport.create({
      data: { discountId: b.offerId ?? null, chain, itemCode: code, productName: name, shownPrice: price, reason: b.reason, note: b.note || null, platform: 'app' },
    });
    return ok({ ok: true }, null);
  } catch (error) {
    Sentry.captureException(error);
    return fail(500, 'report not saved');
  }
}
