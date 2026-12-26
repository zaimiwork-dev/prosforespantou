// Reading and writing what belongs to the shopper: the list, favourites,
// settings, the phone's id on the server. None of it exists anywhere else, so it
// may not be lost to a storage that fails for a moment.
import AsyncStorage from '@react-native-async-storage/async-storage';

// The offline copies of server answers (lib/cache) share the storage with it.
export const CACHE_PREFIX = 'cache:v1:';

const READ_WAITS_MS = [100, 500];

/** The saved text, or null when nothing was ever saved. A read that is refused
 *  (a cheap phone short of memory) is tried again; if it still fails this THROWS.
 *  Never take that for «nothing saved»: writing next would erase what is there. */
export async function readOwn(key: string): Promise<string | null> {
  for (const wait of READ_WAITS_MS) {
    try {
      return await AsyncStorage.getItem(key);
    } catch {
      await new Promise((r) => setTimeout(r, wait));
    }
  }
  return AsyncStorage.getItem(key);
}

/** Android gives the app 6 MB for everything and refuses every write once it is
 *  full. The offline copies can be fetched again, so they make room. */
export async function saveOwn(key: string, value: string): Promise<boolean> {
  try {
    await AsyncStorage.setItem(key, value);
    return true;
  } catch {
    try {
      await AsyncStorage.multiRemove((await AsyncStorage.getAllKeys()).filter((k) => k.startsWith(CACHE_PREFIX)));
      await AsyncStorage.setItem(key, value);
      return true;
    } catch {
      return false; // blocked storage (private window): kept until the app closes
    }
  }
}
