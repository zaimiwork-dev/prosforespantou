// Parse the pack / multibuy quantity out of a chain's offer name, so the UI
// can be honest about what the shelf price actually buys. Chains photograph a
// single can but price the bundle — "Βεργίνα Μπίρα Κουτί 330ml (9+3 Δώρο)" at
// 8.42€ is twelve cans, and 0.70€/τεμ is the number a shopper compares.
//
// Conservative by design: returns null unless a confident pattern matches.
// Pure + strip-safe (no enums) so .mjs scripts can import it if ever needed.

export type PackInfo = {
  units: number;          // total pieces the price buys
  via: 'gift' | 'multipack' | 'count';
};

// NOTE: \b is ASCII-only in JS and never fires next to Greek letters — Greek
// tokens end with an explicit (?=[^α-ωa-z]|$) lookahead instead. Input is
// already lowercased + accent-stripped when these run.
const GIFT_RE = /\(?\s*(\d{1,2})\s*\+\s*(\d{1,2})\s*\)?\s*δ(?:ωρο)?(?=[^α-ωa-z]|$)/;
// «2 τμχ x 225γρ», «10 Τεμάχια x 10gr», «6 μπάρες*22,5g», «20φακ x2,5gr»: the
// word between changes nothing (five bars showed 101 €/κιλό, 2026-12-24). Nor does
// one letter, «ΤΣΑΙ 20Τ*1.7ΓΡ», «2Τ.Χ 120ΓΡ.» — but «KINDER 8Τ*100ΓΡ» is 100 g in all.
const PIECE_LETTER = String.raw`[τtφρ]\.?(?:(?<=(?<!\d)[2-5]\s?[τtφρ]\.?)|(?!\s*[x*×χ]\s*\d{3}))`;
export const PIECE_WORD = String.raw`(?:τμχ\.?|τεμ[ά-ώ]*\.?|μπ[αά]ρ[ά-ώ]*|φ[αά]κ[ά-ώ]*\.?|πυραμ[ιί]δ[ά-ώ]*|ρολλ?[αά]|${PIECE_LETTER})`;
const MULTIPACK_RE = new RegExp(String.raw`(\d{1,3})\s*${PIECE_WORD}?\s*[x*×χ]\s*\d+(?:[.,]\d+)?\s*(?:ml|lt|l\b|gr|g\b|γρ|kg|κιλ|mez|μεζ|τεμ|φακελ)`);
// «21 κάψουλες» (detergent pods, coffee capsules) are pieces too: without it
// Ariel 21 caps fell back to its product's 29-caps size and showed 0,34 €/τεμ.
// instead of 0,48 (persona test 2026-12-02).
// «6ΑΔΑ», «10άδα» (Γαλαξίας, My Market): six cans of Pepsi read as one showed
// 12,36 €/λίτρο and were compared with nobody's (2026-12-24).
const ADA = String.raw`αδ(?:α|ες|ας)(?=[^α-ωa-z]|$)`;
// Not the end of a longer number: «1200τεμ» are not 200.
const COUNT_RE = new RegExp(String.raw`(?<!\d|\d\.)(\d{1,3})\s*(?:${ADA}|τεμαχι(?:α|ων)|παν(?:ες|ων)(?=[^α-ωa-z]|$)|τεμ\.|τεμ(?=[^α-ωa-z]|$)|τμχ|κυβ(?:οι|ους|ων)(?=[^α-ωa-z]|$)|ρολλ?(?:α|οι)?(?=[^α-ωa-z]|$)|pcs|καψουλ[α-ως]*|καψ\.|caps(?=[^a-z]|$))`);
const ADA_COUNT_RE = new RegExp(String.raw`(\d{1,3})\s*${ADA}`);
// «10+10τεμ», «6+2τεμ Δώρο», «60+20 μεζ»: added up. Not «Νο4+ 12τεμ» nor «3+ 2τεμ», an age.
const SUM_COUNT_RE = /(?<![a-zα-ω\d.,])(\d{1,3})(?:\+|\s\+\s)(\d{1,3})(?=\s*(?:τεμ|τμχ|μεζ|mez|πλυσ|καψ|caps))/;
// «330ml 6pack»: six cans. «MARS 2PACK 70ΓΡ» is 70 g in all.
const PACK_COUNT_RE = /(\d{1,2})\s?-?pack(?![a-z])/;
const VOLUME_RE = /\d\s*(?:ml|lt?)(?![a-zα-ω])/;
/** «6ΑΔΑ», «330ml 6pack»: so many in one pack. Takes the text of foldSizes. */
export function packWord(n: string): number | null {
  const m = n.match(ADA_COUNT_RE) ?? (VOLUME_RE.test(n) ? n.match(PACK_COUNT_RE) : null);
  const units = m ? parseInt(m[1], 10) : 0;
  return units >= 2 && units <= 200 ? units : null;
}
// «Μωρομάντηλα 60τεμ. 2+1 Δώρο», «Promo (2+1) … 15 τεμαχίων»: three packs, 180 and
// 45 pieces. Not «330ml 6τεμ (5+1 Δώρο)», which says six twice.
const GIFT_PACKS_RE = /(?<![\d.,a-zα-ω])(?:([1-9])\s?\+\s?([1-9])\s*(?:δωρ|free)|\(([1-9])\s?\+\s?([1-9])\))/;
export function giftPacks(n: string, pieces: number): number {
  const m = n.match(GIFT_PACKS_RE);
  const packs = m ? parseInt(m[1] ?? m[3], 10) + parseInt(m[2] ?? m[4], 10) : 1;
  return packs === pieces ? 1 : packs;
}
// «5x330ml +1 Δώρο»: the gift is extra pieces on top of the multipack — six
// cans, not five (persona test r3: ΦΙΞ showed 1,08 €/τεμ. instead of 0,90).
const GIFT_WORD_RE = /\d\s*\+\s*\d|δωρ|free/;
const PLUS_GIFT_RE = /(?:^|[^\d])\+\s*(\d{1,2})\s*(?:τεμ\.?\s*)?(?:δ(?:ωρο)?|free)(?=[^α-ωa-z]|$)/;
const plusGift = (n: string): number => {
  const m = n.match(PLUS_GIFT_RE);
  const extra = m ? parseInt(m[1], 10) : 0;
  return extra >= 1 && extra <= 24 ? extra : 0;
};
// «3x54τεμ» wipes, «2x52τεμ» nappies: packs × pieces in each = the pieces
// you take home. Counted as 3, Lidl's 162 wipes showed 0,72 €/τεμ. (round 6).
const MULTI_COUNT_RE = /(\d{1,3})\s*[x*×χ]\s*(\d{1,3})\s*(?:τεμ|τμχ|pcs|φυλλ)/;
// One comparison asks for the same two names about fifteen times, a night for the same
// names thousands of times.
const folded = new Map<string, string>();
// «Ariel … Κάψουλες 21Mεζ»: a Latin M before Greek «εζ» (My Market) — read as
// μεζ, or the doses were missed and the catalogue's 29 capsules used (round 6).
// «1Κg», «2,5ΚGR.» with a Greek Κ, and «1kgr» (Γαλαξίας, Lidl): kg. «1κιλό»
// only when glued to its number: callers add a unit word after the name, and
// «320gx12» + «Κιλό» must not read as 12 kilos.
// The same letters exist in both alphabets, and stores mix them inside one unit:
// «500ΜL» with a Greek Μ, «25 Tεμάχια» and «10TEM» with Latin letters (Γαλαξίας,
// ΑΒ; 2026-12-24: about 240 names whose size could not be read).
export function foldSizes(name: string): string {
  const before = folded.get(name);
  if (before !== undefined) return before;
  let n = foldLetters(name).replace(COUNT_LAST_RE, (_, size, unit, times, packs) => `${times ?? packs}x${size}${unit}`);
  if (STOCK_RE.test(n)) n = n.replace(SOUP_CASE_RE, '');
  if (LAUNDRY_RE.test(n)) n = n.replace(/(\d{2,3})\s?μ(?![a-zα-ω²\d])/g, '$1μεζ');
  if (AIR_RE.test(n)) n = n.replace(/(?<![\d.,])([5-9]|[1-9]\d)(\s*)lt?(?![a-zα-ω])/g, '$1$2ml');
  if (folded.size >= 20_000) folded.clear();
  folded.set(name, n);
  return n;
}
// The count after the size, as Bazaar writes it: «170gr x2», «500gr x4τμχ», «15τμχ
// x4» (wipes), «60τεμ 3 πακέτα». Not from six up: that may be the wholesale carton
// («150MLX6T»), and lib/chain-names asks the shop's own price.
const COUNT_LAST_RE = /(?<![\d.,/]|[x*×χ]\s?)(\d+(?:[.,]\d+)?)\s*(ml|lt|l|gr|g|γρ|kg|τεμ|τμχ)\.?\s*(?:[x*×χ]\s*([2-5])(?:\s*(?:τμχ|τεμ[α-ω]*|temaxia|τ)(?![a-zα-ω])\.?)?|([2-5])\s*πακετα)(?![\d.,]*[\da-zα-ω])/g;
// Brandy: «Metaxa 5* 700ml» has five stars, not five bottles (4,54 €/λίτρο).
const BRANDY = String.raw`(?:metaxa|μετ[αά]ξ[αά]|brandy|μπρ[αά]ντ[ιυ]|κονι[αά]κ|cognac)[^\d*]*(?:3|5|7|12)\s?`;
const STARS_RE = new RegExp(String.raw`(${BRANDY})\*`, 'g');
// Stock cubes state the soup they make («6lt» = 12 cubes). «24 Χ 6 ΛΤ», «12/6lt»
// is one such pack, 24 to the carton: the shops themselves price it as 6 litres.
const STOCK_RE = /(?<![α-ω])(?:κυβ(?:οι|ους|ος)(?![α-ω])|[zζ]ωμο)/;
const SOUP_CASE_RE = /\d{1,3}\s*[x*×χ\/]\s*(?=\d{1,2}\s*(?:lt|l)(?![a-zα-ω]))/g;
// Γαλαξίας writes the doses of a detergent as «45Μ». Elsewhere «50Μ» is metres.
const LAUNDRY_RE = /πλυντ|απορρυπ|dishwash|αρκαδι/;
// «Airwick Ανταλλακτικό Ηλ. Συσκεύης 19lt» (My Market): the bottle in the plug holds 19 ml. At
// «0,21 €/λίτρο» it stood among the waters in «Φθηνότερο ανά κιλό» (persona test r11, 2027-01-01).
const AIR_RE = /αρωματικ[οα] χωρ|αποσμητικ[οα] χωρ|air ?wick|glade|scented oil|diffuser/;
// The litres of stock cubes are the soup they make, not what is in the box: no «€/λίτρο».
const CUBES_RE = /(?<![α-ω])κυβ(?:οι|ουσ|ος|οσ)(?![α-ω])/;
const CUBES_IN_RE = /(\d{1,2})\s*(?:κυβ|τεμ|τμχ)/;
const LITRES_RE = /\d+(?:[.,]\d+)?\s*lt?(?![a-zα-ω])/g;
const foldLetters = (name: string) =>
  name.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/mεζ/g, 'μεζ')
    .replace(/(\d\s*)[τt][εe][μm](?![a-z])/g, '$1τεμ')
    .replace(/(\d\s*)[τt][μm][χx](?![a-zα-ω])/g, '$1τμχ')
    .replace(/(\d\s*)(?:μl|mλ|cc)(?![a-zα-ω])/g, '$1ml')
    // «1,5λιτ» (Discount Markt), «25 Λίτρων»; «5λίτρα» glued only, like the kilos below.
    .replace(/(\d\s*)(?:λ[tτ]|lτ|λιτ(?:ρου|ρων)?)(?![a-zα-ω])/g, '$1lt')
    .replace(/(\d)λιτρ[οα](?![a-zα-ω])/g, '$1lt')
    .replace(/(\d\s*)(?:γr|gρ|γp)(?![a-zα-ω])/g, '$1gr')
    .replace(/(\d\s*)[kκ]gr?(?![a-zα-ω])/g, '$1kg')
    // «ΓΙΑΟΥΡΤΙ 2% IKG» (Γαλαξίας): a capital I for the 1.
    .replace(/(?<=^|\s)[iιl][kκ]g(?![a-zα-ω])/g, '1kg')
    .replace(/(\d)κιλ[οα](?![a-zα-ω])/g, '$1κιλ')
    // «300Γ», «3x80γ», «70 CL» (Γαλαξίας). Not «500CL», a slip for 500 ml, nor
    // «8X300Γ» at 3,32 €: eight to the carton.
    .replace(/(?<!\d)(?<!(?:[6-9]|\d\d)\s?[x*×χ]\s?)(\d{2,4}\s?)γ(?![a-zα-ω\d])/g, '$1γρ')
    .replace(/(?<![\d.,])(\d{1,2}(?:[.,]\d)?)\s*cl(?![a-zα-ω])/g, (_, v) => `${Math.round(num(v) * 10)}ml`)
    .replace(/(\d\s*)lit(?![a-zα-ω])/g, '$1lt')
    // «Coca Cola 8x330lt», «7UP PET 1500LT», «Penne 500kg»: a slip for ml and g. The
    // largest rubbish bag holds 170 litres.
    .replace(/(?<![\d.,])([2-9]\d\d|[1-3]\d{3})(\s*)(lt?|kg)(?![a-zα-ω])/g, (_, n, gap, unit) => `${n}${gap}${unit === 'kg' ? 'gr' : 'ml'}`)
    .replace(STARS_RE, '$1αστερων ')
    // «330ml εξάδα», «Six Pack 330ml»: six cans, not one (2026-12-25).
    .replace(/(?<![a-zα-ω\d])(?:six\s?-?pack|εξαδα)(?![a-zα-ω])/g, '6αδα')
    // Coffee: «Intensity 8 Κάψουλες 50τεμ» are fifty of strength eight.
    .replace(/(intensity)\s\d{1,2}(?!\d)/g, '$1')
    // «(5Χ75)ΓΡ.» (Γαλαξίας): the brackets hid the five packs from the size.
    .replace(/\((\d{1,2}\s*[x*×χ]\s*\d+(?:[.,]\d+)?)\)\s*(?=(?:ml|lt|l|gr|g|γρ|kg)(?![a-zα-ω]))/g, '$1');
// Toilet/kitchen paper: shoppers compare per roll, not per kilo.
const ROLLS_RE = /(\d{1,3})\s*ρολλ?(?:α|οι|ο)?(?=[^α-ωa-z]|$)/;
// «4+2 ρολά», «12+4 Ρολά Δώρο», «8 ρολά +2 Δώρο»: the free rolls are in the pack. Read
// as two, a pack of six cost three times too much per roll (2026-12-25).
const ROLLS_SUM_RE = /(?<![a-zα-ω\d.,])(\d{1,2})\s?\+\s?(\d{1,2})\s*ρολλ?(?:α|οι)?(?=[^α-ωa-z]|$)/;
function rollsIn(n: string): number {
  const sum = n.match(ROLLS_SUM_RE);
  if (sum) return parseInt(sum[1], 10) + parseInt(sum[2], 10);
  const one = n.match(ROLLS_RE);
  return one ? parseInt(one[1], 10) + plusGift(n) : 0;
}

export function parsePack(name: string | null | undefined): PackInfo | null {
  if (!name) return null;
  // Accent-strip so δώρο/δωρο, τεμάχια/τεμαχια match uniformly.
  const n = foldSizes(name);

  // "9+3 Δώρο", "(5+1)Δ", "330ML(5+1)ΔΩΡΟ" — the promo wording is the most
  // explicit statement of what you take home, so it wins over pack-size text.
  const gift = n.match(GIFT_RE);
  if (gift) {
    const units = parseInt(gift[1], 10) + parseInt(gift[2], 10);
    if (units >= 2 && units <= 99) return { units, via: 'gift' };
  }

  // "6x330ml", "3*250γρ", "20x2γρ" — first factor is the piece count.
  const multi = n.match(MULTIPACK_RE);
  if (multi) {
    const units = parseInt(multi[1], 10) + plusGift(n);
    if (units >= 2 && units <= 99) return { units, via: 'multipack' };
  }

  const drinks = sumOfDrinks(n);
  if (drinks) return { units: drinks, via: 'gift' };

  // "52τεμ.", "50 Τεμάχια", "12 ρολά", "10+10τεμ"
  const sum = n.match(SUM_COUNT_RE);
  const count = sum ? null : n.match(COUNT_RE) ?? (VOLUME_RE.test(n) ? n.match(PACK_COUNT_RE) : null);
  const units = sum ? parseInt(sum[1], 10) + parseInt(sum[2], 10) : count ? parseInt(count[1], 10) : 0;
  if (units >= 2 && units <= 200) return { units, via: 'count' };

  return null;
}

// «Βεργίνα Μπύρα Κουτί 5+1 330ml», «330ml (5+1)»: six cans also without the word
// «δώρο», as lib/packaging packCount counts them; read as one, the litre cost six
// times too much (2026-12-25). Only beside a volume, and never more free than paid:
// «1+ 1L» is an age, «Omega 3+6 250ml» a fish oil.
const SUM_OF_DRINKS_RE = /(?<![a-zα-ω\d.,])(\d{1,2})\+([1-9])\)?\s+(?=\d+(?:[.,]\d+)?\s*(?:ml|lt?)(?![a-zα-ω]))|\d\s*(?:ml|lt?)\.?(?:\s+|\s*\()(\d{1,2})\+([1-9])\)?\s*$/;
function sumOfDrinks(n: string): number {
  const m = n.match(SUM_OF_DRINKS_RE);
  if (!m) return 0;
  const [paid, free] = [parseInt(m[1] ?? m[3], 10), parseInt(m[2] ?? m[4], 10)];
  return free <= paid ? paid + free : 0;
}

// "8.42€ for 12" → "0.70" (formatted per-unit price), null when senseless.
export function perUnitPrice(price: number | null | undefined, units: number): string | null {
  if (!price || !Number.isFinite(price) || units < 2) return null;
  const per = price / units;
  if (per <= 0) return null;
  return per.toFixed(2);
}

// ===== Net quantity → €/κιλό, €/λίτρο, €/μεζούρα =====
// The shelf-label number Greek supermarkets print and shoppers actually
// compare. Exposes pack-size games: "2x500γρ στα 4€" vs "700γρ στα 3.2€" is
// invisible until both say €/κιλό.

export type UnitPrice = {
  per: 'κιλό' | 'λίτρο' | 'μεζούρα' | 'τεμ.' | '100 τεμ.' | 'ρολό';
  value: number; // €
};

// Weight ranges on diapers/clothing ("Νο4 (9-14kg)", "4-10 ετών 20-35kg") are
// NOT pack sizes — strip them before any size token can match.
// Nappies state the BABY's weight («(6kg-10kg)», «14kg+»), never the pack's:
// compared per piece (round 6: Pampers showed and sorted per kilo). Not
// «πανάκια» (cloths, wipes).
const NAPPY_RE = /(?:^|[^α-ω])(?:πανες|πανα|βρακακι[α-ω]*)(?=[^α-ω]|$)|pampers|babylino|huggies/;
// A capacity, not contents: cups, food boxes, jugs, a trolley «33lt», an
// insulated bag «20lt», tights «40L» (round 6: «Ποτήρια 430ml 36τεμ» came
// first per litre at 0,10 €). Not a glass given with a drink («+Ποτήρι
// Δώρο»): the drink's litres stand. Not «κερί» («Κρέμα Χεριών … Κερί
// Μέλισσας 75ml» is cream).
const CAPACITY_RE = /(?:^|[^α-ω])(?:ποτηρ[α-ω]*|φαγητοδοχει[α-ω]*|φλυτζαν[α-ω]*|κανατ[α-ω]*|καροτσ[α-ω]*|καλσον|ισοθερμικ[α-ω]*)(?=[^α-ω]|$)/;
const GIFT_GLASS_RE = /ποτηρ[α-ω]*\s+δωρο|δωρο\s*:?\s*ποτηρ/;
// The thing itself, sized in litres: a bucket, a kettle, a bowl, a food box, a
// jar (2026-12-24: 150 of them showed a price per litre). Read only for ml / lt:
// what is sold IN a bowl or a tub is weighed. Not «για λεκάνη» (a cleaner) nor
// «150ml & Θερμός» (a gift beside the perfume); a wine is called «Ντάμα Κούπα».
const VESSEL_RE = new RegExp(
  String.raw`(?<!(?:για|&|\+)\s*)(?<![α-ω])(?:` +
    String.raw`(?:κουβας|καδος|βραστηρας|παγουρι|μπ[ωο]λ|μπρικι|μπιμπερο|στιφτης|σκευος|καλαθι|θερμος|λεκανη(?!\s*&)|καφετιερα|σακουλες|κυπ)(?![α-ω])` +
    String.raw`|(?:αφυγραντηρας|μπλεντερ|πολυκοπτης|σκουπα|δοσομετρητης|ψεκαστηρι|σεικερ|φριτεζα)(?![α-ω])|φουρνος\s+μικροκυμ|ψεκαστικο\s+πιεσης|λεμονοστ[ιυ]φ|συστημα\s+νερου|σακ\.\s*ψυγ` +
    String.raw`|φαγητοδ|φαγητ/χειο|δοχειο\s+(?:φαγ|ροης|ξηρας|αποθηκ|απορρ|βενζ|λαδιου|υγρου|αθραυστο)` +
    String.raw`|κουπα\s+(?:πορσελ|πλαστικ|καφε|ροφημ|style|graphic)|πορσελανινη\s+κουπα|^κουπα\s|μπουκαλι\s+(?:νερου|λαδιου|πλαστικ|λευκο)` +
    String.raw`|βαζο\s+(?:αεροστεγ|κονσερβ|με\s+βιδωτ|\d+(?:[.,]\d+)?\s*lt\s+1\s*τεμ))`,
);
// «coffee mug», «air fryer 10lt», «foodbags medium 4l»; not «spray airfryer», an oil.
const VESSEL_LATIN_RE = /(?<![a-z])(?<!spray\s+)(?:mug|air\s*fryer|foodbags)(?![a-z])/;
const isVessel = (n: string): boolean => (VESSEL_RE.test(n) || VESSEL_LATIN_RE.test(n)) && /\d\s*(?:ml|lt?)(?![a-zα-ω])/.test(n);
// Its own weight, or the paper's, or what it can carry; nobody buys it by the kilo
// (2026-12-24: a towel at 11 €/κιλό). Not what is cooked in one: «για τηγάνι»,
// «κιχί ταψί πράσο».
const NOT_BY_WEIGHT_RE = new RegExp(
  String.raw`(?<!(?:για|σε|στο|στην|της|του)\s+)(?<![α-ω])(?:(?:τηγανι|κατσαρολα|παγοκυστη)(?![α-ω])|ταψι\s+(?:στρογγ|αντικολλ|ορθογ)` +
    String.raw`|πετσετ(?:α|ες)\s+(?:χεριων|προσωπου|μπανιου|σωματος)|μαξιλαρι|φωτοτυπικ|τετραδι|μπλοκ\s+ζωγραφ|λουτριν|ζυγαρια|εως\s+\d+\s*kg)` +
    String.raw`|(?<![a-z])chopsticks(?![a-z])|\d\s*gr?\s*/\s*min`,
);
const RANGE_RE = /\d+(?:[.,]\d+)?\s*[-–]\s*\d+(?:[.,]\d+)?\s*(?:kg|κιλ|gr|g|γρ)/g;
// «1,4kg-1,8kg», the unit said twice: no price per kilo can be backed up either.
// Only there: the size of the first still tells two packs apart (netQuantity).
const RANGE_TWICE_RE = /\d+(?:[.,]\d+)?\s*(?:kg|κιλ|gr|g|γρ)\.?\s*[-–]\s*\d+(?:[.,]\d+)?\s*(?:kg|κιλ|gr|g|γρ)(?![a-zα-ω])/g;
// "12x500ml", "2*500γρ" — total = count × size.
const MULTI_SIZE_RE = new RegExp(String.raw`(\d{1,3})\s*${PIECE_WORD}?\s*[x*×χ]\s*(\d+(?:[.,]\d+)?)\s*(ml|lt|l(?=[^a-zα-ω]|$)|gr|g(?=[^a-zα-ω]|$)|γρ|kg|κιλ)`);
// «1KG+250G ΔΩΡΟ», «500ml + 100ml»: the extra is part of the pack — ΝΩΜΑ rice
// 1kg+250g showed 1,45 €/κιλό instead of 1,16 (persona test round 2).
// «2x400ml +100ml Δώρο»: two bottles and a small one, 900 ml (read as 500, 2026-12-25).
const TIMES_BEFORE_RE = new RegExp(String.raw`(?<![\d.,])(\d{1,2})\s*${PIECE_WORD}?\s*[x*×χ]\s*$`);
const PLUS_SIZE_RE = /(\d+(?:[.,]\d+)?)\s*(ml|lt|l|gr|g|γρ|kg|κιλ)\.?\s*\+\s*(?:δωρο\s*)?(\d+(?:[.,]\d+)?)\s*(ml|lt|l|gr|g|γρ|kg|κιλ)(?=[^a-zα-ω]|$)/;
// «800g +35% Δωρεάν Προϊόν» is the next store's «800gr +Δώρο 280gr» (chicken shown
// 35–50 % too dear per kilo, 2026-12-24).
const PERCENT_SIZE_RE = /(?<![\d.,]|[x*×χ]\s?)(\d+(?:[.,]\d+)?)\s*(ml|lt|l|gr|g|γρ|kg|κιλ)\.?\s*\(?\s*\+\s*(\d{1,2})\s*%\s*(?:δωρ|free)/;
// «ΦΙΛ.ΓΑΛΟΠ.140ΓΡ.&MILNER 140Γ»: ham and cheese in one tray, 280 g.
const AND_SIZE_RE = /(\d+)\s*(γρ|gr|g)\.?\s*&\s*[^\d&]{2,30}(\d+)\s*(γρ|gr|g)(?![a-zα-ω])/;
// «Eau de Toilette 100ml & Deo Spray 150ml»: two things in one box, no price per litre.
const SET_RE = /\d\s*ml\.?\s*(?:&|\+|και)\s*(?!δωρο\s+\d)[^\d+&]{3,40}\d+\s*ml(?![a-zα-ω])/;
// «400+100 ml», «800+280γρ. Δώρο»: the unit once, at the end. Three digits
// first: «55+ 50ml» is an age and «SPF 50+40ml» a sun factor.
const BARE_PLUS_RE = /(?<![\d.,])(\d{3,4})\+(\d{2,4})\s*(ml|gr|g|γρ)(?=[^a-zα-ω]|$)/;
// «Ελαιόλαδο 4+1lt Δώρο» are five litres, «10+2kg Δώρο» twelve kilos (read as one and
// two, 2026-12-25). Litres and kilos only, and only with the word: «1+ 1L» is an age.
const BARE_GIFT_RE = /(?<![a-zα-ω\d.,])(\d{1,2})\+(\d{1,2})\s*(lt|l|kg|κιλ)\.?\s*(?:δωρ|free)/;
// «135g / 150g / 150g», «300gr / 500gr»: the price is for one of several packs, so
// no price per kilo can be backed up. Not «3*80ΓΡ/110ML», one size said twice.
const ANOTHER_SIZE_RE = /((?:\d{1,3}\s*[x*×χ]\s*)?\d+(?:[.,]\d+)?)\s*(ml|lt|l|gr|g|γρ|kg|κιλ)\.?\s*[\/,]\s*(?=((?:\d{1,3}\s*[x*×χ]\s*)?\d+(?:[.,]\d+)?)\s*(ml|lt|l|gr|g|γρ|kg|κιλ)(?![a-zα-ω]))/g;
const severalSizes = (n: string): boolean => SET_RE.test(n) || [...n.matchAll(ANOTHER_SIZE_RE)].some(([, a, unitA, b, unitB]) => {
  const total = (s: string, unit: string) => s.split(/\s*[x*×χ]\s*/).reduce((all, part) => all * num(part, unit), 1);
  const [x, y] = [toBase(total(a, unitA), unitA), toBase(total(b, unitB), unitB)];
  return x.per === y.per && Math.abs(x.qty - y.qty) > 0.02 * Math.max(x.qty, y.qty);
});
// Lone size: "250γρ.", "1,5lt", "900ml", "1kg" (decimal commas welcome).
// «συσκευασία 1 κιλού», «περίπου 2 κιλών» (Discount Markt) too.
const SIZE_RE = /(\d+(?:[.,]\d+)?)\s*(ml|lt|l(?=[^a-zα-ω]|$)|gr|g(?=[^a-zα-ω]|$)|γρ|kg|κιλ(?:ου|ων)?)(?=[^a-zα-ω]|$)/;
// Laundry doses: "70ΜΕΖ", "24 μεζούρες", "50 πλύσεις" — for detergents the
// per-wash price beats per-liter (concentrates vs diluted).
// Not «Ποικιλία 4 Μεζέδων 500g», four snacks.
const DOSES_RE = /(?:(\d{1,2})\s*[x*×χ]\s*)?(\d{1,3})\s*(?:μεζ(?!ε)|mez(?!e)|πλυσ)/;
// "τιμή κιλού" / "το κιλό" — the listed price IS already per kilo.
const PER_KILO_RE = /(?:τιμη\s+κιλου|το\s+κιλο|ανα\s+κιλο|\/\s*κιλο)/;

// «1.480ml» is 1480 ml (a Greek thousands dot), not 1,48 ml (mapping audit
// 12-06: «1.480ml» vs «1,48lt» looked like different sizes). Only for small
// units, where 1–99 ml/g would be an odd pack size.
const num = (s: string, unit = '') =>
  /^\d{1,2}[.,]\d{3}$/.test(s) && /^(ml|gr|g|γρ)$/.test(unit) ? parseFloat(s.replace(/[.,]/, '')) : parseFloat(s.replace(',', '.'));
const toBase = (value: number, unit: string): { qty: number; per: 'κιλό' | 'λίτρο' } => {
  if (unit === 'kg' || unit.startsWith('κιλ')) return { qty: value * 1000, per: 'κιλό' };
  if (unit === 'lt' || unit === 'l') return { qty: value * 1000, per: 'λίτρο' };
  if (unit === 'ml') return { qty: value, per: 'λίτρο' };
  return { qty: value, per: 'κιλό' }; // gr/g/γρ
};

// «4τεμ 35gr»: 35 g each or in all? «Μπάρες 4τεμ 35gr» are 4 × 35 g, «Pedigree
// (4 τμχ) 70g» is 70 g in all: no rule about names decides it, so a small
// weight beside a count gives no €/κιλό (bars showed 100 € instead of 25,
// 2026-12-22) but the price of a piece, which is right either way. The same for
// a few pieces written after the weight («Γιαούρτι 170gr 3τεμ»). Bigger ones
// are the total («Τορτίγιες 6τεμ 370gr»), and so are coffee and tea. What a
// store proves comes as «4x35gr» (lib/offer-unit packFromStorePrice).
const DOSE_PACK_RE = /καψουλ|caps|espresso|καφε|τσαι|φακελ|(?:^|[^a-z])tea(?=[^a-z]|$)/;
function weightOfPieceOrPack(n: string, size: RegExpMatchArray, grams: number): boolean {
  const count = n.match(COUNT_RE);
  if (!count || DOSE_PACK_RE.test(n)) return false;
  const pieces = parseInt(count[1], 10);
  if (pieces < 2) return false;
  return ADA_COUNT_RE.test(count[0]) || grams < 100 || ((size.index ?? 0) < (count.index ?? 0) && pieces <= 4 && grams <= 250);
}

// «330ml (6τεμ)» are six cans. Not «Παγωτό Ξυλάκι 3τμχ 360ml»: no ice on a stick
// holds 200 ml, so that is what the three hold together (Market In, 2026-12-25).
const ON_A_STICK_RE = /ξυλακ|πυραυλ|χωνακ|γρανιτ/;
const sizeOfOne = (n: string, base: { qty: number; per: string }): boolean =>
  base.per === 'λίτρο' && !(base.qty >= 200 && ON_A_STICK_RE.test(n));

/**
 * What an offer or a product says when the name and the store's own price per
 * kilo contradict each other: the price is for the pack, and no price per kilo,
 * litre or piece can be backed up (lib/offer-unit packFromStorePrice).
 */
export const UNCLEAR_PACK_NOTE = 'Η συσκευασία';
const UNCLEAR_PACK_RE = /(?:^|\s)η συσκευασια$/;

// Eggs go by the piece, whatever else the name says: 53–63 g is the size of ONE egg
// (My Market's six at 2,70 € read 50,94 €/κιλό, 2026-12-24). «6ΑΔΑ», «10x53-63γρ.»,
// «53+ 6Τμχ», «10 ΑΥΓΑ». Not pasta «με αυγά», nor what is made of the white.
const EGGS_RE = /(?<!(?:με|χωρις|απο|και|&)\s+)(?<![α-ω])α[υβy]γα(?![α-ω])/;
const NOT_EGGS_RE = /ασπραδι|σοκολ|εκπληξη|kinder|παιχνιδ/;
const EGG_COUNT_RE = new RegExp(
  String.raw`(?<![\d.,+\-–])(\d{1,2})\s?(?:${ADA}|(?:τεμ[α-ω]*|τμχ|τ|α[υβy]γα)(?![α-ω]))|(?<![\d.,])(\d{1,2})\s?[x*×χ]\s?(?:4[5-9]|[56]\d|7[0-3])(?!\d)`,
);
export function eggCount(name: string | null | undefined): number | null {
  const n = foldSizes(name ?? '');
  if (!EGGS_RE.test(n) || NOT_EGGS_RE.test(n)) return null;
  const m = n.match(EGG_COUNT_RE);
  const eggs = parseInt(m?.[1] ?? m?.[2] ?? '0', 10);
  return eggs >= 2 && eggs <= 60 ? eggs : null;
}

// Rolls: «Χαρτί Υγείας», «ΥΓΕΙΑΣ SILK 8ΑΡΙ», «Ρ.Υ. 10ΑΡΙ», «Softex Care 8άρι» (Γαλαξίας' own
// words showed €/κιλό beside everyone's €/ρολό). «Σοκολάτα Υγείας» counts no «άρι».
const ROLL_PAPER_RE = /χαρτι\s+(?:υγει|κουζιν)|χαρτοπετσετα\s+ρολ|ρολο\s+κουζιν|(?<![α-ω])ρ(?:ολ)?[./]?\s?υγ?(?![α-ω])|(?:υγειας|softex|zewa|kleenex|endless).*\d\s*αρι(?![α-ω])|\d\s*αρι(?![α-ω]).*υγειας/;

export function unitPrice(name: string | null | undefined, price: number | null | undefined): UnitPrice | null {
  if (!name || !price || !Number.isFinite(price) || price <= 0) return null;
  let n = foldSizes(name).replace(RANGE_RE, ' ').replace(RANGE_TWICE_RE, ' ').trim();
  // The product list of the app joins the name and the product's own unit text.
  if (UNCLEAR_PACK_RE.test(n)) return null;

  // Sold by the kilo (deli counters): the price already answers the question.
  if (PER_KILO_RE.test(n)) return { per: 'κιλό', value: round2(price) };

  const eggs = eggCount(name);
  if (eggs) return perPieces(price, eggs);
  if (CUBES_RE.test(n)) {
    const cubes = parseInt(n.match(CUBES_IN_RE)?.[1] ?? '', 10);
    if (cubes >= 2) return perPieces(price, cubes);
    n = n.replace(LITRES_RE, ' ');
  }

  // «16 ρολά … 1.968kg»: per roll is what people compare (persona test 2026-12-02).
  const rolls = rollsIn(n);
  if (rolls >= 2 && rolls <= 200) return { per: 'ρολό', value: round2(price / rolls) };
  // Toilet / kitchen paper counted in «τεμ.» («SOFTEX … Χαρτί Υγείας 3 Φύλλων
  // 8τεμ 624g») is rolls too — it sorted per kilo (persona test round 4).
  // Not wet toilet paper («Zewa Υγρό Χαρτί Υγείας 42τεμ»): 42 wipes, not 42
  // rolls — it came first in a per-roll sort (round 6).
  if (ROLL_PAPER_RE.test(n) && !/υγρ|moist|wet/.test(n)) {
    const pack = parsePack(name);
    if (pack && pack.via !== 'gift' && pack.units >= 2 && pack.units <= 64) return { per: 'ρολό', value: round2(price / pack.units) };
    // My Market counts rolls as «8άρι», «18άρι» («Kleenex Capitonne Χαρτί
    // Υγείας 18άρι 1,268kg»): those showed and sorted per kilo while the rest
    // were per roll (persona round 8, Γιώργος).
    const ari = n.match(/(\d{1,2})\s*αρι(?=[^α-ωa-z]|$)/);
    const counted = ari ? parseInt(ari[1], 10) : 0;
    if (counted >= 2 && counted <= 64) return { per: 'ρολό', value: round2(price / counted) };
  }

  // Detergent doses win over volume.
  const doses = n.match(DOSES_RE);
  if (doses) {
    const sum = n.match(SUM_COUNT_RE);
    const d = sum ? parseInt(sum[1], 10) + parseInt(sum[2], 10) : parseInt(doses[1] ?? '1', 10) * parseInt(doses[2], 10);
    // Capsules are pieces, as the stores that write «21 κάψουλες» are priced.
    // «344μεζ» is a slip of the store.
    if (d >= 2 && d <= 400 && parseInt(doses[2], 10) <= 200) return { per: /καψουλ|caps|pods/.test(n) ? 'τεμ.' : 'μεζούρα', value: round2(price / d) };
  }

  // Stock cubes: one shop says 6 litres of soup, the next 120 g. All count cubes.
  if (STOCK_RE.test(n)) {
    const cubes = parsePack(name);
    if (cubes?.via === 'count') return perPieces(price, cubes.units);
  }

  // Net weight/volume: count×size, multiplied again by a gift multibuy when
  // the size describes ONE piece ("(9+3 Δώρο) 500ml" = 12×500ml). Not for
  // nappies or containers, whose kg / ml are no contents (NAPPY_RE, CAPACITY_RE).
  // Nor when the price buys one of several packs.
  const noContent = NAPPY_RE.test(n) || (CAPACITY_RE.test(n) && !GIFT_GLASS_RE.test(n)) || isVessel(n) || NOT_BY_WEIGHT_RE.test(n) || severalSizes(n);
  const multi = noContent ? null : n.match(MULTI_SIZE_RE);
  let qty: number | null = null;
  let per: 'κιλό' | 'λίτρο' | null = null;
  const plusQty = noContent ? null : plusSize(n);
  if (plusQty) {
    qty = plusQty.qty; per = plusQty.per;
  } else if (multi) {
    const count = parseInt(multi[1], 10) + plusGift(n);
    const base = toBase(num(multi[2], multi[3]), multi[3]);
    if (count >= 1 && count <= 99) { qty = count * base.qty; per = base.per; }
  } else if (!noContent) {
    const size = n.match(SIZE_RE);
    if (size) {
      const base = toBase(num(size[1], size[2]), size[2]);
      qty = base.qty; per = base.per;
      const pack = parsePack(name);
      if (pack && pack.via === 'gift') qty *= pack.units;
      // «330ml (6τεμ)»: for drinks a volume and a piece count = volume per piece.
      // Weights with a count are usually the total («Ferrero 24τεμ 300g»).
      else if (pack && pack.via === 'count' && sizeOfOne(n, base)) qty *= pack.units;
      else if (pack && pack.via === 'count' && weightOfPieceOrPack(n, size, qty)) qty = null;
    }
  }
  if (qty && per && qty >= 20 && qty <= 50_000) {
    const value = (price / qty) * 1000;
    if (value >= 0.05 && value <= 1000) return { per, value: round2(value) };
  }

  // Last resort: piece count alone (diapers, cups) → €/τεμ.
  const mc = n.match(MULTI_COUNT_RE);
  const total = mc ? parseInt(mc[1], 10) * parseInt(mc[2], 10) : 0;
  if (total >= 2 && total <= 2000) return perPieces(price, total, n);
  const pack = parsePack(name);
  if (!pack) return null;
  const each = n.match(COUNT_RE);
  const pieces = each ? parseInt(each[1], 10) : 0;
  return perPieces(price, pieces >= 2 && pieces <= 200 ? Math.max(pack.units, pieces * giftPacks(n, pieces)) : pack.units, n);
}

// «0,01 €/τεμ.» compares nothing (a wipe, a napkin): under 0,10 € a piece the
// price is given per 100 pieces, as shelf labels do — «1,33 €/100 τεμ.».
// Bin bags, liners and baking sheets cost 0,03 to 0,35 € each: «0,15 €/τεμ.» stood beside
// «3,53 €/100 τεμ.» on the same shelf (persona test r9, 2026-12-31). Always one piece.
const ONE_BY_ONE_RE = /σακουλε|σερβιετ|αντικολλητικ/;
function perPieces(price: number, units: number, n = ''): UnitPrice {
  const each = price / units;
  return each < (ONE_BY_ONE_RE.test(n) ? 0.015 : 0.1) ? { per: '100 τεμ.', value: round2(each * 100) } : { per: 'τεμ.', value: round2(each) };
}

// The price of ONE piece when the shelf price buys several: «(9+3 Δώρο) 330ml»
// = 12 cans, «6x1,5lt», «4x100g». Owner 2026-12-03: the store's own price stays
// the big number; per piece goes under it in small letters, beside €/λίτρο.
// Only beside a €/κιλό or €/λίτρο line — a €/τεμ. or €/ρολό line already says
// it, and for detergents the per-wash price is the one to compare.
export type PiecePrice = { units: number; value: number };

export function piecePrice(
  name: string | null | undefined,
  price: number | null | undefined,
  unit: UnitPrice | null | undefined,
): PiecePrice | null {
  if (!name || !price || !Number.isFinite(price) || price <= 0) return null;
  if (!unit || (unit.per !== 'κιλό' && unit.per !== 'λίτρο')) return null;
  const pack = parsePack(name);
  if (!pack) return null;
  const value = round2(price / pack.units);
  // «0,01 €/τεμ.» for a tissue or a napkin tells nobody anything.
  return value >= 0.05 ? { units: pack.units, value } : null;
}

// The net quantity a name states, in grams or millilitres: «1kg» → 1000 g,
// «3x200g» → 600 g, «(5+1 Δώρο) 330ml» → 1980 ml. null when the name states
// none. Same reading as unitPrice above.
export function netQuantity(name: string | null | undefined): { qty: number; per: 'κιλό' | 'λίτρο' } | null {
  if (!name) return null;
  const n = foldSizes(name).replace(RANGE_RE, ' ');
  const plusQty = plusSize(n);
  if (plusQty) return plusQty;
  const multi = n.match(MULTI_SIZE_RE);
  if (multi) {
    const count = parseInt(multi[1], 10) + plusGift(n);
    const base = toBase(num(multi[2], multi[3]), multi[3]);
    return count >= 1 && count <= 99 ? { qty: count * base.qty, per: base.per } : null;
  }
  const size = n.match(SIZE_RE);
  if (!size) return null;
  const base = toBase(num(size[1], size[2]), size[2]);
  if (base.qty < 0.1) return null; // «Χαρτομάντιλα 8 Αδα 0,0176gr»: kilos were meant
  const pack = parsePack(name);
  const times = pack && (pack.via === 'gift' || (pack.via === 'count' && sizeOfOne(n, base) && !STOCK_RE.test(n))) ? pack.units : 1;
  return { qty: base.qty * times, per: base.per };
}

// Two names for «the same item» must state the same net quantity (within 10 %)
// when both state one. A Σκλαβενίτης ΦΑΓΕ Total 2% 1kg had been filed with the
// 500g tubs of three other stores and was shown beside their 2,97 € prices
// (persona test round 2, 2026-12-02). Unknown on either side: no opinion.
export function sameNetSize(a: string | null | undefined, b: string | null | undefined): boolean {
  const qa = netQuantity(a);
  const qb = netQuantity(b);
  if (!qa || !qb || qa.per !== qb.per) return true;
  // Every way each name can be read (mapping audit 12-06): «80g x 3» = 240 g,
  // «4τεμ 23,5gr» may be 23,5 g or 4 × 23,5 g. Different only if NO reading of
  // one matches a reading of the other.
  const ra = sizeReadings(a as string, qa.qty);
  const rb = sizeReadings(b as string, qb.qty);
  return ra.some((x) => rb.some((y) => Math.abs(x - y) <= 0.1 * Math.max(x, y)));
}

/**
 * One name multiplies and the other states exactly that total: rice «4x125g» and
 * «500g», toothpaste «2x75ml» and «150ml» (2026-12-24: 130 such pairs had no
 * comparison). Not when a gift is added, and not for drinks: two bottles of a
 * litre are not the two-litre bottle, unless one barcode joins the names («proven»:
 * Fairy «2x730ml» and «1460ml»).
 */
export function sameTotalWeight(a: string | null | undefined, b: string | null | undefined, proven = false): boolean {
  const packOf = (name: string | null | undefined) => foldSizes(name ?? '').match(MULTI_SIZE_RE);
  const [ma, mb] = [packOf(a), packOf(b)];
  if (!ma === !mb || GIFT_WORD_RE.test(foldSizes(`${a} ${b}`))) return false;
  const [qa, qb] = [netQuantity(a), netQuantity(b)];
  if (!qa || !qb || qa.per !== qb.per || (!proven && qa.per === 'λίτρο' && qa.qty >= 500)) return false;
  return Math.abs(qa.qty - qb.qty) <= (proven ? 0.03 : 0.005) * qa.qty;
}

// ===== One tin, two weights =====
// Μασούτης writes «Τόνος 2x160γρ.», ΑΒ «2X112 gr» on the very same barcode: with its
// water, and drained. Read as two sizes, the tuna, corn, olives and pickles of ΑΒ and
// Bazaar were compared with nobody's (2026-12-25: 50 pairs with an offer). Only for
// items a barcode joins; by name alone «300g» and «165g» may be two jars.
// «Τυρί Κρέμα με Ελιές» has them for taste, a «Μανιταρόσουπα» is a powder.
const IN_LIQUID_RE = /^(?!.*σουπ).*(?<!(?:^|[^α-ω])(?:με|γευση) )(?:τονο|σαρδελ|σκουμπρ|αντζουγ|γαυρ|καλαμαρ|καλαμποκ|mexico mix|μανιταρ|οσπρ|ρεβιθ|φασολ|αρακ|ντολμ|αμπελοφυλλ|ελι(?:ες|ων)(?![α-ω])|αγγουρ|τουρσι|πικλ|πιπερι(?:α|ες)(?![α-ω])|jalapeno|καπαρη|κομποστ)/;
// Frozen fish is weighed with its coat of ice: «600 γρ. (ΚΒ 510 γρ.)».
const IN_ICE_RE = /7"?\s?θαλασσες/;
const GRAMS_RE = /(?:(?<!\d)(\d{1,2})\s*[x*×χ]\s*)?(\d+(?:[.,]\d+)?)\s*(kg|κιλ|gr|g|γρ)(?![a-zα-ω])/g;
const weightsIn = (n: string): number[] => [...n.matchAll(GRAMS_RE)].map((m) => toBase(num(m[2], m[3]), m[3]).qty * parseInt(m[1] ?? '1', 10));

export function sameTin(a: string | null | undefined, b: string | null | undefined): boolean {
  const [qa, qb] = [netQuantity(a), netQuantity(b)];
  if (!a || !b || qa?.per !== 'κιλό' || qb?.per !== 'κιλό') return false;
  const [na, nb] = [foldSizes(a), foldSizes(b)];
  const saysBoth = (n: string, other: number) => { const all = weightsIn(n); return all.length > 1 && all.some((w) => Math.abs(w - other) <= 0.02 * other); };
  if (saysBoth(na, qb.qty) || saysBoth(nb, qa.qty)) return true;
  if ((parsePack(a)?.units ?? 1) !== (parsePack(b)?.units ?? 1)) return false;
  const ratio = Math.min(qa.qty, qb.qty) / Math.max(qa.qty, qb.qty);
  const text = `${na} ${nb}`;
  return ratio <= 0.9 && ((ratio >= 0.45 && IN_LIQUID_RE.test(text)) || (ratio >= 0.75 && IN_ICE_RE.test(text)));
}

/**
 * The size of a comparison row whose store weighs the shopper's own tin the other
 * way: «2×112g στραγγισμένο», «2×160g, 2×112g στραγγισμένο». Null when both stores
 * say the same, or the row's name states both weights itself.
 */
export function tinNote(source: string | null | undefined, row: string | null | undefined): string | null {
  if (!source || !row || sameNetSize(source, row) || !sameTin(source, row)) return null;
  const [mine, theirs] = [netQuantity(source)!.qty, netQuantity(row)!.qty];
  if (weightsIn(foldSizes(row)).length > 1) return null;
  const sizeIn = (name: string) => { const n = foldSizes(name); return prettySize((n.match(MULTI_SIZE_RE) ?? n.match(SIZE_RE))![0].replace(/\s+/g, '')); };
  const word = IN_ICE_RE.test(foldSizes(`${source} ${row}`)) ? 'καθαρό βάρος' : 'στραγγισμένο';
  return theirs < mine ? `${sizeIn(row)} ${word}` : `${sizeIn(row)}, ${sizeIn(source)} ${word}`;
}

/** The store's name for a comparison row, with that note in place of its size. */
export function nameBeside(source: string | null | undefined, row: string | null | undefined): string | null {
  const note = tinNote(source, row);
  return note && row ? `${splitNameAndSize(row).title}, ${note}` : row ?? null;
}

// «80g x 3», «500gr x4τμχ», «1,5lt x 6»: size first, count after.
const SIZE_X_COUNT_RE = /(\d+(?:[.,]\d+)?)\s*(ml|lt|l|gr|g|γρ|kg)\.?\s*[x×*χ]\s*(\d{1,2})(?![\d.,])/;
/** The count after a size, as the store wrote it. From six up it may be the wholesale carton. */
export function countAfterSize(name: string | null | undefined): number | null {
  const k = parseInt(foldLetters(name ?? '').match(SIZE_X_COUNT_RE)?.[3] ?? '0', 10);
  return k >= 2 && k <= 99 ? k : null;
}
function sizeReadings(name: string, qty: number): number[] {
  const out = [qty];
  // «1,5g x 5 τμχ» are five sachets of 0,3 g (Γαλαξίας' vanilla): each, or in all.
  const rev = foldLetters(name).match(SIZE_X_COUNT_RE);
  const k = countAfterSize(name);
  if (rev && k) {
    const one = toBase(num(rev[1], rev[2]), rev[2]).qty;
    out.push(one, one * k);
  }
  const pack = parsePack(name);
  // Only a piece COUNT («4τεμ 23,5gr») is ambiguous; «6x400γρ» is already 2400 g.
  if (pack && pack.via === 'count' && pack.units >= 2) { out.push(qty * pack.units); out.push(qty / pack.units); }
  return out;
}

// ===== Wrong-size link guard =====
// An offer linked to a canonical Product of a DIFFERENT pack size (Parodontax
// 500ml → 560ml, TOTAL 1kg → 3x200g) puts the wrong price on that product.
// sizeConflict says so only when BOTH sides state a confident size of the same
// kind and NO reasonable reading matches (sameNetSize: 10 %, «80g x 3»,
// «4τεμ 23,5gr»). Everything doubtful is NOT a conflict: a false alarm unlinks
// a good offer, a miss merely leaves today's behaviour.
//
// Exemptions (reason prefix «exempt:»):
//  - approximate: «~800 γρ», «περίπου», «ανά κιλό», «/kg» — sold by weight, the
//    pack size is nominal.
//  - nappies: the kg on the label is the BABY's weight, not the pack.
//  - drained: canned fish / pulses / mushrooms / olives… state net weight at
//    one store and drained weight at another (same can: 160 g vs 104 g, 2x160
//    vs 2x112). Drained/net is typically 0.55–0.9, so a smaller:larger ratio in
//    that band is accepted — but only with the same piece multiplier, so
//    2x160 against 160 stays a conflict.
//  - a size is only believed when sane: 5 g/ml … 30 kg/l. «[1 ml]», «2g» (a
//    cut-off name), «4x28kg» / «700lt» (typos for γρ / ml) are junk, not sizes.
//    unitInfo also must not be a unit PRICE («2.13€/κιλ»).
const APPROX_RE = /~|περιπου|\/\s*(?:kg|κιλο)/;
export const DRAINED_RE = /τονο|σαρδελ|σκουμπρ|αντζουγ|κονσερβ|καλαμποκ|μανιταρ|οσπρ|ρεβιθ|φασολ|αρακ|ντολμ|(?:^|[^α-ω])ελι(?:ες|ων)(?=[^α-ω]|$)/;
// «6ΑΔΑ», «2 Pack», «(6TEM)»: the piece count some stores write after the size
// of ONE piece.
const ADA_RE = /(\d{1,2})\s*(?:αδ(?:α|ες|ας)|pack|tem)(?=[^α-ωa-z]|$)/;
const SANE = (v: number) => v >= 5 && v <= 30000;
const UNIT_WORD_RE = /^(?:καθε\s+)?(?:κιλο|λιτρο|τεμαχιο|μεζουρα|μετρο|συσκευ\S*|συσκ\.?|τεμ\.?)$/;
const UNIT_PRICE_RE = /€|\d\s*\/\s*(?:κιλ|λιτ|kg|l)/i;

/**
 * The size a product record states («650 g»), for showing. Null when the
 * stored text is a store's price per kilo («13.25€/κιλ»): it was copied once
 * and never follows the price, and on 2026-12-22 one in three matched no
 * price of the last 30 days. Null too for a bare unit word («Κιλό», «Κάθε
 * συσκευασία», ~5,000 products): it is what a store counts in, not a size.
 */
export function storedSize(unitInfo: string | null | undefined): string | null {
  const t = (unitInfo ?? '').trim();
  // «1 g» on every loose fruit, cheese and meat of Μασούτης is its blank for «by the kilo».
  if (UNIT_WORD_RE.test(foldSizes(t)) || /^1\s?g$/i.test(t)) return null;
  return t && t !== '-' && t !== '—' && !/€|eur/i.test(t) && !UNIT_PRICE_RE.test(t) ? t : null;
}

type Reading = { per: 'κιλό' | 'λίτρο'; vals: number[]; mult: number };
function readingsOf(text: string | null | undefined): Reading | null {
  const q = netQuantity(text);
  if (!q || !text) return null;
  const vals = sizeReadings(text, q.qty);
  const ada = foldSizes(text).match(ADA_RE);
  const k = ada ? parseInt(ada[1], 10) : 0;
  if (k >= 2 && k <= 48) vals.push(q.qty * k);
  return { per: q.per, vals, mult: parsePack(text)?.units ?? (k >= 2 ? k : 1) };
}

export function sizeConflict(
  offerName: string | null | undefined,
  product: { name: string; unitInfo?: string | null },
): { conflict: boolean; reason: string } {
  const ok = (reason: string) => ({ conflict: false, reason });
  const o = readingsOf(offerName);
  if (!o) return ok('ok: offer states no size');
  if (!SANE(o.vals[0])) return ok('ok: offer size implausible');
  const info = product.unitInfo && !UNIT_PRICE_RE.test(product.unitInfo) ? product.unitInfo : null;
  const cands = [readingsOf(product.name), readingsOf(info)]
    .filter((c): c is Reading => !!c && c.per === o.per && SANE(c.vals[0]));
  if (!cands.length) return ok('ok: product states no comparable size');
  if (cands.some((c) => o.vals.some((x) => c.vals.some((y) => Math.abs(x - y) <= 0.1 * Math.max(x, y))))) {
    return ok('ok: same size');
  }
  const text = foldSizes(`${offerName} ${product.name}`);
  if (APPROX_RE.test(text) || PER_KILO_RE.test(text)) return ok('exempt: approximate weight');
  if (NAPPY_RE.test(text)) return ok('exempt: nappies');
  const drained = DRAINED_RE.test(text) && cands.some((c) => c.mult === o.mult && o.vals.some((x) => c.vals.some((y) => {
    const r = Math.min(x, y) / Math.max(x, y);
    return r >= 0.55 && r <= 0.9;
  })));
  if (drained) return ok('exempt: drained weight');
  const unit = o.per === 'κιλό' ? 'g' : 'ml';
  return { conflict: true, reason: `size ${Math.round(o.vals[0])}${unit} vs ${Math.round(cands[0].vals[0])}${unit}` };
}

// What a pipeline does with a size conflict on a candidate link. A GTIN is
// proof (the owner reviews the odd one), so it is only logged; a link that rests
// on a name match («cache», catalog SKU) is refused.
export type LinkSizeAction = 'allow' | 'log' | 'refuse';
export function sizeLinkAction(provenByBarcode: boolean, conflict: boolean): LinkSizeAction {
  if (!conflict) return 'allow';
  return provenByBarcode ? 'log' : 'refuse';
}

// «1kg + 250g» → 1250 g, «400+100 ml» → 500 ml; null when the name adds
// nothing up, or two parts of a different kind.
function plusSize(n: string): { qty: number; per: 'κιλό' | 'λίτρο' } | null {
  const bare = n.match(BARE_PLUS_RE);
  if (bare) return toBase(parseInt(bare[1], 10) + parseInt(bare[2], 10), bare[3]);
  const gift = n.match(BARE_GIFT_RE);
  if (gift) return toBase(parseInt(gift[1], 10) + parseInt(gift[2], 10), gift[3]);
  const more = n.match(PERCENT_SIZE_RE);
  if (more) {
    const { qty, per } = toBase(num(more[1], more[2]), more[2]);
    return { qty: Math.round(qty * (100 + parseInt(more[3], 10))) / 100, per };
  }
  const plus = n.match(PLUS_SIZE_RE);
  const m = plus ?? n.match(AND_SIZE_RE);
  if (!m) return null;
  const packs = plus ? parseInt(n.slice(0, plus.index).match(TIMES_BEFORE_RE)?.[1] ?? '1', 10) : 1;
  const a = toBase(num(m[1], m[2]), m[2]);
  const b = toBase(num(m[3], m[4]), m[4]);
  return a.per === b.per ? { qty: packs * a.qty + b.qty, per: a.per } : null;
}

function round2(v: number): number {
  return Math.round(v * 100) / 100;
}

// ===== Title / size split for cards =====
// A 2-line title clamp routinely ate the pack size («… Οικογενειακό Γάλα 1,5…»),
// and the size is what a shopper compares. Peel a TRAILING size token off the
// name so the card can print it on its own line. Conservative: only a token
// at the very end splits (never mid-name, never a diaper weight range like
// «Νο4 (9-14kg)» — the lookbehind refuses a token glued to a range dash).
//
// Ice cream is sold by weight AND volume («3*80ΓΡ/110ML»): the pair is one
// size. Peeling only the last half left the title ending in «3*80ΓΡ/» with
// «110ML» printed under it (seen on the product page, 2026-11-15). «1kg+250g»
// and «400+100 ml» are one size too: the card said «Ρύζι 1kg+» and «250g».
// «~2,35 κιλ» (ΑΒ) keeps its «about»; the case count of «12/1,4lt» (My Market)
// goes (2026-12-24: titles ended in «~», «12/», «6 μπάρες*»).
const ONE_SIZE = String.raw`(?:\d{1,3}\s*${PIECE_WORD}?\s*[x*×χ]\s*)?\d+(?:[.,]\d+)?\s*(?:ml|lt|l|λιτ|λτ|gr|g|γρ?|kg|κιλ)\.?`;
const TRAILING_SIZE_RE = new RegExp(
  String.raw`(?<![\d\-–])\s*\(?\s*(?:(?:[6-9]|[1-9]\d)\/)?(~?\s*(?:${ONE_SIZE}\s*(?:\/|\+\s*(?:δ[ωώ]ρο\s*)?)\s*|\d{3,4}\+)?${ONE_SIZE})\s*\)?\s*[.,]?\s*$`,
  'i',
);
// «340ΓΡ.(Σ.Β.285ΓΡ.)» (Γαλαξίας, often cut off: «355ΓΡ(ΣΒ2»), «400gr (Στραγγιστό Βάρος 280gr)»: the
// drained weight. Read as the size, a 400 g tin said «280g» beside its price per kilo (persona test r10).
const DRAINED_END_RE = /(\d\s?(?:γρ?|gr?)\.?)\s*[/(]?\s*(?:σ\.?\s?β\.?|στρ(?:αγγ?[α-ωάέήίόύώ]*)?\s*\.?\s*β(?:[αά]ρος)?\.?)\s*(\d[\d.,x×χ*]*)\s*(γρ?|gr?)?\.?\s*\)?\s*$/i;
const STARS_FIRST_RE = new RegExp(String.raw`^.*?${BRANDY}\*`, 'i');
const PIECES_TIMES_RE = new RegExp(String.raw`(\d)\s*${PIECE_WORD}?\s*[xχ*×]\s*(?=\d)`, 'giu');

export type NameParts = { title: string; size: string | null };

// The size as a card or a comparison row prints it, one way for every store:
// «3Χ200ΓΡ» (Γαλαξίας), «3x200gr» and «3*200g» all read «3×200g», «1.5LT»
// reads «1,5lt» (persona round 6: Ελένη could not tell the rows were the same
// pack). DISPLAY ONLY — parse the store's own text, never this.
// My Market writes 1480 ml as «1,480ml» and 504 g of paper as «0,504gr»: read out
// as they stand, one and a half millilitres. Three digits after the mark are
// thousandths of a kilo or a litre. Under one kilo or litre every store's size is
// said in g and ml («0,7lt» beside «700ml»). «0,0176gr» says nothing (2026-12-24).
const THOUSANDS_RE = /(?<![\d.,])(\d{1,2})[.,](\d{3})(?=\s*(?:g|gr|γρ?|ml|μλ)\.?(?![a-zα-ω]))/giu;
const UNDER_ONE_RE = /(?<![\d.,])0[.,](\d{1,3})(kg|lt)/g;
export function prettySize(size: string | null | undefined): string | null {
  if (!size || /^0[.,]0\d+\s*(?:g|γ|m|μ)/i.test(size)) return null;
  return size
    .replace(PIECES_TIMES_RE, '$1×')
    .replace(THOUSANDS_RE, (_, whole, rest) => String(Number(whole + rest)))
    .replace(/(\d)\.(\d{1,2})(?!\d)/g, '$1,$2')
    .replace(/(\d)\s*(?:γραμμ[α-ω]*|γρ?|grs?|g)\.?(?![a-zα-ω])/giu, '$1g')
    .replace(/(\d)\s*(?:κιλ[α-ω]*|[kκ]gr?)\.?(?![a-zα-ω])/giu, '$1kg')
    .replace(/(\d)\s*(?:ml|μλ)\.?(?![a-zα-ω])/giu, '$1ml')
    .replace(/(\d)\s*(?:λιτ[α-ω]*|λτ|lt|l)\.?(?![a-zα-ω])/giu, '$1lt')
    .replace(/(\d)\s*(?:τεμ[α-ω]*|τμχ)\.?(?![a-zα-ω])/giu, '$1τεμ.')
    // «14μεζ 700lt», «Penne 500kg»: a slip for ml and g, as foldLetters reads it.
    .replace(/(?<![\d.,])([2-9]\d\d|[1-3]\d{3})(lt|kg)/g, (_, n, unit) => `${n}${unit === 'kg' ? 'g' : 'ml'}`)
    .replace(/(\d)\.(\d{3})(?=kg|lt)/g, '$1,$2')
    .replace(UNDER_ONE_RE, (_, part, unit) => `${Number(part.padEnd(3, '0'))}${unit === 'kg' ? 'g' : 'ml'}`);
}

// Stock cubes «20 Χ 12ΛΤ»: the shopper buys one box, enough for 12 litres of soup.
const SOUP_CARTON_RE = /^\d{1,3}[x*×χ/](?=\d{1,2}(?:lt|l|λτ)$)/iu;

export function splitNameAndSize(name: string | null | undefined): NameParts {
  if (!name) return { title: name ?? '', size: null };
  const drained = name.match(DRAINED_END_RE);
  if (drained) {
    const { title, size } = splitNameAndSize(name.slice(0, drained.index! + drained[1].length));
    return size ? { title, size: drained[3] ? `${size} (στρ. ${drained[2]}${drained[3]})` : size } : { title: name, size: null };
  }
  // A perfume and its deodorant in one box: «150ml» under it is the size of neither.
  if (SET_RE.test(foldLetters(name))) return { title: name, size: null };
  const head = name.match(STARS_FIRST_RE)?.[0] ?? '';
  const m = name.slice(head.length).match(TRAILING_SIZE_RE);
  if (!m || m.index === undefined) return { title: name, size: null };
  const title = name.slice(0, head.length + m.index).replace(/[\s,.\-–(]+$/, '').trim();
  // «Γάλα 1lt» — a one-word title is worse than the clamp; keep it whole.
  if (title.split(/\s+/).filter(Boolean).length < 2) return { title: name, size: null };
  const size = m[1].replace(/\s+/g, '').replace(/\.$/, '').replace(/\.?\+δ[ωώ]ρο/i, ' + δώρο ');
  const read = foldLetters(name);
  if (AIR_RE.test(read)) return { title, size: size.replace(/^([5-9]|[1-9]\d)(?:lt?|λτ)$/iu, '$1ml') };
  return { title, size: STOCK_RE.test(read) ? size.replace(SOUP_CARTON_RE, '') : size };
}

// How many are in the pack, at the end of a name: «… 58 πλύσεις», «… (52τμχ)», «… 4x15τεμ.»,
// «… 60+20μεζ». Said only there, and a card cut it: of two SKIPs side by side one was for 84
// washes and one for 100 (2,200 of 18,210 offers, 2027-01-01). Not «Νο4+12τεμ»: a nappy's number.
const COUNT_WORDS: [RegExp, string][] = [
  [/^(?:τεμ|τμχ?$|pcs)/iu, 'τεμ.'], [/^(?:μεζ|mez)/iu, 'μεζούρες'], [/^πλ/iu, 'πλύσεις'], [/^φ[ύυ]/iu, 'φύλλα'], [/^(?:κ[άα]|caps)/iu, 'κάψουλες'],
  [/^ταμ/iu, 'ταμπλέτες'], [/^ρο/iu, 'ρολά'], [/^κ[ύυ]/iu, 'κύβοι'], [/^φα/iu, 'φακελάκια'], [/^πυρ/iu, 'πυραμίδες'],
];
const COUNT_END_RE = new RegExp(
  String.raw`\s*\(?\s*((?<![\d.,])\d{1,2}\s*[xχ×*]\s*\d{1,3}|(?<![\p{L}\d.,])\d{1,3}(?:\+|\s\+\s)\d{1,3}|(?<![\d.,\-–+/])\d{1,4})`
  + String.raw`\s*(τεμ(?:[άα]χια)?|τμχ?|pcs|μεζ(?:ο[ύυ]ρες)?|mez|πλ[ύυ]σεις|φ[ύυ]λλ(?:α|ων)|κ[άα]ψουλες|caps|ταμπλ[έε]τες|ρολ[άα]|κ[ύυ]βοι|φακελ[άα]κια|πυραμ[ίι]δες)\.?\s*\)?[\s.]*$`, 'iu');
// «Μπίρα 5x330ml +1 Δώρο», «6x330ml (5+1 Δώρο)»: the gift stands behind the size.
const GIFT_END_RE = /^(.*?\S)\s*\(?\s*(?:(\d{1,2})\s*)?\+\s*(\d{1,2})\s*δ[ωώ]ρο\.?\s*\)?[\s.]*$/iu;
const EGGS_END_RE = /\s(\d{1,2})\s*[xχ×*]\s*(\d{2}\s*-\s*\d{2})\s*(?:γρ?|gr?)\.?\s*$/iu;
const FREE = String.raw`(?:δ[ωώ]ρο|δωρε[άα]ν(?:\s+προ[ιϊΐί][όο]ν)?)`;
const WEIGHT_GIFT_RE = new RegExp(String.raw`^(.*\d\s*(?:kg|gr?|γρ?|ml|lt|l)\.?\s*\+\s*\d[\d.,]*\s*(?:kg|gr?|γρ?|ml|lt|l)\.?|.*\s\d{3,4}\+\d{2,4}\s*(?:γρ?|gr?|ml)\.?)\s*${FREE}\.?\s*$`, 'iu');
// «650g +20% Δωρεάν Προϊόν», «800gr (+35% Δωρεάν Προϊόν)»: the chicken of four stores.
const PERCENT_GIFT_RE = new RegExp(String.raw`^(.*\d\s*(?:kg|gr?|γρ?|ml|lt|l)\.?)\s*\(?\s*\+\s*(\d{1,3})\s*%\s*${FREE}\.?\s*\)?\s*$`, 'iu');
// «… 400gr 20% Φθηνότερα», «… 500ml. (Επιστρεφόμενη Φιάλη)», «Σκόρδο 50gr Γυάλινο Βάζο»: one size, and
// words behind it that state no number of their own (a second size, «+ Ποτήρια», a set stay whole).
const SIZE_INSIDE_RE = /^(\D*?(?:\S*\d\S*\s+\D*?){0,2}?\S\s+\d[\d.,xχ×*]*\s*(?:kg|gr?|γρ?|ml|lt|l)\.?)(?:\s+|(?=[(/]))\/?\s*(\(?(?:έκπτωση\s*)?[-–]?\s?\d{1,2}\s?%(?:\s*φθην[α-ωά-ώ]*)?\)?|1\s?τεμ[α-ωά-ώ]*\.?|[^\d+&€]+)$/iu;
const NOT_INSIDE_RE = /δ[ωώ]ρο|ποτ[ήη]ρ|σετ(?![α-ωά-ώ])|[x×*]\s*$/iu;
// «1 kgr», «1κιλό»: as one more way to write it, for the size at the end.
const plainKilo = (s: string) => s.replace(/(\d\s?)(?:[kκ]gr|κιλ[όο])\.?(?=\s*$)/iu, '$1kg');
// «Coca-Cola 2x1lt», «Campari 700ml»: a name of one long word still says what it is.
const ONE_WORD = /^\S{5,}$/u;

// What people count, before the weight: a detergent said «4,5lt» and toilet paper «704g»
// under its name, and the 100 washes or 8 rolls stood in the part a card cuts (persona test
// r11, Κατερίνα; 600 offers, 2027-01-01). «8τεμ.» and «8άρι» are rolls only on paper in rolls.
const COUNTED_END_RE = /[\s,(]*(?<![\d.,\-–+/\p{L}])(\d{1,3}(?:\s?\+\s?\d{1,2})?)\s*(μεζ(?:ο[ύυ]ρες)?|mez|πλ[ύυ]σεις|ρολ[άα]|κ[ύυ]βοι|τεμ(?:[άα]χια)?|τμχ?|[άα]ρι)\.?\s*\)?[\s.]*$/iu;
function countedFirst(name: string, { title, size }: NameParts): NameParts {
  const m = title.match(COUNTED_END_RE);
  if (!m || !size) return { title, size };
  const word = COUNT_WORDS.find(([re]) => re.test(m[2]))?.[1] ?? 'τεμ.';
  const rolls = word === 'ρολά' || (word === 'τεμ.' && unitPrice(name, 100)?.per === 'ρολό');
  if (word === 'τεμ.' && !rolls) return { title, size };
  const rest = title.slice(0, m.index).replace(/[\s,.\-–/(]+$/, '').trim();
  if (rest.split(/\s+/).filter(Boolean).length < 2) return { title, size };
  return { title: rest, size: `${m[1].replace(/\s+/g, '')} ${rolls ? 'ρολά' : word} · ${size}` };
}
// «Pampers … Mega Pack (58τεμ) Νο4», «Babylino … 46τεμ Νο4+ (10-15Kg)»: My Market writes the
// pieces before the number, and the card said no count at all.
const PIECES_INSIDE_RE = /\s*\(?\s*(?<![\d.,]|[+×*]\s?|\d\s?[xχ]\s?)(\d{1,3})\s*(?:τεμ|τμχ)\.?\s*(?:\)|\/)?(?=\s)/giu;
const EGGS_INSIDE_RE = /\s(\d{1,2})\s*(?:τεμ\.?|τμχ\.?|[άα]δ(?:α|ες))\s*(\d{2}\s*-\s*\d{2})\s*(?:γρ?|gr?)\.?(?![\p{L}])/iu;
// «Βαφή Μαλλιών 7/1 Ξανθό 1 Τεμάχιο»: one is one; the words took the shade's place.
const ONE_PIECE_RE = /\s+1\s?τεμ(?:[άα]χιο)?\.?\s*$/iu;

/**
 * The name and what the pack holds, for a card: the size at its end, else how many
 * pieces, washes or sheets it says there. DISPLAY ONLY, like prettySize.
 */
export function packAtEnd(name: string | null | undefined): NameParts {
  const own = splitNameAndSize(name);
  if (name && own.size) return countedFirst(name, own);
  if (!name) return own;
  if (ONE_PIECE_RE.test(name)) {
    const bare = name.replace(ONE_PIECE_RE, '');
    if (bare.split(/\s+/).length >= 2) return packAtEnd(bare);
  }
  const text = plainKilo(name.normalize('NFC'));
  const kilo = text === name ? own : splitNameAndSize(text);
  if (kilo.size) return kilo;
  // «· » stands for the second word splitNameAndSize asks for.
  const single = splitNameAndSize(`· ${text}`);
  if (single.size && ONE_WORD.test(single.title.slice(2))) return { title: single.title.slice(2), size: single.size };
  const eggs = text.match(EGGS_END_RE);
  if (eggs && eggCount(name)) return { title: text.slice(0, eggs.index).trim(), size: `${eggs[1]}×${eggs[2]}g` };
  const weight = text.match(WEIGHT_GIFT_RE);
  if (weight) {
    const { title, size } = splitNameAndSize(weight[1]);
    if (size?.includes('+')) return { title, size: `${size.replace(/\s*\+\s*/, ' + ')} δώρο` };
  }
  const free = text.match(PERCENT_GIFT_RE);
  if (free) {
    const { title, size } = splitNameAndSize(free[1]);
    if (size) return { title, size: `${size} + ${free[2]}% δώρο` };
  }
  const inside = text.match(SIZE_INSIDE_RE);
  if (inside && !NOT_INSIDE_RE.test(inside[2]) && !SET_RE.test(foldLetters(text))) {
    const { title, size } = splitNameAndSize(inside[1]);
    const rest = /^1\s?τεμ/iu.test(inside[2]) ? '' : ` ${inside[2].trim()}`;
    if (size) return { title: title + rest, size };
  }
  const gift = text.match(GIFT_END_RE);
  if (gift) {
    const { title, size } = splitNameAndSize(gift[1]);
    return size ? { title, size: gift[2] ? `${size} (${gift[2]}+${gift[3]} δώρο)` : `${size} + ${gift[3]} δώρο` } : own;
  }
  const m = text.match(COUNT_END_RE);
  if (!m) {
    const boxed = eggCount(name) ? text.match(EGGS_INSIDE_RE) : null;
    if (boxed) return { title: text.replace(boxed[0], '').trim(), size: `${boxed[1]}×${boxed[2].replace(/\s/g, '')}g` };
    const pieces = NAPPY_RE.test(foldSizes(name)) ? [...text.matchAll(PIECES_INSIDE_RE)] : [];
    if (pieces.length === 1) return { title: text.replace(pieces[0][0], '').replace(/\s+/g, ' ').trim(), size: `${pieces[0][1]}τεμ.` };
  }
  if (!m || m[1] === '1') return own;
  const title = text.slice(0, m.index).replace(/[\s,.\-–/(]+$/, '').trim();
  if (title.split(/\s+/).filter(Boolean).length < 2) return own;
  const word = COUNT_WORDS.find(([re]) => re.test(m[2]))![1];
  return { title, size: `${m[1].replace(/\s+/g, '').replace(/[xχ*]/iu, '×')}${word === 'τεμ.' ? '' : ' '}${word}` };
}

/**
 * The size under a product's name in the catalogue: what the name itself says, and
 * the one on file where the name says none. «1 l» stood under beers of 500ml and
 * «500 g» under fifteen eggs, while the name lost its true size to that line (persona
 * test r10: 913 of 17,385 products that state both). Eggs are counted: 53-63 g is one egg.
 * «Το κιλό» and «Η συσκευασία» stay: they say what the price buys.
 */
export function shownSize(name: string | null | undefined, unitInfo: string | null | undefined): string | null {
  const stored = prettySize(storedSize(unitInfo));
  const fixed = foldSizes(stored ?? '');
  if (stored && (PER_KILO_RE.test(fixed) || UNCLEAR_PACK_RE.test(fixed))) return stored;
  const eggs = eggCount(name);
  if (eggs) return `${eggs}τεμ.`;
  const own = prettySize(countedFirst(name ?? '', splitNameAndSize(name)).size);
  const n = foldSizes(name ?? '');
  const [says, filed] = [netQuantity(name), netQuantity(stored)];
  if (!stored) return own ?? (GIFT_END_RE.test(name ?? '') ? null : packAtEnd(name).size);
  // «20 Φακελάκια 1.6gr» + «20x1.6gr»: the one on file says the whole of it.
  const whole = foldSizes(stored).match(MULTI_SIZE_RE);
  if (own && says && whole && !MULTI_SIZE_RE.test(n) && says.qty <= 60 && Math.abs(num(whole[2], whole[3]) - says.qty) < 0.05 * says.qty && new RegExp(String.raw`(?<!\d)${whole[1]}(?!\d)`).test(n)) return stored;
  const count = filed ? 0 : parseInt(stored, 10) || 0;
  const counted = [parsePack(name ?? '')?.units];
  // «Σακούλες 25L» + «30 τεμ.»: the name leaves out how many.
  if (own) return count >= 2 && counted[0] === undefined && !new RegExp(String.raw`(?<!\d)${count}(?!\d)`).test(n) ? `${own} · ${stored.replace(/^κάθε συσκ\S*\s*/i, '')}` : own;
  if (says && filed) return says.per === filed.per && sameNetSize(name, stored) ? stored : null;
  if (filed) return stored;
  // «1 τμχ» is a store's blank too: the name that counts («30τεμ», «2x20τεμ») is right.
  const times = n.match(MULTI_COUNT_RE);
  if (times) counted.push(parseInt(times[1], 10) * parseInt(times[2], 10));
  return count > 0 && counted[0] !== undefined && !counted.includes(count) ? null : stored;
}
