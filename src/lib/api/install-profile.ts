// The body of POST /api/v1/installs — what the app tells us about an install
// whose owner accepted «στατιστικά χρήσης». Short, bounded strings only: no
// free text from the shopper, nothing that names them.
import { z } from 'zod';

const short = (n: number) => z.string().trim().max(n);

export const InstallProfile = z.object({
  sessionId: z.string().trim().min(8).max(64),
  platform: z.enum(['android', 'ios', 'web']),
  osVersion: short(32).optional(),
  deviceBrand: short(48).optional(),
  deviceModel: short(64).optional(),
  appVersion: short(32).optional(),
  locale: short(16).optional(),
  textSize: z.enum(['normal', 'large']).optional(),
  theme: z.enum(['system', 'light', 'dark']).optional(),
  myChains: z.array(short(32).min(1)).max(30).optional(),
  onlyMine: z.boolean().optional(),
  // «You may note my area»: sent by the website after a yes to the message that lists it. The app
  // does not send it: its own text says «χωρίς τοποθεσία».
  area: z.boolean().optional(),
});

/**
 * Country / region / city as the host works them out from the connection, e.g. «GR / I / Athens».
 * Rough: a phone on mobile data often appears in the city where its network comes out.
 * The position and the IP are never read or stored.
 */
export function areaOf(headers: Headers): string | null {
  const part = (name: string) => {
    const v = headers.get(`x-vercel-ip-${name}`) ?? '';
    try { return decodeURIComponent(v).trim(); } catch { return v.trim(); }
  };
  const country = part('country');
  return country ? [country, part('country-region') || '-', part('city') || '-'].join(' / ').slice(0, 96) : null;
}

export type InstallProfileInput = z.infer<typeof InstallProfile>;
