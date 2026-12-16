// On-device settings (no login). One module-level store, read from
// AsyncStorage once at startup and written through on every change, exposed
// with useSyncExternalStore so any component can subscribe to a slice.
import { useSyncExternalStore } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';

export type TextSize = 'normal' | 'large';
export type Consent = 'accepted' | 'rejected' | null;
// «Εμφάνιση»: follow the phone (default), or always light / always dark.
export type Appearance = 'system' | 'light' | 'dark';

export type Settings = {
  textSize: TextSize;
  // Chain ids (from useChains()) the shopper shops at.
  myChains: string[];
  // «Μόνο τα καταστήματά μου» (owner 2026-12-02): Home, Search and Προσφορές
  // show only myChains (Home adds one «Αξίζει και αλλού» row). Off = every
  // store, theirs first. ON by default once stores are picked (owner
  // 2026-12-03: «it makes me choose a supermarket but it doesn't change anything»).
  onlyMine: boolean;
  // The shopper chose onlyMine themselves (Settings or onboarding). Until then
  // the default applies — also to phones that saved «off» before 12-03.
  onlyMineSet: boolean;
  onboarded: boolean;
  consent: Consent;
  appearance: Appearance;
  // When the app was first opened here (ms epoch); the «help us» card on
  // Αρχική waits 3 days from it. Set once, see lib/ask-card.
  firstSeenAt: number | null;
  // When that card was answered / declined (ms epoch).
  askedAt: number | null;
  declinedAt: number | null;
  // «Όλα τα προϊόντα» as picture tiles or as rows (owner 2026-12-16: «the
  // option to make them either rows or grids … default is in grids»).
  browseView: BrowseView;
};

export type BrowseView = 'grid' | 'list';

// Chains absorbed by another: a shopper who picked the old one now shops at the
// new one. Κρητικός → Μασούτης (bought 2026, stores rebranding; retired here
// 2026-11-22). Order kept, duplicates dropped.
const MERGED_INTO: Record<string, string> = { kritikos: 'masoutis' };
export function migrateChains(ids: string[]): string[] {
  return [...new Set(ids.map((id) => MERGED_INTO[id] ?? id))];
}

const KEY = 'settings.v1';
const DEFAULTS: Settings = { textSize: 'normal', myChains: [], onlyMine: true, onlyMineSet: false, onboarded: false, consent: null, appearance: 'system', firstSeenAt: null, askedAt: null, declinedAt: null, browseView: 'grid' };

let state: Settings = DEFAULTS;
let loaded = false;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

// Storage can be missing or blocked (private window on web): the app must
// still run, it just forgets the choices.
async function load() {
  try {
    const raw = await AsyncStorage.getItem(KEY);
    if (raw) {
      const p = JSON.parse(raw) as Partial<Settings>;
      state = {
        textSize: p.textSize === 'large' ? 'large' : 'normal',
        myChains: Array.isArray(p.myChains) ? migrateChains(p.myChains.filter((c) => typeof c === 'string')) : [],
        onlyMine: p.onlyMineSet === true ? p.onlyMine === true : true,
        onlyMineSet: p.onlyMineSet === true,
        onboarded: p.onboarded === true,
        consent: p.consent === 'accepted' || p.consent === 'rejected' ? p.consent : null,
        appearance: p.appearance === 'light' || p.appearance === 'dark' ? p.appearance : 'system',
        firstSeenAt: typeof p.firstSeenAt === 'number' ? p.firstSeenAt : null,
        askedAt: typeof p.askedAt === 'number' ? p.askedAt : null,
        declinedAt: typeof p.declinedAt === 'number' ? p.declinedAt : null,
        browseView: p.browseView === 'list' ? 'list' : 'grid',
      };
    }
  } catch {
    /* keep defaults */
  }
  loaded = true;
  // First time this install is seen (or the first launch since this field
  // existed): remember it, so the ask card can count its 3 days.
  if (state.firstSeenAt === null) {
    state = { ...state, firstSeenAt: Date.now() };
    AsyncStorage.setItem(KEY, JSON.stringify(state)).catch(() => {});
  }
  emit();
}
load();

export function updateSettings(patch: Partial<Settings>) {
  state = { ...state, ...patch, ...('onlyMine' in patch ? { onlyMineSet: true } : {}) };
  emit();
  AsyncStorage.setItem(KEY, JSON.stringify(state)).catch(() => {});
}

export const getSettings = () => state;
// For non-React modules: has storage been read yet (before it, myChains is the default []).
export const settingsLoaded = () => loaded;

function subscribe(l: () => void) {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
}

// For non-React modules that must react to a settings change (the interest
// profile erases itself when consent is withdrawn).
export const subscribeSettings = subscribe;

export function useSettings(): Settings {
  return useSyncExternalStore(subscribe, () => state, () => DEFAULTS);
}

// False until storage has been read, so the root layout does not flash the
// onboarding at someone who already finished it.
export function useSettingsLoaded(): boolean {
  return useSyncExternalStore(subscribe, () => loaded, () => false);
}
