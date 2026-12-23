# Where the project stands

Last rewritten: 2026-12-23. Keep this under two pages: **replace** what changed, do not stack dated blocks. The older 594 KB version, which code comments still point to («CONTEXT.md T6 P3», «Home order»), is in git: `git show 1ca2fa4:CONTEXT.md`.

## Now

Website and app API are live (Vercel, Dublin). The Android app is ready as a test build and is not in Google Play. There is almost no traffic yet, by plan: **app first, then marketing.**

Measured 2026-12-22: 18,229 live offers from 9 stores, 67% with a price from another store. The free plan allows 500 MB, measured as the average over the billing month; above it Supabase warns, then blocks (refused requests or read-only). Check the size with `node src/scripts/rebuild-indexes.mjs`.

| Store | How it is read |
|---|---|
| ΑΒ, Lidl, Μασούτης, My Market, Bazaar, Γαλαξίας, Market In | GitHub, every night, offers and catalogue; ΑΒ's paper leaflets too, by a program without AI |
| Σκλαβενίτης | the owner's PC (Windows tasks, laptop asleep on the charger); only Greek connections are let in: GitHub gets a 403, and so does the PC while a VPN is on |
| Discount Markt | weekly leaflet, pages read by Claude on the owner's subscription, every price checked against its printed unit price |

Κρητικός is retired (owner). Wolt only adds product details.

**A normal night (UTC):** imports 22:10–07:30 → product links 05:00 → «N καταστήματα / Φθηνότερο» counts and ranking 08:30 → every failed import runs once more 09:00. Backup to Cloudflare R2 every day at 12:30 (GitHub may start it hours later), restored into a throw-away database each time to prove it works. `data-check.yml` compares our data with the stores and is red when it finds something serious: read it, it is not noise.

## What changed on 2026-12-22 and 23

**Foundations**
- **Database closed to the public.** Supabase's own web route to our tables is locked; CI checks it on every push. The permissions before the change: `.local-scratch/review-1222/permissions-before.json`.
- **«Ελέγχθηκε …» tells the truth** (rule 3 in AGENTS.md); our nightly recalculations used to move the date.
- **Imports:** they wait up to ~4 minutes for a free database connection (`src/lib/db-retry.ts`); My Market has 120 minutes, and the 09:00 retry recognises a cut-off job. Offers that did not change since yesterday are saved together (`lib/unchanged-offers.mjs`; look for «⚡ … unchanged offers saved together»), not one by one.
- **Backups** run at a quiet hour, try four times and are restored as a test. They read ~150 MB a day of the 5 GB monthly allowance.
- **Swollen indexes:** `rebuild-indexes.mjs` finds and rebuilds them (`APPLY=1`, not during imports).
- **Speed:** ready-made lists answer with the previous copy while the new one is built, and imports and deploys build them (`shared-list.ts`, `warm-lists.ts`, `warm-after-deploy.yml`). Product names for search come from an encrypted file in the image storage (`build-search-index.mjs`, ~05:45 and ~08:50 UTC) instead of 13 MB from the database. Store pages carry only the cards they show first (My Market page 1,136 → 670 KB).

**What shoppers see**
- **ΑΒ's paper leaflets (12-23), read every day by an ordinary program, not by AI** (`ab-leaflet.mjs`, job `ab-leaflet` after ΑΒ's catalogue; the PDFs hold real text with its place on the page, `lib/pdf-page.mjs`). First reading: 280 printed offers → 246 cards (170 items of ab.gr, 45 by the kilo, 31 packs ab.gr does not sell) and 29 that ab.gr shows itself. What cannot be read for certain is left out and named in the log (9). A leaflet whose own numbers do not hold together is not used and the run is red (`troublesOf`): expect that when ΑΒ changes its design. What ab.gr does not sell has a product of its own (code `abl-…`), because the shelves hold products. «Κανονικά ~» on 74 of them comes from our daily record of ab.gr's prices.
- **ΑΒ's baby aisle** (~270 items) was skipped from 12-14 to 12-23: the catalogue walked only departments with a promotion. It walks all 14 now.
- **Which shop prices count: the ones the store still had in the last 30 days** (`seenLatelyWhere` in `shelf-comparison.ts`), however long the price has stayed the same.
- **«Κανονικά ~» and the price badges look at the item itself**, not at other pack sizes on the same product record. «Ανέβηκε / έπεσε» is said only when the same item at the same store proves it (828 → 99).
- **Everything on its right shelf (12-23).** The name alone had put apple cereal with the fruit. The aisle each store keeps the item in is now saved on every catalogue run (`chain_product_mappings.aisle`, `lib/item-aisles.mjs`) and corrects the name (`src/lib/shelf-aisles.ts`: one vote per store, a broad aisle alone decides nothing; `KNOWN` in `browse-tree.ts` still wins, except in the freezer). 3,643 products changed category, 2,350 got their first shelf, 472 left the shelves (kettles, toys, batteries, slippers: found in search and in the full offers list). Rehearse a rule change on the recompute's own input (`dump-exact.mts`, then `re.mts` in `.local-scratch/aisles/`): a home-made list had missed 1,606 products. Home rows, «Για σένα», similar offers, filters and counts follow the shelf (`shelf-department.ts`), not the importer's label in `Discount.category`, which was wrong on ~1,190 offers and stays as it is in the database.
- **The nightly recompute (`backfill-browse.mts`) stops and writes nothing** when more than 5% of the products would leave their category. After a change of the rules run it once by hand with `APPLY=1 FORCE=1`. The shelves before 12-23: `.local-scratch/aisles/places-before-1223.json`.
- **Search:** the thing itself comes before products that only contain the word; «νούμερο 5», «Νο5» and «μέγεθος 5» are one size; written amounts are read («μισό κιλό φέτα», «δύο γάλατα», `written-amount.ts`); a department's name no longer counts as the product's name; the page says «Οι 60 πιο σχετικές» when more were found.
- **Old «€/κιλό» text is not shown.** One in three stored ones matched no price of the last 30 days; the unit price is always worked out from today's price (`storedSize` in `pack-info.ts`).
- **Website on a phone:** filters stay inside the screen, Back closes the list, no round button over the tabs, and the privacy page says the same as the cookies page.
- **What a price is for** («Το κιλό», «Το τεμάχιο», «Συσκ. ~1,2kg») is read from the store and shown on the size line, never as a red badge. It travels in `Discount.description` («SUPER ΤΙΜΗ · Το κιλό»); rules in `offer-unit.ts` and `adapters/CONTRACT.md`.
- **Kilo prices are checked against the one My Market prints** (`packFromStorePrice`; on 303 saved cards 294 agree, the rest are mostly cans, which it prices on drained weight). The store's number can be a slip too (24,32 €/λίτρο on a 50 ml cream at 12,16 €), so a pack needs a count in the name as well; where the two contradict each other the offer says «Η συσκευασία» and shows no kilo price. A gift counts («1+1 Δώρο» halves the kilo price, `giftOffer`), and a small weight beside a count («4τεμ 35gr») without proof shows €/τεμ.: no rule about names decides it.
- **My Market is read by one shared reader** (`lib/mymarket-cards.mjs`). ~500 of its foods sold by weight had the price of one step (100–250 g) saved as the shelf price: tomatoes 0,64 € instead of 2,65 €. Fixed: 1,373 wrong rows deleted (backup: `.local-scratch/review-1222/kilo-snaps-backup.json`).
- **App (in test build 17):** long words on cards shrink instead of breaking, a search with one letter or an unknown barcode says so, tile counts match the list they open, «Αναίρεση» after removing from the list, chosen products keep their size, a message when the next offers do not load, large text not cut. The list understands «γάλα 2 λίτρα» (two cartons, only when price ÷ unit price proves the pack) and its store comparison names the products behind each store («Δες ποια»). «κανονικά ~» is now «συνήθως»; a discount written in the name goes when the card has its own badge.

**Testers:** five personas with their own phone (`.local-scratch/testers/`, brief in `BRIEF.md`, a `REPORT.md` each). The phones block every write to the live database.

## Next, in order

**The app is the top priority (owner, 2026-12-22).** Website-only work waits unless something is broken; data and API work counts when the app shows it.

**The plan agreed on 2026-12-23, one at a time:** (a) wrong comparisons: done, item 5 below; (b) **paper leaflets**: ΑΒ done (above). Next the same reader for Discount Markt, whose PDF holds real text since 12-22, with AI only as the backup. My Market's pages are photographs, but its site has 36 of 42 printed offers; Bazaar's paper leaflet was not checked; (c) Σκλαβενίτης without the laptop, then its other areas (we read the list of one warehouse, ~7,700 products); (d) an alarm that reaches the owner only when something is really broken (`data-check.yml` was red on every run since 12-17, so nobody can tell); (e) a barcode scanner in the app for the codes no store publishes.

1. **Shelves:** live and steady; the recompute runs at the end of the `resolvers` job (05:27 UTC on 12-23, not 08:30). ΑΒ has one aisle for the whole house and Bazaar only departments, so a household item with no word for one of our shelves gets none (`placeByAisles`), and ΑΒ's «.» products take their real name in the catalogue run (`recordItemNames`). Discount Markt's leaflet has no aisles, so its names decide alone: read each new leaflet's shelves by eye (`.local-scratch/night-1223/dm.mts`; 20 of 240 were wrong on 12-23). About 370 offers have no shelf. A shelf «Είδη σπιτιού» for batteries, lighters, mugs and appliances is a layout question: ask the owner. Σκλαβενίτης prints a unit price too («Τιμή αναγωγής»), not used yet as a proof for kilo prices.
2. **Σκλαβενίτης needs the VPN off at night.** The 403s of 2026-12-22 came with a VPN on. The Windows runner now waits up to 4.5 hours for a Greek connection and says so in `logs/sklavenitis/`. One walk through its list can step over offers (28 of 3,284 on 12-22, and they were ended), so a short walk is repeated and merged, and a read that stays short ends nothing (`collectOffers`). Bazaar's gap is explained: food sold by weight stands on its list without a price (6 items), and one such card made a full page read as the last one (199 read on 12-19, 44 offers ended). It now counts every card (`extractItems`).
3. Watch the imports for `ECHECKOUTTIMEOUT` (before the fixes of 12-22 My Market missed 4 of 21 days).
4. **Barcodes (the owner's main item).** Every product should carry its real barcode, from the store's own data only. Measured 12-23, items on sale that have none: My Market 5,648, ΑΒ 4,352, Market In 3,734, Σκλαβενίτης 3,313, Μασούτης 2,288 (the old «~11,000 known but not linked» is done). The stores' searches have answered every barcode we hold, so only new sources help. **Photos of the back of the pack:** Σκλαβενίτης (2,078 kept) and, new, My Market (`mymarket-photo-barcodes.mjs`, after its catalogue run, ~4 nights for the first pass; the first 375 items gave 60). **The reader misreads some small barcodes the same way every time** (6 wrong ones were live until 12-23), so a code no store confirms counts only when a store has given us another barcode of the same maker (`knownMakers` in `photo-barcode-rules.ts`). ~150 real ones wait on the review lists for that (Maybelline, ΣΟΛΩΜΟΣ, FALANI): reading one pack per maker by eye would free them. Tried and dropped on 12-23: Open Food Facts (2 of 140 known to the stores), loose Wolt names (~40 items), Market In photos (tiny). ΑΒ's photos give little (12-23, on GitHub): 3 right codes and 1 misread in 44 products, 8 of the last 20 have one photo only, all 960 px. Do it last, if at all. And the digits printed under bars too small to read, with another store's own answer as the proof.
5. **Wrong comparisons (12-23).** Links form groups, so one wrong name link compared two products at every store (Barilla with Misko). `link-truth.mjs` runs each night after the judges and switches off the links the stores' barcodes contradict (rules and reasons in `src/lib/link-truth.ts`; ~690 on the first run, dry run without `APPLY=1`, a cut comes back by itself when its reason is gone). 384 pairs read by eye are stored as «different» under `claude-opus-5-6`, and no chain of links may join them again. Shelf prices saved without an item code now take the code of the store's one item on that record, so they show the store's own name, pass the size check and open in the app. Of 40,700 comparison rows 70% have the same barcode at both stores; in a fresh sample of 130 of the others 1 was clearly wrong and ~8 doubtful. **Names mislead, barcodes do not:** about ten pairs that read as different products had the same barcode, and ΑΒ sells Pepsi and Pepsi Twist under one name. Prices far apart are the quickest way to find what is left. Still open: ~14 ΑΒ items carry the barcodes of two products (one from its search, one from Wolt).
6. **ΑΒ's search is no longer asked for barcodes** (12-23): it used a stealth plugin, against our rule 7, and its robots.txt closes the search. The code is still in `src/scripts/lib/store-barcode-search.mjs`; remove it with the plugin.
7. Testers' last open point: names cut after three lines on cards two across («Starbucks Καφές Espresso …» is the same on several coffees). A fourth line changes the layout: ask the owner. Γαλαξίας does not say whether its fruit is per kilo or per piece, so it shows no unit; it also lists some fruit twice under two codes.
8. Empty login tables; unused indexes (judge after 12-29, their counters restarted on 12-21); Zod 3 → 4.

## Waiting for the owner

- Google Play account ($25) and 12 Android testers for 14 days in a row. This is the longest wait before launch. Drafts: `.local-scratch/play/`.
- In Supabase: replace the publishable key, or switch the Data API off (nothing of ours uses it).
- Supabase Pro ($25/month): **not now** (owner, 12-22: no budget). Bring it up when real users arrive, when the database passes 450 MB again after a rebuild, or when Supabase sends a warning. It starts with the same 15 pooled connections, so it does not cure crowding by itself.
- An always-on small computer at home for Σκλαβενίτης, or keep the laptop.
- A free outside monitor that emails when the site is down. Parked by the owner on 12-19.

## Owner decisions that still hold

- **The end goal (2026-12-23): everything every supermarket has, in the app.** It replaces the discount leaflets first, then people compare and know where to go, and it keeps itself up to date every day. So offers come first, comparison second, other products third.
- **Not fully dependent on AI (2026-12-23).** Plain, checkable ways come first: the store's own data, its prices, its barcodes. AI only fills what nothing else can read, its answer is checked against a store fact, and the app keeps working on a day the AI does not.
- Every item stays visible with its price; do not hide offers because a feed is a few days old. Show the date instead.
- Home: rows stay for ever, one «Για σένα», no taglines, nothing that says what we know about the shopper; small cards with main facts only, 3 across (2 with large text). Product page stays Skroutz-like.
- Comparison only between the same product: size, flavour and free-from claims must agree. Milk, yoghurt, cheese, pasta and bread with a free-from claim on one side only are not the same product.
- Statistics: collect what the law allows, ask clearly, declare all of it in `/aporrito` and in the Play form. No pre-ticked consent. Nothing is deleted automatically.
- No login. Lists and favourites live on the phone.
- App test builds come from GitHub (`build-android.yml`), not from Expo's paid builds.

## Known limits, so nobody rediscovers them

- The free database has a small allowance of fast processor time. After heavy work the same query takes 20 times longer (0.6 s → 21 s) until it recovers. So repeated work is what makes the site slow, not one slow query. Do not run several heavy measurements in a row.
- Free plans have monthly limits: Vercel counts reads (1,000,000) and writes (200,000) of ready-made lists in 8 KB pieces, Supabase 5 GB of data read. Above them the site can be paused. Only the two «Usage» pages show the real numbers.
- After a quiet spell the server itself needs a few seconds to wake. `keep-awake.yml` helps only partly because GitHub runs it late.
- All web servers and importers share 15 database connections. Several uncached pages at once during an import can wait a long time.
- The robots.txt of My Market and of ΑΒ ask automated visitors not to use their search; since 12-23 nothing of ours does. Product and list pages are allowed.
- Σκλαβενίτης and Market In print no barcodes on their pages. Market In and Lidl have no barcode search.
- A barcode misread from a photo can still pass the check digit; keep the guards in `src/lib/photo-barcode-rules.ts`.
- Codes get reused by stores. `link-drift-guard.mjs` checks links daily for that reason. My Market's search put one cream cheese on 41 barcodes: an item with more than 8 proves nothing (`usableBarcodes`).
