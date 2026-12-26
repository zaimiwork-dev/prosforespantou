
import prisma from "@/lib/prisma";
import { ACTIVE_SUPERMARKETS } from "@/lib/constants";
import { activePublicDealWhere } from "@/lib/public-deal-filters";

// Made again once a day. Without this line Next makes the file only when the
// site is published, and a week later most of its offers have ended (2026-12-24).
export const revalidate = 86400;

// No changefreq/priority: search engines ignore them, and for 18,000 offers
// they were a third of a 3.5 MB file.
export default async function sitemap() {
  const baseUrl = process.env.NEXT_PUBLIC_SITE_URL || "https://prosforespantou.gr";
  const now = new Date();
  const offers = await prisma.discount.findMany({
    where: activePublicDealWhere(now),
    select: { id: true, updatedAt: true },
  });

  return [
    { url: baseUrl, lastModified: now },
    { url: `${baseUrl}/deals`, lastModified: now },
    { url: `${baseUrl}/catalog`, lastModified: now },
    ...ACTIVE_SUPERMARKETS.map((sm) => ({ url: `${baseUrl}/supermarket/${sm.id}`, lastModified: now })),
    ...offers.map((offer) => ({ url: `${baseUrl}/offer/${offer.id}`, lastModified: offer.updatedAt })),
  ];
}
