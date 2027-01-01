// Shared plumbing for the app API (/api/v1/…). See lib/api/deal-card.ts for
// the contract rules (additive-only within v1).
import { NextResponse } from 'next/server';
import { checkRateLimit } from '@/lib/rate-limit';

// Listings change at most every few minutes (the data functions already cache
// for 300 s under the `deals:default` tag), so let Vercel's edge answer
// repeat requests too: a launch-day spike of app opens then costs one
// database query per 5 minutes per distinct URL, not one per phone.
export const CDN_CACHE = 'public, s-maxage=300, stale-while-revalidate=600';

// Public, read-only offer data: any origin may read it. Phones ignore CORS;
// this is for the browser preview of the app (expo start --web) that the
// team uses to check screens, and costs nothing — the same data is on the
// public site.
const CORS = { 'Access-Control-Allow-Origin': '*' };

// `cache` null = nobody keeps it. For personal answers, and for one that came out
// empty: the actions turn a failed read into an empty list, and the edge would
// show it to everybody for up to 15 minutes.
export function ok(data: unknown, cache: string | null = CDN_CACHE) {
  return NextResponse.json(data, {
    headers: { ...CORS, 'Cache-Control': cache ?? 'no-store' },
  });
}

// Server-Timing: how long each named step took, in ms. Readable with
// `curl -D -` and in browser dev tools, so "why is this endpoint slow" has an
// answer without server logs. On 2026-11-15 this is what showed the suggest
// index being rebuilt on every call (700–900 ms) while matching took 8 ms.
export function timed<R extends NextResponse>(res: R, steps: Record<string, number>): R {
  res.headers.set(
    'Server-Timing',
    Object.entries(steps).map(([name, ms]) => `${name};dur=${ms.toFixed(1)}`).join(', '),
  );
  return res;
}

// CORS preflight for the endpoints that take a JSON body (POST/PATCH/DELETE:
// the phone's own «Ειδοποίησέ με» data). Phones never send one; the browser
// preview of the app (expo start --web) does, and was blocked without it.
export function preflight() {
  return new NextResponse(null, {
    status: 204,
    headers: {
      ...CORS,
      'Access-Control-Allow-Methods': 'GET, POST, PATCH, DELETE, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, Accept',
      'Access-Control-Max-Age': '86400',
    },
  });
}

export function fail(status: number, error: string) {
  return NextResponse.json({ error }, { status, headers: { ...CORS, 'Cache-Control': 'no-store' } });
}

export function clientIp(req: Request): string {
  const fwd = req.headers.get('x-forwarded-for');
  return (fwd ? fwd.split(',')[0].trim() : req.headers.get('x-real-ip')) || 'unknown';
}

// Per-IP guard for endpoints that reach the database on every call (search,
// anything uncached). Generous: mobile carriers put many phones behind one IP.
export function rateLimited(req: Request, bucket: string, max = 120): boolean {
  return !checkRateLimit(`api:${bucket}:${clientIp(req)}`, max, 60_000);
}

// A JSON body up to `max` bytes; null for a longer one, or for one that is no JSON (the
// schema then refuses it). Zod looks at every element of a list before it says «too many»:
// one 4 MB request took a gigabyte of the server's memory (measured 2027-01-01).
export async function readJson(req: Request, max = 32_000): Promise<unknown> {
  if (Number(req.headers.get('content-length')) > max) return null;
  try {
    const text = await req.text();
    return Buffer.byteLength(text) > max ? null : JSON.parse(text);
  } catch {
    return null;
  }
}

// Query-string helpers: absent or blank means "not given".
export function param(url: URL, name: string): string | undefined {
  const v = url.searchParams.get(name);
  return v != null && v.trim() !== '' ? v.trim() : undefined;
}
