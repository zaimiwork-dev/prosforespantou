// «ΠΑΠΑΔΟΠΟΥΛΟΥ Ψωμί Τοστ» is shown «Παπαδοπούλου Ψωμί Τοστ».
//
// Nine stores write names nine ways: on 2027-01-01 one live offer in eight had Greek
// words in capitals, and on a card three across «ΠΑΠΑΔΟΠΟΥΛΟΥ» broke in two. The other
// stores write the same words properly, so the list of how each word is spelled comes
// from our own catalogue (scripts/build-proper-words.mjs). A word the list does not hold
// stays as the store wrote it. Only letters change, never what is sold.
//
// For what is SHOWN (lib/api). Stored names stay the store's own: matching, search and
// the importers read those.
import { PROPER_WORDS } from './proper-words-list.ts';

/** Words long enough to be worth it; shorter ones are units and abbreviations. */
export const GREEK_WORD = /(?<![\p{L}\d])[Α-ΩΆΈ-Ώα-ωά-ώϊϋΐΰΪΫς]{4,}(?![\p{L}\d.])/gu;
export const bareWord = (w: string) => w.normalize('NFD').replace(/\p{M}/gu, '').toUpperCase();
export const isBare = (w: string) => !/\p{M}/u.test(w.normalize('NFD'));

// What the names do not agree on, or never write with small letters, and is certain.
const BY_HAND = [
  'χαΐτογλου', 'μικροϊνών', 'μικροΐνες', 'πρωτεΐνης', 'πρωτεΐνη', 'καφεΐνη', 'προϊόντα', 'προϊόν', 'βοείου', 'πεϊνιρλί', 'παπαϊωάννου', 'ιμαλαΐων',
  'καταΐφι', 'αχαΐας', 'σταφιδόψωμο', 'σκλαβενίτης', 'παπαδόπουλος', 'διόνυσος', 'πασχαλινό', 'βιότοπος', 'ξερό', 'ξηρού', 'λόφος', 'πλαγιές', 'υφαντή',
  'γκρέιπ', 'διάφανη', 'ηλιακή', 'βασική', 'θέρμη', 'τυροκομείο', 'μετέωρα', 'τέμπη', 'βόρειος', 'πέστο', 'τρίγων', 'μεταξά', 'ορίζοντες', 'φίνα', 'βιολόγος', 'πόσιμο',
];
const SPELLED = new Map([...PROPER_WORDS.split(/\s+/), ...BY_HAND].filter(Boolean).map((w) => [bareWord(w), w]));
// Inside a name in capitals the little words come down too: «Μικρές Φάρμες του Βουνού».
const LITTLE: Record<string, string> = {
  ΓΗ: 'Γη', ΕΝ: 'Εν', ΟΙ: 'οι', ΤΟΥ: 'του', ΤΗΣ: 'της', ΤΩΝ: 'των', ΤΟ: 'το', ΤΑ: 'τα', ΤΗΝ: 'την', ΣΤΟ: 'στο', ΣΤΗ: 'στη', ΣΤΗΝ: 'στην', ΣΤΟΝ: 'στον', ΚΑΙ: 'και', ΜΕ: 'με', ΣΕ: 'σε', ΓΙΑ: 'για', ΑΠΟ: 'από',
};
const LITTLE_WORD = /(?<![\p{L}\d.])(ΓΗ|ΕΝ|ΟΙ|ΤΟΥ|ΤΗΣ|ΤΩΝ|ΤΟ|ΤΑ|ΤΗΝ|ΣΤΟ|ΣΤΗ|ΣΤΗΝ|ΣΤΟΝ|ΚΑΙ|ΜΕ|ΣΕ|ΓΙΑ|ΑΠΟ)(?![\p{L}\d.])/gu;
// A word the store cut («ΑΝΑΛ.», «ΣΥΜΠΥΚΝ.»): its accent is gone with the rest of it, the capitals can go too.
const CUT_WORD = /(?<![\p{L}\d])[Α-Ω]{3,}(?=\.)/gu;
// «450ΓΡ», «6 ΤΕΜ.»: the unit, beside «450γρ» of the next card.
const UNIT = /(?<=\d\s?)(ΓΡ|ΤΕΜ|ΤΜΧ|ΜΕΖ|ΛΤ|ΑΔΑ|ΤΕΜΑΧΙΑ|ΤΕΜΑΧΙΟ)(?![\p{L}\d])/gu;
const capital = (w: string) => w.charAt(0).toUpperCase() + w.slice(1);

/** The name with its Greek words written the way the rest of the shelves write them. */
export function properWords(name: string): string {
  // «NOYNOY», the brand typed with Latin letters.
  let calm = false;
  const out = name.replace(/(?<![\p{L}\d])NOYNOY(?![\p{L}\d])/gu, 'ΝΟΥΝΟΥ').replace(GREEK_WORD, (w) => {
    const loud = w === w.toUpperCase();
    if (!loud && !isBare(w)) return w;
    if (w in LITTLE) return w;
    const spelled = SPELLED.get(bareWord(w));
    if (!spelled) return w;
    if (loud) calm = true;
    return loud || w.charAt(0) === w.charAt(0).toUpperCase() ? capital(spelled) : spelled;
  });
  const units = out.replace(UNIT, (w) => w.toLowerCase());
  if (!calm) return units;
  return units.replace(LITTLE_WORD, (w, _w, at: number) => (at === 0 ? capital(LITTLE[w]) : LITTLE[w])).replace(CUT_WORD, (w) => capital(w.toLowerCase()));
}
