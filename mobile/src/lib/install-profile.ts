// The install profile (owner decision 2026-12-13): what phone and app version
// this is, its language, text size, theme and chosen stores, so we know which
// screens and devices to build for. Sent ONLY while the shopper has accepted
// «στατιστικά χρήσης», keyed by the same random install id as the events — at
// most once a day, and right after they accept. No name, email, location or
// phone identifiers. Withdrawing consent deletes the id and the day-stamp
// (analytics.ts). Server: POST /api/v1/installs.
import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Device from 'expo-device';
import Constants from 'expo-constants';
import { API_BASE } from './api';
import { PROFILE_DAY_KEY, sessionId } from './analytics';
import { getSettings } from './settings';

const today = () => new Date().toISOString().slice(0, 10);

function clip(v: string | null | undefined, n: number): string | undefined {
  return v ? v.slice(0, n) : undefined;
}

export async function sendInstallProfile(force = false): Promise<void> {
  if (getSettings().consent !== 'accepted') return;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 5000);
  try {
    const day = today();
    if (!force && (await AsyncStorage.getItem(PROFILE_DAY_KEY)) === day) return;
    const id = await sessionId();
    if (!id || getSettings().consent !== 'accepted') return;
    const s = getSettings();
    const res = await fetch(`${API_BASE}/api/v1/installs`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        sessionId: id,
        platform: Platform.OS,
        osVersion: clip(Device.osVersion, 32),
        deviceBrand: clip(Device.brand, 48),
        deviceModel: clip(Device.modelName, 64),
        appVersion: clip(Constants.expoConfig?.version, 32),
        locale: clip(Intl.DateTimeFormat().resolvedOptions().locale, 16),
        textSize: s.textSize,
        theme: s.appearance,
        myChains: s.myChains.slice(0, 30),
        onlyMine: s.onlyMine,
      }),
      signal: ctrl.signal,
    });
    // Consent may have been withdrawn while sending: do not re-stamp the day.
    if (res.ok && getSettings().consent === 'accepted') await AsyncStorage.setItem(PROFILE_DAY_KEY, day);
  } catch {
    /* fire-and-forget */
  } finally {
    clearTimeout(timer);
  }
}
