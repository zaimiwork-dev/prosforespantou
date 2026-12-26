import prisma from "@/lib/prisma";
import { notFound } from "next/navigation";
import OfferClientContent from "./OfferClientContent";
import { getPriceComparison } from "@/actions/get-price-comparison";
import { getOfferPriceTimeline } from "@/actions/get-price-timeline";
import { getSimilarOffers } from "@/actions/get-similar-offers";
import { cache } from 'react';
import { SUPERMARKETS } from "@/lib/constants";
import { nameWithNote } from "@/lib/sticker";
import { isEnded } from "@/lib/expiry-label";
import { LIST_COLUMNS } from "@/lib/api/deal-card";
import { offerDescription, offerJsonLd, scriptJson } from "./offer-seo";

// One primary-key read per request (React cache shares it between metadata and
// the page). Not unstable_cache: that is stale-while-revalidate, and the first
// visitor after a quiet spell got the old price — 6,59 € «ελέγχθηκε 23/11» for
// an Ariel that had been 9,98 € since that morning (tester, 2026-12-02).
const getCachedOffer = cache((id) =>
  prisma.discount.findUnique({
    where: { id },
    // All of it goes to the phone as text: only what the page shows.
    select: { ...LIST_COLUMNS, isActive: true, store: { select: { name: true } } }
  })
);

/**
 * Generates dynamic SEO metadata for the offer.
 * This ensures rich previews on Facebook, Viber, and WhatsApp.
 */
export async function generateMetadata({ params }) {
  const { id } = await params;
  
  const offer = await getCachedOffer(id);

  if (!offer) return { title: "Προσφορά μη διαθέσιμη" };

  const storeName = offer.store?.name || "Σούπερ Μάρκετ";
  const title = nameWithNote(offer.productName, offer.description);
  const description = offerDescription(offer, storeName);

  return {
    title,
    description,
    // An ended offer keeps its page (shared links, the list) but leaves the results.
    robots: isEnded(offer) ? { index: false, follow: true } : undefined,
    alternates: {
      canonical: `/offer/${id}`,
    },
    openGraph: {
      title,
      description,
      images: offer.imageUrl ? [offer.imageUrl] : [],
      type: "website",
      locale: "el_GR",
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
      images: offer.imageUrl ? [offer.imageUrl] : [],
    },
  };
}

export default async function OfferPage({ params }) {
  const { id } = await params;

  const offer = await getCachedOffer(id);

  if (!offer) notFound();

  const toIso = (v) => (v instanceof Date ? v.toISOString() : v);
  const serializedOffer = {
    ...offer,
    validFrom: toIso(offer.validFrom),
    validUntil: toIso(offer.validUntil),
    createdAt: toIso(offer.createdAt),
    updatedAt: toIso(offer.updatedAt),
  };

  // The same per-SKU, checked timeline the app shows (lib/price-timeline):
  // this item's own history at this chain, never two SKUs mixed (2026-11-22).
  const [comparison, timeline, similar] = await Promise.all([
    getPriceComparison(id),
    getOfferPriceTimeline(id),
    getSimilarOffers(id),
  ]);

  const baseUrl = process.env.NEXT_PUBLIC_SITE_URL || "https://prosforespantou.gr";
  const supermarketName = SUPERMARKETS.find(s => s.id === offer.supermarket)?.name || "Σούπερ Μάρκετ";

  const jsonLd = offerJsonLd(offer, offer.store?.name || supermarketName, `${baseUrl}/offer/${offer.id}`);

  return (
    <>
      {jsonLd && <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: scriptJson(jsonLd) }} />}
      <OfferClientContent offer={serializedOffer} comparison={comparison} timeline={timeline} similar={similar} />
    </>
  );
}
