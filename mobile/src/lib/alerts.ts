// «Ειδοποίησέ με» on the phone (owner 2026-11-23: alerts on any product, when
// it goes on offer anywhere, gets cheaper, or reaches the person's price).
// No login: the phone registers once (POST /api/v1/devices) and keeps the
// returned id on the device — it is the key to its own watches. Notification
// permission is asked only when the person first taps «Ειδοποίησέ με», never
// at start-up. The server decides and sends (src/scripts/fire-product-watches.mjs).
import { useSyncExternalStore } from 'react';
import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import Constants from 'expo-constants';
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import { AndroidImportance } from 'expo-notifications';
import { api, ApiError, type WatchRequest, type WatchView } from './api';
import { getSettings, settingsLoaded, subscribeSettings } from './settings';

const DEVICE_KEY = 'prosfores-pantou:device:v1';
export const ALERT_CHANNEL = 'alerts';

let deviceId: string | null = null;
let devicePromise: Promise<string> | null = null;

/** The phone's id on the server, registering it on first use. */
export function ensureDevice(): Promise<string> {
  if (deviceId) return Promise.resolve(deviceId);
  devicePromise ??= (async () => {
    const saved = await AsyncStorage.getItem(DEVICE_KEY).catch(() => null);
    if (saved) return (deviceId = saved);
    const platform = Platform.OS === 'ios' ? 'ios' : Platform.OS === 'android' ? 'android' : 'web';
    const { deviceId: id } = await api.registerDevice(platform);
    await AsyncStorage.setItem(DEVICE_KEY, id).catch(() => {});
    return (deviceId = id);
  })().finally(() => { devicePromise = null; });
  return devicePromise;
}

export type NotificationState = 'on' | 'denied' | 'unavailable';

/**
 * Ask for notification permission and hand the push token to the server.
 * 'unavailable' = this phone/build cannot receive pushes (web preview, an
 * emulator without Google services, or a build before push was configured);
 * the watch still exists and the website/email side still works.
 */
export async function enableNotifications(): Promise<NotificationState> {
  if (Platform.OS === 'web' || !Device.isDevice) return 'unavailable';
  try {
    if (Platform.OS === 'android') {
      await Notifications.setNotificationChannelAsync(ALERT_CHANNEL, {
        name: 'Ειδοποιήσεις τιμών',
        importance: AndroidImportance.DEFAULT,
      });
    }
    let { status } = await Notifications.getPermissionsAsync();
    if (status !== 'granted') status = (await Notifications.requestPermissionsAsync()).status;
    if (status !== 'granted') return 'denied';
    const projectId = Constants.expoConfig?.extra?.eas?.projectId as string | undefined;
    const token = await Notifications.getExpoPushTokenAsync(projectId ? { projectId } : undefined);
    await api.setPushToken(await ensureDevice(), token.data);
    return 'on';
  } catch {
    return 'unavailable';
  }
}

// ── Watches: a small module-level store the screens subscribe to ─────────────
// The last list the server confirmed is kept on the phone (2026-12-19, persona
// test r8, Νίκος: a cold server's failed load showed «Δεν έχεις αγαπημένα
// ακόμα» and every heart empty — «the app lost my coffee»). It shows at once
// on the next start; `failed` = the last refresh did not reach the server.
const WATCHES_KEY = 'prosfores-pantou:watches:v1';
let watches: WatchView[] = [];
let loaded = false;
let failed = false;
let restored: Promise<void> | null = null;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());
const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };
const persist = () => { void AsyncStorage.setItem(WATCHES_KEY, JSON.stringify(watches)).catch(() => {}); };

function restore(): Promise<void> {
  restored ??= (async () => {
    const raw = await AsyncStorage.getItem(WATCHES_KEY).catch(() => null);
    if (!raw || loaded) return; // a server answer came first: it wins
    try {
      const list = JSON.parse(raw);
      if (Array.isArray(list) && list.length > 0) {
        watches = list;
        loaded = true;
        emit();
      }
    } catch {
      // unreadable: the server's answer replaces it
    }
  })();
  return restored;
}

export async function refreshWatches(): Promise<void> {
  await restore();
  const saved = deviceId ?? (await AsyncStorage.getItem(DEVICE_KEY).catch(() => null));
  if (!saved) {
    // Never watched anything: nothing to ask the server.
    loaded = true;
    failed = false;
    emit();
    return;
  }
  deviceId = saved;
  try {
    watches = (await api.watches(saved)).watches;
    failed = false;
    persist();
  } catch (e) {
    if (e instanceof ApiError && e.status === 404) {
      // The server knows no such phone: nothing is followed from it.
      watches = [];
      failed = false;
      persist();
    } else {
      failed = true;
      throw e;
    }
  } finally {
    loaded = true;
    emit();
  }
  // Stores changed while the list was not loaded (another session).
  if (settingsLoaded()) await syncWatchStores(getSettings().myChains).catch(() => {});
}

const storesKey = (chains: string[]) => [...new Set(chains)].sort().join(',');

// A «Μόνο στα καταστήματά μου» watch follows the shopper's stores: when they
// change them in Ρυθμίσεις, those watches are saved again with the new list
// (no stores left = every store). Watches set to every store are untouched.
export async function syncWatchStores(myChains: string[]): Promise<void> {
  const key = storesKey(myChains);
  const stale = watches.filter((w) => (w.chains?.length ?? 0) > 0 && storesKey(w.chains) !== key);
  for (const w of stale) {
    await saveWatch({ chain: w.chain, code: w.code, onOffer: w.onOffer, onDrop: w.onDrop, targetPrice: w.targetPrice, chains: key ? key.split(',') : [] });
  }
}

let lastStores: string | null = settingsLoaded() ? storesKey(getSettings().myChains) : null;
subscribeSettings(() => {
  if (!settingsLoaded()) return;
  const key = storesKey(getSettings().myChains);
  if (lastStores === null) {
    lastStores = key; // storage just read: nothing changed
    return;
  }
  if (key === lastStores) return;
  lastStores = key;
  if (loaded) void syncWatchStores(getSettings().myChains).catch(() => {});
});

export async function saveWatch(req: WatchRequest): Promise<WatchView> {
  const id = await ensureDevice();
  const { watch } = await api.watch(id, req);
  watches = [watch, ...watches.filter((w) => w.id !== watch.id)];
  persist();
  emit();
  return watch;
}

export async function removeWatch(watchId: string): Promise<void> {
  const id = await ensureDevice();
  await api.unwatch(id, watchId);
  watches = watches.filter((w) => w.id !== watchId);
  persist();
  emit();
}

export function useWatches() {
  const list = useSyncExternalStore(subscribe, () => watches, () => watches);
  const isLoaded = useSyncExternalStore(subscribe, () => loaded, () => loaded);
  const isFailed = useSyncExternalStore(subscribe, () => failed, () => failed);
  return { watches: list, loaded: isLoaded, failed: isFailed };
}

/** The watch on this store item, if any (the offer page shows «Σε παρακολουθείς»). */
export const findWatch = (list: WatchView[], chain: string | null, code: string | null) =>
  list.find((w) => w.chain === chain && w.code === code) ?? null;
