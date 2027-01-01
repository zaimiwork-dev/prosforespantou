// «The same product» of two makers. The AI that compares names answered «same · identical» for
// «Κλιάφα Πορτοκαλάδα Χωρίς Ανθρακικό 6x330ml» and «Βίκος Πορτοκαλάδα Χωρις Ανθρακικό 6x330ml»,
// for a Lindt and a Παυλίδης chocolate, for the flour of two mills and the water of two springs,
// all in one night (2027-01-01; persona test r11, Σταύρος: the app called one «φθηνότερο»).
//
// A store writes the maker first, or leaves it out and writes the product first. So of two names
// of one product the first word of one stands somewhere in the other. It does not have to be a
// known brand, and no list is needed. Spelling does not count: «ΝΟΥΝΟΥ» is also written with Latin
// letters that look Greek («NOYNOY»), «Every Day» is «Everyday», «PR.GUSTO» is «Primo Gusto».
//
// Only for a pair that no barcode proves: of those one in fifty is a maker beside its own brand
// («Nestle» and «Gerber»). Pure and strip-safe: the nightly scripts import it.
import { parseName } from './product-linker.ts';

// Latin capitals that are drawn like Greek ones; what stays Latin after this was no Greek word.
const LOOKS: Record<string, string> = { A: 'Α', B: 'Β', E: 'Ε', Z: 'Ζ', H: 'Η', I: 'Ι', K: 'Κ', M: 'Μ', N: 'Ν', O: 'Ο', P: 'Ρ', T: 'Τ', Y: 'Υ', X: 'Χ', C: 'Σ', Λ: 'L' };
const drawn = (name: string) => name.normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().replace(/[A-ZΛ]/g, (c) => LOOKS[c] ?? c);

type Words = { sound: string[]; drawn: string[] };
const words = (name: string): Words => ({
  sound: parseName(name).tokens.map((t) => t.key),
  drawn: drawn(name).split(/[^\p{L}\d]+/u).filter((w) => w.length > 1),
});

// One word, or the start of it: «Johnson» and «Johnson's», «NUT.» and «Nutri».
const begins = (a: string, b: string) => Math.min(a.length, b.length) >= 2 && (a.startsWith(b) || b.startsWith(a));
const alike = (a: string, b: string) => a === b || (a.length >= 4 && b.length >= 4 && (begins(a, b) || a.slice(0, 5) === b.slice(0, 5)));
const inside = (word: string, all: string[]) => all.some((w, i) => alike(word, w) || (i + 1 < all.length && alike(word, w + all[i + 1])));
const met = (a: string[], b: string[]): boolean =>
  !a.length || !b.length || inside(a[0], b) || inside(b[0], a)
  || (a.length > 1 && alike(a[0] + a[1], b[0])) || (b.length > 1 && alike(b[0] + b[1], a[0]))
  // «PR.GUSTO» / «PRIMO GUSTO»: a shortened first word and the same second one.
  || (a.length > 1 && b.length > 1 && begins(a[0], b[0]) && alike(a[1], b[1]));

/** Can the two names be of one maker? False only when the first word of neither is in the other. */
export function makersMeet(a: string | null | undefined, b: string | null | undefined): boolean {
  if (!a || !b) return true;
  const [x, y] = [words(a), words(b)];
  return met(x.sound, y.sound) || met(x.drawn, y.drawn);
}
