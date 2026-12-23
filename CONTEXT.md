# Where the project stands

Last rewritten: 2026-12-24. Keep this under two pages: **replace** what changed, do not stack dated blocks. How a thing works is written at the top of its file. The longer version of 12-23 is `git show 4dee22b:CONTEXT.md`; the one old code comments point to («CONTEXT.md T6 P3», «Home order») is `git show 1ca2fa4:CONTEXT.md`.

## Now

Website and app API are live (Vercel, Dublin). The Android app is ready as a test build (17) and is not in Google Play. There is almost no traffic yet, by plan: **app first, then marketing.** Measured 2026-12-22: 18,229 live offers from 9 stores, 67% with a price from another store.

| Store | How it is read |
|---|---|
| ΑΒ, Lidl, Μασούτης, My Market, Bazaar, Γαλαξίας, Market In | GitHub, every night, offers and catalogue; ΑΒ's paper leaflets too (`ab-leaflet.mjs`) |
| Discount Markt | GitHub, 00:25 and 08:20 Greek time (`dm-leaflet.mjs`): its website shows half of the offers, with the maker and clean photos, its paper leaflet has them all |
| Σκλαβενίτης | the owner's PC (Windows tasks, laptop asleep on the charger); only Greek connections are let in: GitHub gets a 403, and so does the PC while a VPN is on |

Paper leaflets are read by an ordinary program: the PDFs hold real text with its place on the page (`lib/pdf-page.mjs`). A leaflet whose own numbers do not hold together is not used (`troublesOf`): expect that when a store changes its design. Then ΑΒ's run is red; Discount Markt's lets Claude read the pages once, on the owner's subscription (until 12-22 every leaflet was only pictures). Κρητικός is retired (owner). Wolt only adds product details.

**A normal night (UTC):** imports 22:10–07:30 → product links, then shelves ~05:00 → «N καταστήματα / Φθηνότερο» counts and ranking 08:30 → every failed import runs once more 09:00. Backup to Cloudflare R2 at 12:30, restored each time to prove it works. `data-check.yml` compares our data with the stores and is red when it finds something serious.

## Learned the hard way

- **Look at the store before believing an old note.** «Discount Markt has nothing on its website» stood here for a month. The owner asked, and it had names, prices, photos and aisles.
- **Shelves** (`src/lib/shelf-aisles.ts`): the aisle where each store keeps an item corrects its name; one vote per store, a broad aisle alone decides nothing. For a leaflet the most similar names at the other stores decide (`lib/similar-department.mjs`, `lib/dm-shelves.mjs`). Rehearse a rule change on the recompute's own input (`.local-scratch/aisles/`: `dump-exact.mts`, then `two.mts`). The nightly recompute writes nothing when more than 5% of the products would change category; after a change of the rules run `backfill-browse.mts` once with `APPLY=1 FORCE=1`.
- **Comparisons:** links form groups, so one wrong name link compares two products at every store. `link-truth.mjs` cuts the ones that barcodes contradict, every night. Names mislead, barcodes do not. Prices far apart are the quickest way to find what is left.
- **Barcodes from photos:** the reader misreads some small ones the same way every time, so a code no store confirms counts only when a store has given us another barcode of the same maker (`photo-barcode-rules.ts`).
- **Prices per kilo** are always worked out from today's price and checked against the one the store prints (`pack-info.ts`, `offer-unit.ts`). Food sold by weight had once been saved at the price of 100–250 g.
- **Photos of leaflet items:** the store's own website, then another store's of the same product and maker, then a whole one out of the leaflet; one with a corner missing only until something better appears (`photoRank`).
- **The free database** has a small allowance of fast processor time: after heavy work the same query takes 20 times longer until it recovers. So repeated work makes the site slow, not one slow query. Shared lists answer with the previous copy while a new one is built (`shared-list.ts`, `warm-lists.ts`). All web servers and importers share 15 connections: watch the imports for `ECHECKOUTTIMEOUT`.

## Next, in order

**The app is the top priority (owner).** Website-only work waits unless something is broken; data and API work counts when the app shows it. Agreed on 12-23, one at a time:

1. **Paper leaflets:** ΑΒ and Discount Markt are done. My Market's pages are photographs, but its site has 36 of 42 printed offers. Bazaar's paper leaflet was not checked: look at its site first.
2. **Σκλαβενίτης without the laptop**, then its other areas: we read the list of one warehouse, ~7,700 products. Until then the VPN has to be off at night.
3. **One alarm that reaches the owner only when something is really broken**, a vanished aisle included. `data-check.yml` was red on every run since 12-17, so nobody can tell.
4. **A barcode scanner in the app** for the codes no store publishes.

Smaller things, when they fit:

- **Shelves:** desserts under chocolates and spreads, incontinence products on two shelves, candles under cleaning, cat food read as cereal (whole list: `.local-scratch/shelves-todo.md`). A shelf «Είδη σπιτιού» for batteries, mugs and appliances is a layout question: ask the owner.
- **Barcodes (the owner's main item).** Items on sale without one, 12-23: My Market 5,648, ΑΒ 4,352, Market In 3,734, Σκλαβενίτης 3,313, Μασούτης 2,288. The stores' searches have answered every code we hold, so only photos of the pack help (Σκλαβενίτης 2,078 kept, My Market running). ~150 real ones wait for one pack per maker to be read by eye. Open Food Facts, loose Wolt names and Market In's photos gave nothing.
- ~14 ΑΒ items carry the barcodes of two products, and some of Discount Markt's own brands are linked to another maker's product.
- Remove the unused ΑΒ search code with its stealth plugin (`lib/store-barcode-search.mjs`), empty login tables and unused indexes (judge after 12-29); Zod 3 → 4.
- Names are cut after three lines on cards two across. A fourth line changes the layout: ask the owner.

## Waiting for the owner

- Google Play account ($25) and 12 Android testers for 14 days in a row: the longest wait before launch. Drafts: `.local-scratch/play/`.
- In Supabase: replace the publishable key, or switch the Data API off (nothing of ours uses it).
- Supabase Pro ($25/month): **not now** (no budget). Bring it up when real users arrive, when the database passes 450 of its 500 MB again after a rebuild (`rebuild-indexes.mjs` measures it), or when Supabase sends a warning.
- An always-on small computer at home for Σκλαβενίτης, or keep the laptop.

## Owner decisions that still hold

- **The end goal: everything every supermarket has, in the app.** It replaces the discount leaflets first, then people compare and know where to go, and it keeps itself up to date every day.
- **Not fully dependent on AI.** The store's own data, prices and barcodes come first. AI only fills what nothing else can read, its answer is checked against a store fact, and the app keeps working on a day the AI does not.
- Every item stays visible with its price; do not hide offers because a feed is a few days old. Show the date instead.
- Home: rows stay for ever, one «Για σένα», no taglines, nothing that says what we know about the shopper; small cards with main facts only, 3 across (2 with large text). Product page stays Skroutz-like.
- Comparison only between the same product: size, flavour and free-from claims must agree.
- Statistics: collect what the law allows, ask clearly, declare all of it in `/aporrito` and in the Play form. No pre-ticked consent. Nothing is deleted automatically.
- No login. Lists and favourites live on the phone. App test builds come from GitHub (`build-android.yml`).

## Known limits, so nobody rediscovers them

- Free plans have monthly limits: Vercel counts reads (1,000,000) and writes (200,000) of ready-made lists in 8 KB pieces, Supabase 5 GB of data read. Only the two «Usage» pages show the real numbers.
- After a quiet spell the server needs a few seconds to wake; `keep-awake.yml` helps only partly.
- The robots.txt of My Market and of ΑΒ ask automated visitors not to use their search; nothing of ours does. Product and list pages are allowed.
- Σκλαβενίτης and Market In print no barcodes on their pages, Discount Markt no barcodes and no item codes. Market In and Lidl have no barcode search.
- Codes get reused by stores: `link-drift-guard.mjs` checks links daily. My Market's search put one cream cheese on 41 barcodes: an item with more than 8 proves nothing (`usableBarcodes`).
- Testers: five personas with their own phone (`.local-scratch/testers/`, `BRIEF.md`); their phones block every write to the live database.
