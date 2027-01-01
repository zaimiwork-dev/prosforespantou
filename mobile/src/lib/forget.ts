// «Καθαρισμός ιστορικού» in the settings: everything the phone keeps about what the shopper
// looked at. The searches were left behind, still listed on the search screen (persona test
// r11, Μιχάλης). One tap empties it all, so one tap brings it back.
import { clearRecentlyViewed } from './recently-viewed';
import { clearRecentSearches } from './recent-searches';
import { clearInterests } from './interest';
import { clearForYou } from './for-you';

export async function forgetHistory(): Promise<() => Promise<void>> {
  const back = [await clearRecentlyViewed(), await clearRecentSearches(), await clearInterests()];
  // Last: it asks for «Για σένα» again, and by then nothing of the old taste is left (or, undone, all of it is back).
  const forYou = await clearForYou();
  return async () => {
    for (const undo of back) await undo();
    await forYou();
  };
}
