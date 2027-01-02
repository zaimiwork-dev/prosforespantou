# Instructions for any agent working here

Προσφορές Παντού: every offer of the Greek supermarkets in one place, with a comparison across stores. A website (this folder), a phone app (`mobile/`) and the importers that fill the database every night.

**Start here:** read [CONTEXT.md](CONTEXT.md) (two pages: what is live, what is next, what waits for the owner). [APP_PLAN.md](APP_PLAN.md) and [mobile/TEAM.md](mobile/TEAM.md) cover the app. [PHASES.md](PHASES.md) is history.

## What must always be true

1. **Prices and comparisons are facts.** Never show a price, date, discount or «same product» we cannot back up. A missing comparison is better than a wrong one. A barcode from the store (its data, its search, or printed on its own photo) is proof; a name match or an AI answer is not.
2. **`Discount.source` keeps importers apart.** Every read or write that belongs to one importer filters by `(supermarket, source)`. Otherwise one store's run ends another's offers.
3. **`Discount.updatedAt` means «the store still had this offer at this moment».** It is shown to shoppers as «ελέγχθηκε …» and decides which offers end. Only importers may move it. Values we compute go through `src/scripts/lib/update-offers.mjs` or raw SQL, never Prisma `update()` (it moves the date).
4. **Offers are switched off (`isActive: false`), never deleted.** Clicks and price history depend on them.
5. **No matcher or AI creates products** from a «new» verdict; unclear items go to the review list. Read [adapters/CONTRACT.md](src/scripts/adapters/CONTRACT.md) before touching an importer.
6. **A partial read never ends offers.** An importer that did not see the whole list must fail loudly instead.
7. **No disguise.** We do not get around bot protection (stealth browsers, residential proxy networks). If a store refuses us, we say so and look for another legal source.
8. **New table → run `node src/scripts/lock-public-api.mjs`** (add `APPLY=1` to lock). Supabase opens every new table to the public internet by default.

## Working with the owner

- Plain words, honest numbers. Say what failed and what was not checked. Their experience of the app beats a database query.
- One big item at a time, finished and checked before the next. Never change a layout without asking.
- The screens: Greek, short, **no emoji**, line icons only (`src/components/Icons.js`, `CategoryIcon.js`), prices as `1,99 €`, text readable for a 70-year-old.
- Commit, push and database changes on the live site need the owner's yes. A push to `main` publishes the website.
- The repo is public: no keys, personal data or private notes in it.

## Commands

```bash
npm run test:run          # tests, ~4 s
npm run lint
npx tsc --noEmit          # 0 errors expected
npm run build             # must be green before every commit
cd mobile && npx tsc --noEmit && npm run lint && npm test
```

CI runs all of these on every push. App test build: `gh workflow run build-android.yml` (~27 min).

**Importers** run in GitHub Actions, started by Vercel crons (`src/lib/job-dispatch.ts` → `scrape-chains.yml`). One job by hand: `gh workflow run scrape-chains.yml -f chain=<job> -f limit=N`. Check them there, not here: Groq and ab.gr refuse this PC. Σκλαβενίτης is the opposite: it refuses GitHub, so Windows tasks on the owner's PC run it (`scripts/windows/`).

**Database changes:** there are no migrations and port 5432 cannot be reached from this PC. Write a small idempotent script (examples: `src/scripts/ensure-*.mjs`), mirror it in `prisma/schema.prisma`, then `npx prisma generate` and delete `.next`.

## Code

- **Next.js 16.5: read `node_modules/next/dist/docs/` before using an API**; much differs from what you remember.
- Website components are `.js`, `src/lib` and `src/actions` are `.ts`, styling is plain CSS in `src/app/globals.css`. No migrations of style while doing something else.
- Database client: only `src/lib/prisma.ts`, never `new PrismaClient()`. In `.mjs` scripts load dotenv first, then `await import('../lib/prisma.ts')`.
- Server actions (`src/actions/`): `Sentry.withServerActionInstrumentation`, Zod `safeParse`, `{ success: false, error }` instead of throwing, `requireAdmin()` first in admin actions, `checkRateLimit` in public ones, `revalidateTag('deals:default', 'max')` after changing offers.
- The app API (`src/app/api/v1/`) only grows: installed phones keep calling the old shape.
- What strangers can send has a limit: a public route reads its body with `readJson` and counts calls with `rateLimited`; a new row in a table without an account asks `dayRoom` first; a public server action that reads lists asks `tooManyCalls` (`src/lib/action-limit.ts`) and checks every argument; a form that sends email asks `formMailRoom` and answers the same whoever owns the address. A script that opens `pg` itself passes `ssl: dbSsl()`. In a workflow, `npm ci` gets no keys.
- On `/catalog`, count products in full-catalogue mode and offers in offer mode; do not mix them.
- A list every shopper sees the same goes through `sharedList` (`src/lib/shared-list.ts`), not a bare `unstable_cache`, and is never read inside another one. A list on a first screen also goes into `src/lib/warm-lists.ts`.
- Measure before and after. Test against live data read-only, or inside a transaction that rolls back.
- Walk through pages on a local copy (`npm run build`, `npx next start -p 3123`), not on the live site: Vercel's free plan pauses it after 4 hours of computing in 30 days. Live, only a short look after a publish.

## Ending a session

Update [CONTEXT.md](CONTEXT.md) by **replacing** what changed, not by adding a dated block on top. It stays under two pages; git keeps the history.
