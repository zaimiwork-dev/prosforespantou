// POST /api/v1/installs — the app's install profile (device model, OS and app
// version, language, text size, theme, chosen stores), sent at most once a day
// and ONLY after the shopper accepted «στατιστικά χρήσης» (owner decision
// 2026-12-13; mobile/src/lib/install-profile.ts). Keyed by the same random
// install id the app sends with its events. No IP or user agent is stored.
// The website sends the same for a visitor who said yes to its cookie message, with platform
// «web»: phone/tablet/computer as the brand, the browser as the version (src/lib/visit-sync.js).
// Table: src/scripts/ensure-app-installs.mjs.
import * as Sentry from '@sentry/nextjs';
import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { dayRoom } from '@/lib/day-room';
import { areaOf, InstallProfile } from '@/lib/api/install-profile';
import { fail, rateLimited, preflight, readJson } from '@/lib/api/respond';

const CORS = { 'Access-Control-Allow-Origin': '*' };

export async function POST(req: Request) {
  if (rateLimited(req, 'installs', 30)) return fail(429, 'too many requests');
  const parsed = InstallProfile.safeParse(await readJson(req));
  if (!parsed.success) return fail(400, 'invalid profile');
  const d = parsed.data;
  const now = new Date();
  const fields = {
    platform: d.platform,
    osVersion: d.osVersion ?? null,
    deviceBrand: d.deviceBrand ?? null,
    deviceModel: d.deviceModel ?? null,
    appVersion: d.appVersion ?? null,
    locale: d.locale ?? null,
    textSize: d.textSize ?? null,
    theme: d.theme ?? null,
    myChains: d.myChains ?? [],
    onlyMine: d.onlyMine ?? null,
    area: d.area ? areaOf(req.headers) : undefined, // undefined: not written
    lastSeenAt: now,
  };
  try {
    if (!await dayRoom('appInstall')) return fail(429, 'too many requests');
    await prisma.appInstall.upsert({
      where: { sessionId: d.sessionId },
      create: { sessionId: d.sessionId, ...fields },
      update: fields,
    });
    return NextResponse.json({ ok: true }, { status: 202, headers: { ...CORS, 'Cache-Control': 'no-store' } });
  } catch (error) {
    Sentry.captureException(error);
    return fail(500, 'install unavailable');
  }
}

export const OPTIONS = preflight;
