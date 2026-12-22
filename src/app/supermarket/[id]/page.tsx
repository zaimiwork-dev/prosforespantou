import { notFound } from "next/navigation";
import Link from "next/link";
import prisma from "@/lib/prisma";
import { SUPERMARKETS } from "@/lib/constants";
import SupermarketClient from "@/components/SupermarketClient";
import { isExpiredDatelessLeaflet } from "@/lib/leaflet-prune";
import { getStorePage } from "@/lib/store-page";

export const dynamic = 'force-dynamic';

export async function generateMetadata({ params }) {
  const { id } = await params;
  const sm = SUPERMARKETS.find((s) => s.id === id);
  if (!sm) return { title: "Supermarket" };
  return {
    title: `Προσφορές ${sm.name}`,
    description: `Δες όλες τις ενεργές προσφορές του ${sm.name} σε ένα μέρος.`,
    alternates: {
      canonical: `/supermarket/${id}`,
    },
  };
}

export default async function SupermarketPage({ params }) {
  const { id } = await params;
  const sm = SUPERMARKETS.find((s) => s.id === id);
  if (!sm) notFound();

  // No write on a page view: expired dateless leaflets are hidden here and
  // deleted by the nightly prune (lib/leaflet-prune).
  const now = new Date();
  const [page, leafletCandidates] = await Promise.all([
    getStorePage(id, now),
    prisma.leaflet.findMany({
      where: {
        store: { name: sm.name },
        OR: [{ validUntil: null }, { validUntil: { gt: now } }],
      },
      orderBy: { validFrom: "desc" },
      take: 5,
    }),
  ]);
  const leaflet = leafletCandidates.find((l) => !isExpiredDatelessLeaflet(l, now.getTime())) ?? null;

  const serializedLeaflet = leaflet
    ? {
        id: leaflet.id,
        title: leaflet.title,
        pdfUrl: leaflet.pdfUrl,
        validFrom: leaflet.validFrom?.toISOString?.() ?? null,
        validUntil: leaflet.validUntil?.toISOString?.() ?? null,
      }
    : null;

  return (
    <SupermarketClient
      sm={sm}
      initialDeals={page.offers}
      totalCount={page.total}
      catalogCount={page.catalogCount}
      categoryTree={page.categoryTree}
      leaflet={serializedLeaflet}
    />
  );
}
