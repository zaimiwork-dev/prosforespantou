'use server';

import prisma from '@/lib/prisma';
import * as Sentry from '@sentry/nextjs';
import { sameSize } from '@/lib/packaging';
import { sameNetSize } from '@/lib/pack-info';
import { itemKey } from '@/lib/comparison-verdict';
import { filterComparable } from '@/lib/offer-similarity';
import { cheapestPerChain } from '@/lib/comparison-count';
import { filterByVerdict, loadVerdictLookup, pairKeyOf } from '@/lib/comparison-verdict';
import { linkedItems, loadLinksFor } from '@/lib/item-links';
import { withPublicDealVisibility } from '@/lib/public-deal-filters';
import { onlyItemCodes, ownItemSnapshots, pickShelfRows, seenLatelyWhere, withItemCodes } from '@/lib/shelf-comparison';
import { loadFreshShelfChains } from '@/lib/feed-freshness';

export async function getPriceComparison(discountId: string) {
  return await Sentry.withServerActionInstrumentation(
    'getPriceComparison',
    { recordResponse: true },
    async () => {
      try {
        const source = await prisma.discount.findUnique({
          where: { id: discountId },
          select: {
            id: true,
            productId: true,
            productName: true,
            supermarket: true,
            chainItemcode: true,
            product: { select: { barcode: true } },
          },
        });

        if (!source) return [];

        const productId = source.productId;
        const barcode = source.product?.barcode ?? null;

        // Cross-chain item links (lib/item-links, 2026-11-22): items at other
        // chains confirmed to be this same product (barcode, AI check once per
        // pair of item codes, or the owner), though they sit on another
        // product record because each chain named it differently.
        const links = await loadLinksFor(prisma, [{ chain: source.supermarket, code: source.chainItemcode }]);
        const linked = linkedItems(links, { chain: source.supermarket, code: source.chainItemcode })
          .filter((l) => l.chain !== source.supermarket);

        if (!productId && !barcode && linked.length === 0) return [];

        const matchedProductIds = new Set<string>();
        if (productId) matchedProductIds.add(productId);

        if (barcode) {
          const sameBarcode = await prisma.product.findMany({
            where: { barcode },
            select: { id: true },
          });
          for (const p of sameBarcode) matchedProductIds.add(p.id);
        }

        const now = new Date();
        const live = { isActive: true, validUntil: { gt: now }, NOT: { id: discountId } };
        const [clusterOffers, linkedOffers] = await Promise.all([
          matchedProductIds.size > 0
            ? prisma.discount.findMany({
              where: withPublicDealVisibility({ ...live, productId: { in: [...matchedProductIds] } }),
              include: { store: true, product: true },
              orderBy: { discountedPrice: 'asc' },
            })
            : Promise.resolve([]),
          linked.length > 0
            ? prisma.discount.findMany({
              where: withPublicDealVisibility({ ...live, OR: linked.map((l) => ({ supermarket: l.chain, chainItemcode: l.code })) }),
              include: { store: true, product: true },
              orderBy: { discountedPrice: 'asc' },
            })
            : Promise.resolve([]),
        ]);
        const seen = new Set<string>();
        const others = [...clusterOffers, ...linkedOffers]
          .filter((d) => (seen.has(d.id) ? false : (seen.add(d.id), true)))
          .sort((a, b) => a.discountedPrice - b.discountedPrice);

        // Only OTHER chains, and only like-for-like pack sizes. A row from the
        // shopper's own chain is never a comparison (2026-11-22): its web +
        // leaflet twin adds nothing, and a second SKU there is unverified — an
        // AB «Ψωμί Τοστ Ολικής Άλεσης 720g» at 1,63 € was shown as
        // «ΦΘΗΝΟΤΕΡΑ» on another AB «Ψωμί Τοστ Ολικής Άλεσης 720g» at 1,93 €
        // (AB names carry no brand). A 12-pack sharing a canonical product
        // with single units must not be priced against them either.
        const sizedRows = others.filter((d) =>
          d.supermarket !== source.supermarket && sameSize(source.productName, d.productName));

        // AI verdicts (lib/comparison-verdict, owner decision 2026-11-22): a
        // pair the nightly check judged different or unsure is never shown.
        // Before filterComparable, so a hidden row cannot take its chain's slot.
        // KEEP IN LOCKSTEP with lib/comparison-count comparisonRivals.
        // Keyed by each chain's own item code (its «slot»), so a renamed
        // listing keeps its verdict. A linked offer passes on its own link row.
        const sourceSide = { chain: source.supermarket, code: source.chainItemcode, name: source.productName };
        const sideOf = (d: (typeof sizedRows)[number]) => ({ chain: d.supermarket, code: d.chainItemcode, name: d.productName });
        const verdictOf = await loadVerdictLookup(prisma, sizedRows.map((d) => pairKeyOf(sourceSide, sideOf(d))));
        // Items in the same-item GROUP (lib/item-links) are proven the same
        // product: no name guard, no per-pair verdict requirement — only an
        // explicit «different» on the pair hides one (lockstep with
        // comparisonRivals; owner 2026-12-03: a Quaker at six stores showed one).
        const linkedKeys = new Set(linked.map((l) => `${l.chain}#${l.code}`));
        const isLinked = (d: (typeof sizedRows)[number]) => Boolean(d.supermarket && d.chainItemcode && linkedKeys.has(`${d.supermarket}#${d.chainItemcode}`));
        const trusted = sizedRows.filter((d) => isLinked(d) && verdictOf(pairKeyOf(sourceSide, sideOf(d))) !== 'different');
        const vetted = filterByVerdict(sourceSide, sizedRows.filter((d) => !isLinked(d)), sideOf, verdictOf);

        // Mis-mapped productIds (several chain SKUs on one canonical product)
        // would otherwise render DIFFERENT products as "the same item elsewhere"
        // — see lib/offer-similarity. Guard on actual name similarity.
        const guarded = filterComparable(
          source.productName,
          vetted,
          (d) => d.productName,
          (d) => d.supermarket
        );
        // One row per store (its cheapest), at most eight.
        const comparable = cheapestPerChain([...trusted, ...guarded]).slice(0, 8);

        const offerRows = comparable.map((d) => ({
          ...d,
          rowType: 'offer' as const,
          validFrom: d.validFrom.toISOString(),
          validUntil: d.validUntil.toISOString(),
          createdAt: d.createdAt.toISOString(),
          updatedAt: d.updatedAt.toISOString(),
        }));

        // Shelf-price rows («Κανονική τιμή») for chains with NO active offer on
        // this product, from two trusted sources:
        //   - the barcode cluster (GTIN-verified products), as before;
        //   - each LINKED item's own chain (the link is a checked same-item
        //     verdict on the two chain names) — only that chain's snapshots of
        //     the linked product, never its other chains (those are not links).
        // Chains that appeared in `others` are excluded even if their offer was
        // dropped by a guard above — the snapshot shares the same mapping risk.
        const linkedMappings = linked.length > 0
          ? await prisma.chainProductMapping.findMany({
            where: { OR: linked.map((l) => ({ supermarket: l.chain, chainItemcode: l.code })) },
            select: { productId: true, supermarket: true, chainItemcode: true },
          })
          : [];
        if (!barcode && linkedMappings.length === 0) return offerRows;

        const excludedChains = new Set<string>();
        if (source.supermarket) excludedChains.add(source.supermarket);
        for (const d of others) if (d.supermarket) excludedChains.add(d.supermarket);

        // Gate = the chain's catalog feed is alive (lib/feed-freshness) and saw
        // this price lately (lib/shelf-comparison), NOT when the price was
        // written: a stable price has no recent row. No `take`: few per chain.
        const seenLately = [seenLatelyWhere(now)];
        const select = { supermarket: true, price: true, recordedAt: true, lastSeenAt: true, chainItemcode: true, productId: true };
        const [freshChains, clusterSnapsRaw, clusterItems, linkedSnapsRaw] = await Promise.all([
          loadFreshShelfChains(prisma, now),
          barcode
            ? prisma.priceSnapshot.findMany({
              where: { productId: { in: [...matchedProductIds] }, kind: 'normal', AND: seenLately, supermarket: { notIn: [...excludedChains] } },
              orderBy: { recordedAt: 'desc' },
              select,
            })
            : Promise.resolve([]),
          barcode
            ? prisma.chainProductMapping.findMany({
              where: { productId: { in: [...matchedProductIds] }, supermarket: { notIn: [...excludedChains] } },
              select: { productId: true, supermarket: true, chainItemcode: true, itemName: true },
            })
            : Promise.resolve([]),
          linkedMappings.length > 0
            ? prisma.priceSnapshot.findMany({
              // The LINKED item's own price only: by (product, store) a mixed product
              // record brought in its other items — Barilla Τορτελίνια με Τυρί
              // showed My Market's «Προσούτο & Τυρί» and Cannelloni (12-06).
              where: { OR: linkedMappings.map((m) => ({ productId: m.productId, supermarket: m.supermarket })), kind: 'normal', AND: seenLately },
              orderBy: { recordedAt: 'desc' },
              select,
            })
            : Promise.resolve([]),
        ]);

        // A reading without an item code is the store's one item on this record
        // (withItemCodes, lockstep): it then passes the same checks as the rest.
        const clusterSnaps = withItemCodes(clusterSnapsRaw, onlyItemCodes(clusterItems));

        // A regular price whose item states another net size is not this item
        // (lockstep with comparisonRivals snapshotName): a Σκλαβενίτης 1kg tub was
        // shown beside 500g tubs filed on the same product (persona test round 2).
        // Per linked item, only ITS prices (ownItemSnapshots, lockstep).
        const linkedSnaps = linkedMappings.flatMap((m) => ownItemSnapshots(
          linkedSnapsRaw.filter((sn) => sn.productId === m.productId && sn.supermarket === m.supermarket), m.chainItemcode));
        const allSnaps = [...clusterSnaps, ...linkedSnaps];
        const snapItems = [...new Map(allSnaps
          .filter((sn) => sn.supermarket && sn.chainItemcode)
          .map((sn) => [itemKey({ chain: sn.supermarket as string, code: sn.chainItemcode as string }), { supermarket: sn.supermarket as string, chainItemcode: sn.chainItemcode as string }]))
          .values()];
        const snapNames = snapItems.length === 0 ? [] : await prisma.chainProductMapping.findMany({
          where: { OR: snapItems },
          select: { supermarket: true, chainItemcode: true, itemName: true },
        });
        const nameOfItem = new Map(snapNames.map((m) => [itemKey({ chain: m.supermarket, code: m.chainItemcode }), m.itemName]));
        // Still without a code (several items of the store on one record): their
        // product's own name.
        const codeless = [...new Set(allSnaps.filter((sn) => !sn.chainItemcode).map((sn) => sn.productId))];
        const productNames = codeless.length === 0 ? [] : await prisma.product.findMany({ where: { id: { in: codeless } }, select: { id: true, name: true } });
        const nameOfProduct = new Map(productNames.map((p) => [p.id, p.name]));
        const nameOf = (sn: (typeof allSnaps)[number]) => (sn.supermarket && sn.chainItemcode
          ? nameOfItem.get(itemKey({ chain: sn.supermarket, code: sn.chainItemcode }))
          : nameOfProduct.get(sn.productId)) ?? null;
        // Cluster snapshots with a known item name pass the offer rows' guard
        // (lockstep with comparisonRivals): a mis-filed item on the product
        // record is not this product (Τορτελίνια με Τυρί ← Προσούτο & Τυρί).
        const linkedSet = new Set(linkedSnaps);
        const clusterNamed = clusterSnaps.filter((sn) => nameOf(sn));
        const keptCluster = new Set(filterComparable(source.productName, clusterNamed, (sn) => nameOf(sn), (sn) => sn.supermarket));
        const sizedSnaps = allSnaps
          .filter((sn) => linkedSet.has(sn) || !nameOf(sn) || keptCluster.has(sn))
          .filter((sn) => sameNetSize(source.productName, nameOf(sn)));
        // An explicit «different» on the pair hides a shelf row too (lockstep
        // with comparisonRivals): Barilla Τορτελίνια had shown My Market's
        // Cannelloni at its regular price (12-04).
        const snapSide = (sn: (typeof allSnaps)[number]) => ({ chain: sn.supermarket as string, code: sn.chainItemcode as string, name: nameOf(sn) });
        const coded = sizedSnaps.filter((sn) => sn.supermarket && sn.chainItemcode);
        const snapVerdict = coded.length === 0 ? () => undefined : await loadVerdictLookup(prisma, coded.map((sn) => pairKeyOf(sourceSide, snapSide(sn))));
        const sized = sizedSnaps
          .filter((sn) => !sn.supermarket || !sn.chainItemcode || snapVerdict(pairKeyOf(sourceSide, snapSide(sn))) !== 'different')
          .map((sn) => ({ ...sn, name: nameOf(sn) }));
        const shelfRows = pickShelfRows({ snapshots: sized, excludedChains, freshChains, now });
        return [...offerRows, ...shelfRows];
      } catch (error) {
        Sentry.captureException(error);
        console.error('Error fetching price comparison:', error);
        return [];
      }
    }
  );
}
