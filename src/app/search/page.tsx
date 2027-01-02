import { searchDealsFaceted } from "@/actions/search-deals";
import { getCatalogProducts } from "@/actions/get-catalog-products";
import { SearchPage } from "@/components/SearchPage";
import { dedupeDeals } from "@/lib/dedupe-deals";

export async function generateMetadata({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const { q = "" } = await searchParams;
  return {
    title: q.trim() ? `"${q}" — Αναζήτηση` : "Αναζήτηση προσφορών",
    // One page per word anybody types: not for the search engines.
    robots: { index: false, follow: true },
  };
}

export default async function SearchRoute({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const { q = "" } = await searchParams;
  const query = q.trim();

  // Offers first (the product), full-catalog matches as a secondary section:
  // products currently NOT on offer, shown with their last-known shelf price.
  const [{ rows: rawDeals, total }, catalog] = query.length >= 2
    ? await Promise.all([
        searchDealsFaceted(query),
        getCatalogProducts({ search: query, mode: "catalog", limit: 12 }),
      ])
    : [{ rows: [], total: 0 } as Pick<Awaited<ReturnType<typeof searchDealsFaceted>>, "rows" | "total">, { products: [], total: 0 } as Awaited<ReturnType<typeof getCatalogProducts>>];
  // Not read is not «Δεν βρέθηκαν προϊόντα»: the error page, with its «Δοκιμή ξανά».
  if (catalog.failed && rawDeals.length === 0) throw new Error("Catalogue unavailable");

  const deals = dedupeDeals(rawDeals).map((d) => ({
    ...d,
    validFrom: d.validFrom?.toISOString?.() ?? d.validFrom,
    validUntil: d.validUntil?.toISOString?.() ?? d.validUntil,
    createdAt: d.createdAt?.toISOString?.() ?? d.createdAt,
    updatedAt: d.updatedAt?.toISOString?.() ?? d.updatedAt,
  }));

  // Products whose match already surfaced as a deal add nothing here; keep the
  // section to catalog-only items so the two lists never show duplicates.
  const catalogProducts = catalog.products.filter((p) => !p.offer);

  // key: another search starts clean (the box kept the old word after a starter or Back).
  return <SearchPage key={query} query={query} deals={deals} more={total > rawDeals.length} catalogProducts={catalogProducts} />;
}
