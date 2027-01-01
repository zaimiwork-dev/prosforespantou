// Sends what lib/visit-facts reads, only for a visitor who said yes to the message that
// lists it (agreedToAll): the visit's source once per visit, the device once a day.
// The device goes to the same place as the app's (POST /api/v1/installs, platform «web»);
// the fields are the app's, so a browser is written where the app writes its own version.
'use client';

import { agreedToAll, agreedToArea, DEVICE_DAY_KEY, onConsentChange } from '@/lib/consent';
import { getSessionId } from '@/lib/session-id';
import { useShoppingListStore } from '@/lib/store';
import { getTextSize } from '@/lib/text-size';
import { track } from '@/lib/track';
import { deviceOf, routeOf, sourceOf } from '@/lib/visit-facts';

async function sendDevice() {
  const day = new Date().toISOString().slice(0, 10);
  if (localStorage.getItem(DEVICE_DAY_KEY) === day) return;
  const hints = await navigator.userAgentData?.getHighEntropyValues?.(['model', 'platformVersion']).catch(() => ({})) ?? {};
  // They may have said no while the browser was answering.
  const sessionId = agreedToAll() ? getSessionId() : null;
  if (!sessionId) return;
  const d = deviceOf(navigator.userAgent, hints, navigator.maxTouchPoints);
  const res = await fetch('/api/v1/installs', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      sessionId,
      platform: 'web',
      osVersion: d.system?.slice(0, 32),
      deviceBrand: d.kind,
      deviceModel: [d.model, `${window.screen.width}x${window.screen.height}`].filter(Boolean).join(' ').slice(0, 64),
      appVersion: d.browser?.slice(0, 32),
      locale: navigator.language?.slice(0, 16),
      textSize: getTextSize(),
      theme: window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light',
      // The server reads the area from the connection; the browser is not asked for a position.
      area: agreedToArea() || undefined,
      myChains: useShoppingListStore.getState().preferredStores.slice(0, 30),
    }),
  });
  if (res.ok && agreedToAll()) localStorage.setItem(DEVICE_DAY_KEY, day);
}

export function startVisitSync() {
  // Kept in page memory only, and only sent after a yes: by then the address has moved on.
  const first = { page: routeOf(window.location.pathname), ...sourceOf(document.referrer, window.location.search, window.location.hostname) };
  // A page loaded again is not another visit.
  let told = first.source === null || performance.getEntriesByType('navigation')[0]?.type !== 'navigate';
  const run = () => {
    if (!agreedToAll()) return;
    if (!told) {
      told = true;
      track({ eventType: 'visit', page: first.page, category: first.source, query: first.campaign ?? undefined });
    }
    sendDevice().catch(() => {}); // statistics never break the page
  };
  run();
  return onConsentChange(run);
}
