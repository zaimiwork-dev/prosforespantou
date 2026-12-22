# Where the project stands

Last rewritten: 2026-12-22. Keep this under two pages: **replace** what changed, do not stack dated blocks. The older 594 KB version, which code comments still point to («CONTEXT.md T6 P3», «Home order»), is in git: `git show 1ca2fa4:CONTEXT.md`.

## Now

Website and app API are live (Vercel, Dublin). The Android app is ready as a test build and is not in Google Play. There is almost no traffic yet, by plan: **app first, then marketing.**

Measured 2026-12-22: 18,062 live offers from 9 stores, 67% with a price from another store. The free plan allows 500 MB, measured as the average over the billing month; above it Supabase warns, then blocks (refused requests or read-only). Check the size with `node src/scripts/rebuild-indexes.mjs`.

| Store | How it is read |
|---|---|
| ΑΒ, Lidl, Μασούτης, My Market, Bazaar, Γαλαξίας, Market In | GitHub, every night, offers and catalogue |
| Σκλαβενίτης | the owner's PC (Windows tasks, laptop asleep on the charger); GitHub gets a 403 |
| Discount Markt | weekly leaflet, pages read by Claude on the owner's subscription, every price checked against its printed unit price |

Κρητικός is retired (owner). Wolt only adds product details.

**A normal night (UTC):** imports 22:10–07:30 → product links 05:00 → «N καταστήματα / Φθηνότερο» counts and ranking 08:30 → every failed import runs once more 09:00. Backup to Cloudflare R2 every day at 12:30 (GitHub may start it hours later), restored into a throw-away database each time to prove it works. `data-check.yml` compares our data with the stores and is red when it finds something serious: read it, it is not noise.

## What changed on 2026-12-22

- **Database closed to the public.** Supabase's own web route to our 27 tables is locked; the site and app do not use it. CI checks this on every push. The permissions before the change are in `.local-scratch/review-1222/permissions-before.json`.
- **«Ελέγχθηκε …» tells the truth.** Our nightly recalculations used to move the date, so offers looked checked today when they were not. See rule 3 in AGENTS.md.
- **Discount Markt reader** draws each PDF page itself. The 12-22 upload is the print version of the same 17–24 December leaflet, with hundreds of small pictures and no page images; the old reader paid Claude to read 561 fragments and got nothing. It now refuses odd page counts and stops after 16 empty pages.
- **My Market was cut off** on 12-22 at its 60-minute limit, 5,400 of 5,982 offers in, so ended offers stayed on. GitHub calls that «cancelled», and our retry skipped cancelled jobs. Limit now 120 minutes; the retry recognises a cut-off job. Writing «this run succeeded» is retried too (its loss on 12-20 kept the health check red for a week over nothing).
- **Importers wait for a free database connection** (up to ~4 minutes, `src/lib/db-retry.ts`). Every import that died on the database between 12-17 and 12-22 did so on one of two messages the old retry did not know.
- **Backups had failed five days in a row** (12-17 to 12-21, no free connection or hung). They now run at a quiet hour, try four times and are restored as a test.
- **Swollen indexes:** updates leave dead entries behind; five indexes of `discounts` took 71 MB instead of 9. `rebuild-indexes.mjs` finds and rebuilds them (`APPLY=1`, not during imports).
- **Slow first visit.** Every import threw all ready-made lists away and the next visitor waited for them (home 14–18 s, app home up to 46 s). Now the previous copy answers while the new one is built (`src/lib/shared-list.ts`), the import itself has them built (`api/warm-lists`), and so does every deploy (`warm-after-deploy.yml`). The lists share one read of the offers: 157 → 47 queries for the main pages together.
- **Software updated** (Next 16.5.3, Prisma 7.10.1 and others), the unused login removed, at most 5 database connections per web server and 3 per script.
- CI also checks website types and the phone app.

## Next, in order

1. **Look at the first night after publishing:** `gh run list --workflow scrape-chains.yml`; Discount Markt's new leaflet (from 12-24); that connection errors (`ECHECKOUTTIMEOUT`) went down. There were 17 failed runs on 12-17 and 19 on 12-20. Each import should end with «lists ready in … s».
2. **First search on a fresh server.** Each web server reads all 66,658 product names from the database before its first search (`catalogIndex` in `src/lib/catalog-search.ts`): 13 s on average, 41 s at worst, 13 MB each time out of a 5 GB monthly allowance (9 times in 14 hours on 12-22, some of them our tests). Build that file once a day and keep it outside the database (private, it holds our barcodes).
3. **Barcodes (the owner's main item).** Every product should carry its real barcode, from the store's own data only. Σκλαβενίτης photo reading works (night of 12-22: 792 new, 0 errors). Then: link the ~11,000 items whose barcode we already know, use the photo barcodes in the other stores' search, look for a legal source for Market In, Lidl, Discount Markt.
4. **Wrong comparisons.** 70 random comparisons read by eye: 4 clearly wrong rows on 2 products (Trata smoked tuna ↔ tuna salads, Γιώτης pancakes ↔ protein pancakes) and about 5 unclear (ΦΑΓΕ Total lactose-free ↔ a row that does not say so). Then the older audit list: ~2,900 name-matched links with very different names.
5. **Make the shared importer faster.** It handles one item at a time with ~3 database trips each (0.4 s per item from a US-west machine): read existing rows, mappings and last prices in bulk first.
6. **ΑΒ barcode search uses a stealth plugin** (`src/scripts/lib/store-barcode-search.mjs`), against our own rule 7. Replace or drop it.
7. Clean-up: ~77 scripts nothing uses, the June matchers, Capacitor packages, the empty login tables. Unused indexes: judge after 12-29 (their counters restarted on 12-21).
8. Zod 3 → 4 (security notice, a major version).

## Waiting for the owner

- Google Play account ($25) and 12 Android testers for 14 days in a row. This is the longest wait before launch. Drafts: `.local-scratch/play/`.
- In Supabase: replace the publishable key, or switch the Data API off (nothing of ours uses it).
- Supabase Pro ($25/month): **not now** (owner, 12-22: no budget). Bring it up when real users arrive, when the database passes 450 MB again after a rebuild, or when Supabase sends a warning. It starts with the same 15 pooled connections, so it does not cure crowding by itself.
- An always-on small computer at home for Σκλαβενίτης, or keep the laptop.
- A free outside monitor that emails when the site is down. Parked by the owner on 12-19.

## Owner decisions that still hold

- Offers are the main thing, comparison second, other products third. The leaflet, on the phone, easier.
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
- Σκλαβενίτης and Market In print no barcodes on their pages. Market In and Lidl have no barcode search.
- A barcode misread from a photo can still pass the check digit; keep the guards in `src/lib/photo-barcode-rules.ts`.
- Codes get reused by stores. `link-drift-guard.mjs` checks links daily for that reason.
