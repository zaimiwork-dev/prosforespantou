'use server';

// Admin «Αναφορές»: what shoppers reported from the app's «Λάθος τιμή ή
// στοιχείο; Πες μας» (api/v1/reports, owner 2026-12-02).
import { z } from 'zod';
import prisma from '@/lib/prisma';
import { requireAdmin } from '@/lib/session';
import * as Sentry from '@sentry/nextjs';

const ListInput = z.object({ open: z.boolean().optional().default(true) });

export async function listPriceReports(input: unknown = {}) {
  return await Sentry.withServerActionInstrumentation('listPriceReports', { recordResponse: false }, async () => {
    try {
      await requireAdmin();
      const parsed = ListInput.safeParse(input ?? {});
      if (!parsed.success) return { success: false as const, error: 'Invalid input' };
      const where = parsed.data.open ? { resolvedAt: null } : {};
      const [rows, open] = await Promise.all([
        prisma.priceReport.findMany({ where, orderBy: { createdAt: 'desc' }, take: 200 }),
        prisma.priceReport.count({ where: { resolvedAt: null } }),
      ]);
      return {
        success: true as const,
        open,
        reports: rows.map((r) => ({ ...r, createdAt: r.createdAt.toISOString(), resolvedAt: r.resolvedAt?.toISOString() ?? null })),
      };
    } catch (error) {
      Sentry.captureException(error);
      return { success: false as const, error: 'Internal server error' };
    }
  });
}

const ResolveInput = z.object({ id: z.string().uuid(), resolved: z.boolean() });

export async function resolvePriceReport(input: unknown) {
  return await Sentry.withServerActionInstrumentation('resolvePriceReport', { recordResponse: true }, async () => {
    try {
      await requireAdmin();
      const parsed = ResolveInput.safeParse(input);
      if (!parsed.success) return { success: false, error: 'Invalid input' };
      await prisma.priceReport.update({
        where: { id: parsed.data.id },
        data: { resolvedAt: parsed.data.resolved ? new Date() : null },
      });
      return { success: true };
    } catch (error) {
      Sentry.captureException(error);
      return { success: false, error: 'Internal server error' };
    }
  });
}
