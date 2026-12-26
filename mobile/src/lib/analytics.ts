// Usage statistics, mirroring the website's track-event schema
// (src/actions/track-event.ts). Two modes (lib/analytics-mode.ts): identified
// after the shopper accepted, otherwise anonymous — no id, nothing read from
// or written to the device — and only while the server's kill switch
// (/api/v1/meta analytics.anonymous) says so. Failures are swallowed:
// analytics must never break or slow the app.
import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { API_BASE } from './api';
import { getSettings, updateSettings } from './settings';
import { analyticsMode, isAnonymousAllowed, type AnalyticsMode } from './analytics-mode';

// Current mode, from the shopper's choice and the server switch.
export const currentMode = (): AnalyticsMode => analyticsMode(getSettings().consent, isAnonymousAllowed());

export type EventType =
  | 'deal_click' | 'leaflet_click' | 'list_add' | 'list_remove'
  | 'page_view' | 'search' | 'filter' | 'store_select'
  | 'favorite' | 'unfavorite' | 'outbound_click' | 'consent_choice';

export type EventFields = {
  supermarket?: string;
  discountId?: string;
  leafletId?: string;
  category?: string;
  position?: number;
  page?: string;
  query?: string;
  resultCount?: number;
  context?: 'mine' | 'other';
};

const SID_KEY = 'analytics.sid';
// Day the install profile was last sent (lib/install-profile). Consent only.
export const PROFILE_DAY_KEY = 'analytics.profileDay';
let sid: string | null = null;

function uuid() {
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    return (c === 'x' ? r : (r & 3) | 8).toString(16);
  });
}

// Random per-install id, created only once the shopper accepted.
export async function sessionId(): Promise<string | null> {
  // Never read or create the id without consent.
  if (getSettings().consent !== 'accepted') return null;
  if (sid) return sid;
  // «Ναι» asks twice at once (the event, the install profile): one id for both.
  sidPromise ??= readOrCreateSid().finally(() => {
    sidPromise = null;
  });
  return sidPromise;
}

let sidPromise: Promise<string | null> | null = null;
async function readOrCreateSid(): Promise<string | null> {
  // «Όχι» can come between two steps: then nothing is created or kept.
  const agreed = () => getSettings().consent === 'accepted';
  try {
    let v = await AsyncStorage.getItem(SID_KEY);
    if (!agreed()) return null;
    if (!v) {
      v = uuid();
      await AsyncStorage.setItem(SID_KEY, v);
      if (!agreed()) return null; // forgetSession has removed it after this write
    }
    return (sid = v);
  } catch {
    return null;
  }
}

function forgetSession() {
  sid = null;
  AsyncStorage.removeItem(SID_KEY).catch(() => {});
  AsyncStorage.removeItem(PROFILE_DAY_KEY).catch(() => {});
}

export function track(eventType: EventType, fields: EventFields = {}) {
  if (currentMode() === 'off') return;
  void send(eventType, fields);
}

async function send(eventType: EventType, fields: EventFields) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 4000);
  try {
    const mode = currentMode();
    // Anonymous: no id, and storage is not touched at all.
    const id = mode === 'identified' ? await sessionId() : null;
    // Consent may have changed while the id was being read: drop the event.
    if (mode === 'off' || currentMode() !== mode) return;
    await fetch(`${API_BASE}/api/v1/events`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ eventType, ...fields, ...(id ? { sessionId: id } : {}), platform: Platform.OS }),
      signal: ctrl.signal,
    });
  } catch {
    /* fire-and-forget */
  } finally {
    clearTimeout(timer);
  }
}

// The shopper's answer, from onboarding, the Αρχική card or Ρυθμίσεις.
// Accepting stores the choice, sends the event and the install profile;
// rejecting stores it, deletes the install id and the day-stamp of the profile,
// and counts the choice anonymously (no id) when the server allows it.
export function setConsentChoice(value: 'accepted' | 'rejected', page: string) {
  updateSettings({ consent: value });
  if (value === 'accepted') {
    track('consent_choice', { page, query: value });
    void import('./install-profile').then((m) => m.sendInstallProfile(true)).catch(() => {});
  } else {
    forgetSession();
    track('consent_choice', { page, query: value });
  }
}
