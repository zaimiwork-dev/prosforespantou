# Adapter contract

Every supermarket has its own **adapter** — a small script that knows how to
read offers off *one* chain's website. This file is the rule all adapters obey.

The point: adapters are different (each chain's site is different), but they all
hand back the **same shape**. Everything downstream (matching to the canonical
catalog, writing Discounts, deactivating stale rows, health checks) is shared
code in [`../lib/ingest-offers.mjs`](../lib/ingest-offers.mjs) and is never
written per-chain. When a chain breaks, you fix one adapter file — nothing else.

## What an adapter does

1. Fetch the chain's current offers (HTTP/JSON, HTML scrape, or PDF/OCR).
2. Map each offer onto the item shape below.
3. Call `ingestOffers(...)` with the result. Done.

An adapter must NOT touch the database itself. It only produces data.

## The payload

```js
import { ingestOffers } from '../lib/ingest-offers.mjs';

await ingestOffers({
  chain: 'masoutis',        // chain slug — see SM_MAPPING in ingest-offers.mjs
  source: 'web',            // 'web' | 'leaflet' | 'paper' | 'shelf'  (which feed this came from;
                            // 'paper' = read off a leaflet that is only pictures, items the site does not list;
                            // 'shelf' = marked on the item in the catalogue, not in the store's list of offers)
  items: [ /* OfferItem[] — see below */ ],
  dryRun: false,            // optional — true = no DB writes, just report
  showUnmatched: true,      // optional — false = unmatched items go ONLY to the
                            // Review Queue, not to the public site. Turn off for
                            // feeds whose data isn't trustworthy enough to
                            // publish unreviewed (e.g. raw OCR output).
  extraWarnings: [],        // optional — pre-ingest notes from the adapter
                            // (e.g. image-mirror failures) that should appear in
                            // the IngestRun record / Υγεία tab. Never affect
                            // healthOk.
  partial: false,           // optional — true when the adapter knows it missed
                            // pages/categories. Writes may still happen, but
                            // stale deactivation is forcibly disabled. A run
                            // with LIMIT is always partial.
});
```

An item that could not be saved keeps its offer as it was and is named in the
report. More than 2% of the list (5 items on a short one) makes the run unhealthy.

### Photos

We keep our own copy, 800 px WebP on Cloudflare R2: a store's server may refuse
phones, change its addresses or close. Offers: call
[`mirrorImages(...)`](../lib/mirror-images.mjs) on the items right before
`ingestOffers`; it rewrites `item.imageUrl` in place and without storage settings
keeps the store's address and warns (pass its `warnings` as `extraWarnings`).
See `ab.mjs`. **What a list links is often a thumbnail:** open the address, look at
its pixels, and put the way to the big one in `src/lib/chain-images.ts` (with the
address as the store's page prints it today, not as an old note has it).

## OfferItem

| Field           | Required | Notes |
|-----------------|----------|-------|
| `name`          | ✅       | Product name as the chain prints it, with the pack size in it: two items are compared only when their sizes agree. A store that prints the size beside the name (Lidl) gets it added (`lib/lidl-pack.mjs`). A store that cuts its names short (Γαλαξίας) still sends them as printed: the ingest shows the product's whole name where a barcode links the two (`lib/readable-name.mjs`). |
| `price`         | ✅       | Current offer price, in euros (e.g. `1.29`). |
| `chainItemcode` | ✅       | The chain's own internal SKU/id. Stable identity — lets re-runs skip matching. If the chain truly has no id, use the barcode or a slug of the name. |
| `barcode`       | ⚠️ strongly preferred | GTIN/EAN. This is what links the offer to the canonical catalog. Without it the item falls back to fuzzy matching → Review Queue. Give it only when it is this item's: a page that prints several barcodes proves none of them (`lib/lidl-codes.mjs`). |
| `originalPrice` | optional | Strikethrough/"before" price. `null` for ΜΟΝΟ-style single-price offers — that's normal, not an error. |
| `brand`         | optional | |
| `unit`          | optional | "1 L", "650 g" — for per-unit price display. |
| `description`   | optional | What the card prints beside the price: the store's sticker in its own words, ≤ 24 characters («SUPER ΤΙΜΗ», «1+1 Δώρο», «-10% στα 2»), and/or what the price is for. Food sold by weight MUST say «Το κιλό» when the store says so: `withUnitNote(sticker, PER_KILO_NOTE)` from `src/lib/offer-unit.ts` → «SUPER ΤΙΜΗ · Το κιλό». A pack the name leaves open («4τεμ 35gr») is said the same way, «SUPER ΤΙΜΗ · 4x35gr», only when the price per kilo the store prints AND a count in the name agree (`packFromStorePrice`). When the two contradict each other it returns «Η συσκευασία»: no price per kilo is shown (the store's number can be a slip too). Never guess any of them from the name. |
| `category`      | optional | Chain's category name. Defaults to `Άλλο`. |
| `imageUrl`      | optional | Used for the Review Queue when matching fails. |
| `validFrom`     | optional | ISO date. Defaults to run time. A printed day begins 00:00 and ends 23:59:59 in Athens (`lib/athens-dates.mjs`). Leave out an offer that has not begun: it is shown the moment it is written. |
| `validUntil`    | optional | ISO date. Defaults to run time + 14 days. |
| `offerType`     | optional | Normalized: `'strikethrough'` when the chain published a trustworthy original→offer price, `'mono'` when the reference price is hidden/implicit, `'points'` when the price is the ordinary one and the gain is card points, `'member'` when only holders of the store's card or app pay it (Lidl Plus), `'online'` when only its e-shop has it (`ONLINE_ONLY`, «Μόνο online»): both are shown with those words, first in `description`, and kept out of comparisons, alerts, price history and the newsletter (`src/lib/offer-kinds.ts`). Preserve chain-specific wording in `description`, not here. |

## What the shared pipeline does with it (so adapter authors know)

For each item, in order — first hit wins:

1. **`ChainProductMapping` lookup** `(chain, chainItemcode)` → known Product. Instant, no matching.
2. **`Product.barcode` lookup** → canonical Product. Records a `ChainProductMapping` so step 1 hits next time.
3. **`MatchCache` lookup** `(name, chain)` → Product matched by a previous LLM run.
4. **No match** → row goes to the `PendingMatch` Review Queue **and** (display-first,
   unless `showUnmatched: false`) is still written as a visible **productless
   Discount** — users see the chain's own name/price/image/dates; cross-chain
   comparison and price history light up only after the row is matched. The
   pipeline never invents a Product. The LLM resolver / admin Review tab later
   **claims** the row through `src/lib/claim-offers.ts`: it sets `productId` and
   nothing else (dates and «ελέγχθηκε …» are the importer's), and remembers the
   name, or the next run would take the product off again.

Then it writes/updates the `Discount` (deduped by `(chain, source, chainItemcode)`
first, falling back to `(productId, chain, source)` for legacy rows), writes a
`PriceSnapshot` if THIS offer's price moved, and at the end deactivates that
chain's stale offers for this `source` — **unless the health check tripped**
(see below).

An offer that is missing from the list is not always over: a store takes an item its
e-shop has none of off every list. After a **whole** reading the adapter asks the item's
own page (`lib/off-the-list.mjs`) and adds what is still on offer to `items`, labelled
«Εξαντλημένο online». Whatever is not in `items` ends.

Two rules that exist because of real incidents:

- **`chainItemcode` is the offer's identity.** A productless offer cannot be
  written without one (no stable dedup key across runs). Use the chain's real
  SKU (e.g. Lidl's `productId`); only hash the name as a last resort.
- **Winner-takes-row.** When two chain SKUs are mapped to the same `productId`
  (usually a stale mis-mapping), the first item this run owns the Discount row
  and later ones are skipped — otherwise the visible price flip-flops between
  runs and every flip writes a bogus PriceSnapshot. The run report warns with
  the count so mis-mappings can be audited.

  **Current behavior:** keep the official row visible as productless and queue
  it for mapping review. The unresolved row is excluded from comparisons and
  price history rather than being hidden from shoppers.

## Safety rules baked into the shared pipeline

- **Zero items → abort.** An adapter returning `[]` is treated as "scrape broke",
  not "no offers this week". Nothing is deactivated; last-good data stays live.
- **Suspiciously low count → keep old data.** If this run has far fewer items
  than the chain's current active offers, deactivation is skipped and a warning
  is raised.
- **Soft delete only.** Stale offers get `isActive = false`, never deleted.
- **Per-chain isolation.** Deactivation filters by `(supermarket, source)`, so a
  Masoutis run can never touch AB's rows, and a `web` run never touches `leaflet`.

## The catalogue run

The store's whole range goes through [`ingest-catalog.mjs`](../lib/ingest-catalog.mjs),
the only place that creates products, each from one item of the store: its
barcode or its item code, never a name match or an AI verdict. Its fields are
listed at the top of the file. Five rules an adapter feels:

- **`unitInfo` with `unitStated: true`** is the store's own word for what the
  price buys («Το κιλό», «4x35gr»). It overrules what the product had; without
  the flag `unitInfo` is only a hint for a new product.
- **An offer's price is not the regular price.** Most shops print one price, so on
  offer days the list shows the offer's. Pass `baseline: false` for every item the
  store marks: a crossed-out price, a label («ΠΡΟΪΟΝ ΦΥΛΛΑΔΙΟΥ» at Bazaar), its
  presence in today's offer list. What slips through is caught in
  `lib/snapshot-seen.mjs`: a lower price equal to the item's own live offer is not
  written, and a new offer takes over what the catalogue read a few hours before it.
- **An item leaves a product that is not its own.** Until the summer of 2026 an
  AI matched items by name. An item still standing on such a guess is let go
  when its name says another size, variety or thing, and no barcode or link ties
  it there (`src/lib/item-home.ts`). It gets its own product, and its price
  history, offers and watchers go with it. More than 10% of a run at once means
  the names were read wrong: then nobody leaves and the run warns.
- **`imageUrl` is the store's address of the sharpest photo a card may link.** A
  product without a photo gets it, and one on the store's own server follows the
  list, but only from the item that IS the product: its barcode, the item it was
  made from, the very same name (`lib/product-photos.mjs`). Right after the run
  `mirror-catalog.mjs` copies the new ones into our storage.
- **The catalogue runs before the offers** where the offers have no barcode of
  their own (Lidl): what it learned tonight is what links them.
