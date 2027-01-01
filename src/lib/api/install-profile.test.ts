import { describe, it, expect } from 'vitest';
import { areaOf, InstallProfile } from './install-profile';

const ok = { sessionId: '3f2b8c1e-aaaa-4bbb-8ccc-123456789abc', platform: 'android' as const };

describe('InstallProfile', () => {
  it('accepts the minimum and a full profile', () => {
    expect(InstallProfile.safeParse(ok).success).toBe(true);
    expect(
      InstallProfile.safeParse({
        ...ok, osVersion: '14', deviceBrand: 'samsung', deviceModel: 'SM-A546B', appVersion: '1.0.0',
        locale: 'el-GR', textSize: 'large', theme: 'dark', myChains: ['lidl', 'ab'], onlyMine: true,
      }).success,
    ).toBe(true);
  });

  it('needs an install id and a known platform', () => {
    expect(InstallProfile.safeParse({ platform: 'android' }).success).toBe(false);
    expect(InstallProfile.safeParse({ ...ok, platform: 'windows' }).success).toBe(false);
    expect(InstallProfile.safeParse({ ...ok, sessionId: 'x' }).success).toBe(false);
  });

  it('rejects oversized or wrongly typed fields', () => {
    expect(InstallProfile.safeParse({ ...ok, deviceModel: 'x'.repeat(100) }).success).toBe(false);
    expect(InstallProfile.safeParse({ ...ok, textSize: 'huge' }).success).toBe(false);
    expect(InstallProfile.safeParse({ ...ok, myChains: Array(31).fill('a') }).success).toBe(false);
    expect(InstallProfile.safeParse({ ...ok, onlyMine: 'yes' }).success).toBe(false);
  });

  it('drops unknown keys instead of storing them', () => {
    const r = InstallProfile.safeParse({ ...ok, email: 'a@b.gr' });
    expect(r.success && 'email' in r.data).toBe(false);
  });
});

it('the area is the city the connection shows, never a position', () => {
  const h = (o: Record<string, string>) => areaOf(new Headers(o));
  expect(h({ 'x-vercel-ip-country': 'GR', 'x-vercel-ip-country-region': 'B', 'x-vercel-ip-city': 'Thessalon%C3%ADki', 'x-vercel-ip-latitude': '40.64' })).toBe('GR / B / Thessaloníki');
  expect(h({ 'x-vercel-ip-country': 'GR', 'x-vercel-ip-city': '%' })).toBe('GR / - / %');
  expect(h({ 'x-forwarded-for': '1.2.3.4' })).toBeNull();
});
