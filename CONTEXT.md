# Where the project stands

Last rewritten: 2026-12-31. Keep this under two pages: **replace** what changed, do not stack dated blocks. How a thing works is written at the top of its file. Old code comments that point here («CONTEXT.md T6 P3», «Home order») mean `git show 1ca2fa4:CONTEXT.md`.

## Now

Website and app API are live (Vercel, Dublin). The Android app is ready as a test build (22; 19 was the first with the barcode scanner) and is not in Google Play. There is almost no traffic yet, by plan: **app first, then marketing.** 27 December 2026: 19,247 live offers, 71% with a price from another store.

| Store | How it is read |
|---|---|
| ΑΒ, Lidl, Μασούτης, My Market, Γαλαξίας, Market In | GitHub, every night, offers and catalogue; the paper leaflets of ΑΒ (`ab-leaflet.mjs`) and Lidl (`lib/lidl-leaflet.mjs`) too |
| Bazaar | GitHub, 04:30 and 09:30 Greek time, the whole shop at once: its cards mark what is in the leaflet, the banners of its home page hold the dates (`adapters/bazaar.mjs`) |
| Discount Markt | GitHub, 00:25 and 08:20 Greek time (`dm-leaflet.mjs`): its website shows half of the offers, with maker and clean photos, its paper leaflet all of them |
| Σκλαβενίτης | the owner's PC (Windows tasks, laptop asleep on the charger; they run the published version from their own copy, `.local-scratch/published`); only Greek connections are let in: GitHub gets a 403, and so does the PC while a VPN is on |

Paper leaflets are read by an ordinary program: the PDFs hold real text with its place on the page (`lib/pdf-page.mjs`). A leaflet whose own numbers do not hold together is not used (`troublesOf`): expect that when a store changes its design. Then the run is red (Lidl's keeps the offers of its website); Discount Markt's lets Claude read the pages once, on the owner's subscription. Κρητικός is retired (owner). Wolt only adds product details.

**A normal night (UTC):** imports 22:10–07:30 → product links, then shelves ~05:00 → «N καταστήματα / Φθηνότερο» counts and ranking 08:30 (each import also counts again what it touched: `scripts/lib/comparison-marks.mjs`) → every failed import runs once more 09:00 → 11:00 `data-check.yml` compares our data with the stores → 12:00 backup to Cloudflare R2, restored each time to prove it works. Vercel starts all of it on time (`lib/job-dispatch.ts`); GitHub's own timer comes hours late or not at all.

**The alarm** (`lib/alarm.ts` holds every limit): one e-mail to the owner when something is really broken, a reminder every three days, one when it is over. What mends itself the next night is never told. It needs `OWNER_EMAIL` at Vercel and GitHub; without it the run turns red instead.

## Learned the hard way

- **Look at the store before believing an old note, and count against its own leaflet.** «Discount Markt has nothing on its website» stood here for a month; Bazaar passed as «249 of 249» while 1,500 of its leaflet's prices stood in the app as ordinary ones. A label alone proves nothing: of Bazaar's 105 «Προσφορά» outside its leaflet our price history confirms 59.
- **An offer's price is not the regular price** (`lib/snapshot-seen.mjs`). The price history shows what was paid on each day (owner, 12-30); a price we cannot name is kept as `seen` (`price-timeline.ts`): its date and no label, never «συνήθως», never extended. On a store's offer page at the price it always has there (797 of Bazaar's 1,494 on 12-31): the nightly count writes the verdict `usual` and the app calls it a price, not an offer (`baseline-price.ts` `isAtUsualPrice`). **A price with a condition is not everybody's price:** Lidl Plus, ΑΒ Plus and «Μόνο online» are shown with their label and kept out of comparisons, alerts and history (`lib/offer-kinds.ts`).
- **Sold out online is not «offer over»** (`lib/off-the-list.mjs`). A store takes an item its e-shop has none of off every list, and until 12-31 our run then ended the offer and showed the dearer regular price (136 items of My Market in one night). Now My Market, Σκλαβενίτης, Market In and Lidl are asked on the item's own page, ΑΒ for its list with the unavailable ones (what its ordinary list leaves out is sold out; its field `available` is always true); such an offer says «Εξαντλημένο online». A printed last day alone keeps nothing: Γαλαξίας took 143 items off its shop on one day, and its leaflet had hardly any of them.
- **Every item has its own page unless a barcode or a checked link says otherwise.** The catalogue runs move items an old guess had filed elsewhere, with their history (`lib/item-homes.mjs`, at most 10% of a store at a time).
- **Comparisons:** links form groups, so one wrong link compares two products at every store. `link-truth.mjs` cuts every night what cannot be: barcodes or sizes that contradict, opposites («0%» and «5%»), two items of one store. Names mislead, barcodes do not. But a code that begins with 2 is a store's own scale number (`gtin.ts`), and one only our photo reader has seen counts when a store has given us another barcode of that maker (`photo-barcode-rules.ts`). Prices far apart are the quickest way to find what is left. A regular price its store has not listed for 10 days leaves the comparison.
- **Prices per kilo** are worked out from today's price and checked against the one the store prints (`pack-info.ts`, `offer-unit.ts`): total weight, detergents per wash, eggs per egg. A tin may state its weight with or without the water (`sameTin`). Where a product's size field contradicts its name, the name is right (`recordSize`). Γαλαξίας is the hard one: wholesale counts, cut-off names (the offer takes the product's whole name where a barcode links them, `lib/readable-name.mjs`), food by the kilo that does not say so, 1,13 € for «no price» (`lib/galaxias-*.mjs`).
- **Shelves** (`browse-tree.ts`, `shelf-aisles.ts`): the aisle where each store keeps an item corrects its name; one vote per store, a broad aisle alone decides nothing. An offer stands in the department of its product's shelf on every screen (`shelf-department.ts`). Aisles learn from the products on them, so one new word pulls neighbours along: list everything that moves and read it (`.local-scratch/shelf-diff/`: `places-now.mjs`, `moved-all.mjs`). The nightly run writes nothing when over 5% would change category; after a change of the rules run `backfill-browse.mts` once with `APPLY=1 FORCE=1`.
- **Photos:** only the item that IS the product gives it a photo: its barcode, the item it was made from, or the very same name and size (`lib/product-photos.mjs`). Leaflet items: the store's own website, another store's photo of the same product and maker, a whole one out of the leaflet, one with a corner missing only until something better appears (`photoRank`).
- **A site can close or break a page off halfway** (Σκλαβενίτης, My Market, 12-25): the first is told as such, the second is asked for again (`lib/polite-http.mjs`). Bazaar shows everyone a robot check now and then (12-27, some hours): we wait, the retry at 09:00 UTC read it whole. On 12-31 its shop showed 2,300 of its 6,300 products all day, each list «complete»: a reading far smaller than usual ends no offer (`isPartial`).
- **The home is filled per store,** or who follows one store sees half-empty rows (`lib/feed-sections.ts`); «Τα βασικά» go by shelf, not by a word in the name (`lib/weekly-essentials.ts`).
- **The free database** has a small allowance of fast processor time: after heavy work the same query takes 20 times longer until it recovers. Shared lists answer with the previous copy while a new one is built (`shared-list.ts`, `warm-lists.ts`). Web servers and importers share 15 connections: watch the imports for `ECHECKOUTTIMEOUT`.

## Next, in order

**The app is the top priority (owner).** Website-only work waits unless something is broken; data and API work counts when the app shows it. Agreed on 12-23, one at a time:

1. **Σκλαβενίτης without the laptop**, then its other areas: we read the list of one warehouse, ~7,700 products. Until then: VPN off at night.
2. **The barcode scanner** (`mobile/src/app/scan.tsx`, `lib/barcode-scan.ts`, `/api/v1/barcodes/[code]`) went out on 12-28 and has not been tried on a real phone: camera, bad light, the permission question, the keyboard. After that: what a shopper sees for a code no store publishes.
3. **The leaflets that are pictures.** Μασούτης' is read every day since 12-31 (06:30 UTC, after its catalogue): Windows' own text reader on a GitHub Windows machine (`paper-read.mjs`), then `masoutis-paper.mjs`, source `paper`. An item the site lists keeps the site's price; only the rest comes from paper, with the days printed on it, and only when the leaflet's own sums or two readings agree. December's leaflet: 113 offers added, 190 left out as uncertain, 16 minutes. January's is the first to check by hand. Γαλαξίας' two are PDFs with real text (`galaxias-paper.mjs`, last step of its nightly job; shared parts in `lib/paper-job.mjs`): of 401 prices in «Χρυσές Τιμές» 133 are in its shop too, 54 are certain and only on paper, 94 have a name that is drawn, not written (makers' own pages; the Windows reader could take them). A leaflet counts only while the shop still asks its prices (117 of 124; the Christmas toys had been cut again, so they stay out). Pages that print days of their own («18-19/12») give no offers. Market In's is out: pictures of 723×1024, the reader gets prices and makers but not the small names. My Market's adds nothing (1 of 19).
4. **ΑΒ's shelf offers** (`lib/ab-shelf.mjs`, source `shelf`). Its catalogue marks ~4,170 products «Μόνο» that its list of offers leaves out; about 1,900 of them did cost more within the month, and the app shows them at an ordinary price. The label AND our own older price make an offer. Written since 12-31 (`AB_SHELF=1` in the job; owner's yes): 1,896 in the trial run, 1,675 with a last day, 40 of 40 examples agree with our readings. Prices that fall with no label at all (Market In 226, Μασούτης 132): «Έπεσε η τιμή» is a decision for the owner.

Smaller things, when they fit:

- **Shelves:** big and small ones were read name by name on 12-24 and 12-25. Left: ~2,500 household goods without one (batteries, mugs, appliances, tights) and incontinence products need a shelf of their own, a layout question for the owner; «Γενικό καθάρισμα» (2,050 products), women's care and wine have no third level.
- **Barcodes (the owner's main item).** On sale without one, 12-23: My Market 5,648, ΑΒ 4,352, Market In 3,734, Σκλαβενίτης 3,313, Μασούτης 2,288. The stores' searches have answered every code we hold; only photos of the pack help now, and Lidl's product pages (`lib/lidl-codes.mjs`). Open Food Facts, loose Wolt names and the photos of Market In and ΑΒ gave nothing. ~14 ΑΒ items carry the barcodes of two products. **Offers with neither a barcode nor a comparison** (12-31: 4,491, one in five): over half have nothing alike at another store (own labels, household goods). For the rest `offer-twins.mjs` asks the judge every night (`lib/twin-candidates.ts`); the first 1,650 pairs were read by hand, 581 are the same item. The older links that rest on names were checked on 01-01, by the photos of the packs where there are any: 4,121 groups, about 70 wrong (bottle/can, refill/device, sibling products), and 20 more held together by a barcode a store or Wolt puts on two products (Σκλαβενίτης' mussels carried a whisky's). Two rules came out of it: a name a store uses for two of its items matches neither (`link-truth.ts`, rule 8), and a name brings an item one barcode only (`barcode-links.ts`).
- Remove the empty login tables and unused indexes (judge after 12-29); Zod 3 → 4.

## Waiting for the owner

- **Σκλαβενίτης was read whole on 12-30,** started by hand after a week behind a VPN. Every night it needs the laptop on its charger and a Greek connection; its offers run out two weeks after the last reading.
- The big batch and the code review went live on 12-27; what nobody could check: `.local-scratch/reports/review10x-2026-12-26.md`.
- Google Play account ($25) and 12 Android testers for 14 days in a row: the longest wait before launch. Drafts: `.local-scratch/play/`.
- In Supabase: replace the publishable key, or switch the Data API off (nothing of ours uses it).
- Supabase Pro ($25/month): **not now** (no budget). Bring it up when real users arrive, when the database passes 450 of its 500 MB (394 on 12-24, about 1 MB more a day; the alarm tells; `rebuild-indexes.mjs` wins some back), or when Supabase sends a warning.
- An always-on small computer at home for Σκλαβενίτης, or keep the laptop.
- Names are cut after three lines on cards two across; a fourth line changes the layout.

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
- After a quiet spell the server needs a few seconds to wake; a timer inside the database prevents it (`ensure-keep-awake.mjs`, `OFF=1` removes it). GitHub's own timer is too late for that.
- The robots.txt of My Market and of ΑΒ ask automated visitors not to use their search, My Market's also not to sort or filter its lists, Bazaar's not to sort its lists or change their length; nothing of ours does. Product and list pages are allowed.
- My Market's list of offers leaves some out, which its department pages show with the same card and regular price (12-27: 5,544 in the list, 5,860 in the departments). So the importer reads the departments too, every time (`lib/mymarket-departments.mjs`), and ends offers only when it read them whole. On Monday nights some new offers stand in the list with the sign still blank (138 on 12-28): they count as read and are not shown.
- Σκλαβενίτης and Market In print no barcodes on their pages, Discount Markt no barcodes and no item codes. Market In and Lidl have no barcode search. My Market's search put one cream cheese on 41 barcodes: an item with more than 8 proves nothing (`usableBarcodes`).
- Testers: six personas with their own phone (`.local-scratch/testers/`, `BRIEF.md`); their phones block every write to the live database. Round 9 (12-31): 6 to 7 out of 10; what they found and what became of it: `r9-SUMMARY.md` there.
