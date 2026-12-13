// The body of POST /api/v1/installs — what the app tells us about an install
// whose owner accepted «στατιστικά χρήσης». Short, bounded strings only: no
// free text from the shopper, nothing that names or locates them.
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
});

export type InstallProfileInput = z.infer<typeof InstallProfile>;
