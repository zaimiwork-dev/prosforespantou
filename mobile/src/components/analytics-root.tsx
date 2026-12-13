// Mounted once in the root layout: one page_view per screen change, the
// server's anonymous-statistics switch (via /meta) loaded early, and the
// once-a-day install profile for shoppers who accepted.
import { useEffect, useRef } from 'react';
import { usePathname } from 'expo-router';
import { track } from '@/lib/analytics';
import { sendInstallProfile } from '@/lib/install-profile';
import { screenView } from '@/lib/route-name';
import { useMeta } from '@/lib/chains';
import { useSettings } from '@/lib/settings';

export function AnalyticsRoot() {
  // Loads /meta (also cached for the screens) so the anonymous switch is known
  // before the first screens' views.
  const { meta } = useMeta();
  const pathname = usePathname();
  const { consent } = useSettings();
  const anonymous = meta?.analytics?.anonymous === true;

  // One view per route change. The key (not the effect) is what de-dupes, so
  // a re-render or a settings change never fires the same screen twice. A view
  // that arrives before the mode is known is held until it is.
  const last = useRef<string | null>(null);
  useEffect(() => {
    const v = screenView(pathname);
    if (!v) return;
    if (last.current === pathname) return;
    if (consent !== 'accepted' && !anonymous) return;
    last.current = pathname;
    track('page_view', v);
  }, [pathname, consent, anonymous]);

  useEffect(() => {
    if (consent === 'accepted') void sendInstallProfile();
  }, [consent]);

  return null;
}
