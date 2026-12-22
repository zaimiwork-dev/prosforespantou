# Prosfores Pantou (Προσφορές Παντού)

A single-entry point aggregator for Greek supermarket deals. Instead of checking individual apps or printed leaflets, shoppers can search current offers from nine chains (AB Vassilopoulos, Lidl, Sklavenitis, Masoutis, My Market, Bazaar, Galaxias, Market In, Discount Markt) in one place.

## Architecture & Tech Stack

This project is built with a modern, high-performance web stack and an AI-driven data pipeline:

*   **Frontend:** Next.js 16 (App Router) + React 19 + Turbopack.
*   **Backend:** Next.js Server Actions with Zod validation and Sentry instrumentation.
*   **Database:** PostgreSQL (Supabase) managed by Prisma 7 (Driver Adapter pattern).
*   **State:** Zustand for persistent shopping lists.
*   **Scraping:** one adapter per chain and a shared importer, run nightly in GitHub Actions.
*   **Phone app:** Expo (React Native) in `mobile/`.

## The Data Pipeline

1.  **Adapters** (`src/scripts/adapters/*`, contract in `CONTRACT.md`) read one chain's offers and catalogue.
2.  **Shared importer** writes offers and price history, and links an item to a product by barcode first, then by a reviewed match.
3.  **Review list:** anything unclear waits for a person in the admin panel. Nothing creates products on a guess.

## Getting Started

### Prerequisites
*   Node.js (v24+)
*   Git Bash (if on Windows)
*   A PostgreSQL database (we use Supabase)

### Installation

1.  Clone the repository and install dependencies:
    ```bash
    npm install
    ```
2.  Set up your environment variables by copying `.env.local.example` (or configure your `.env.local` directly with your database URLs, `GROQ_API_KEY`, etc.).
3.  Sync the database schema (Do NOT use `prisma migrate`):
    ```bash
    npx prisma db push
    npx prisma generate
    rm -rf .next
    ```
4.  Start the development server:
    ```bash
    npm run dev
    ```

## Developer Guidelines

*   **Database Changes:** Always run `npx prisma db push && npx prisma generate && rm -rf .next` after modifying `prisma/schema.prisma`.
*   **Styling:** The project primarily uses Vanilla CSS (`globals.css`) and inline styles. (Tailwind is installed but its use is restricted/experimental).
*   **Server Actions:** All data mutations must happen via Server Actions wrapped in `Sentry.withServerActionInstrumentation`.

For a full breakdown of the project phases and current context, read [CONTEXT.md](./CONTEXT.md) and [PHASES.md](./PHASES.md).
