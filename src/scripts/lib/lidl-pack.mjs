// What is in the pack, from the text Lidl prints beside the price. Pure.
//
// The other stores write the size in the name, in one of a few forms the whole app
// reads (lib/pack-info, lib/packaging). Lidl writes it apart and in its own words:
// «Κάθε συσκ. 6 x 330 ml», «680 g (4 τεμ.)», «425 ml (285 g)», «60 g 3 + 1 δώρο».
// Read as they are, the baguette «2+1 Δώρο» cost 5,13 €/κιλό instead of 1,71, and
// of 202 pairs that share a barcode with another store 44 were never compared: the
// name «ΖΑΓΟΡΙ Φυσικό μεταλλικό νερό» does not say six bottles (2026-12-24).

const NUMBER = String.raw`\d+(?:[.,]\d+)?`;
const WEIGHT = String.raw`${NUMBER}(?:g|kg|ml|lt)`;

// «Κάθε συσκ. 1,16 L · 1 μεζ. = 0,07€» → «1,16lt»; «1 Κg» with a Greek Κ, and the
// bananas' «To κιλό» with a Latin T and o (it was printed as a red badge).
const tidy = (text) => String(text ?? '')
  .split(' · ')[0]
  .replace(/^\s*[TΤ][oο]\s+(?=[κτ])/i, 'Το ')
  .replace(/^\s*(?:κ[άα]θε\s+)?συσκ(?:ευασία|\.)?\s*(?=\d)/i, '')
  .replace(/(\d)\s*[kκ]g(?![a-zα-ω])/giu, '$1kg')
  .replace(/(\d)\s*(?:gr?|γρ)\.?(?![a-zα-ωά-ώ])/giu, '$1g')
  .replace(/(\d)\s*ml(?![a-z])/gi, '$1ml')
  .replace(/(\d)\s*lt?(?![a-z])/gi, '$1lt')
  .replace(/(\d)\s*cm(?![a-z])/gi, '$1cm')
  .replace(/(\d)\s*τεμ(?:άχι[αο]|\.)?(?![α-ω])/giu, '$1τεμ.')
  .replace(/(\d)\s*[x×χ]\s*(?=\d)/giu, '$1x')
  .replace(/(\d(?:g|kg|ml|lt|cm|τεμ\.))\s*\/\s*(?=\d)/g, '$1 / ')
  .replace(/\s+/g, ' ')
  .trim();

// «2+1 Δώρο»: the price is for all three when it is two thirds of the crossed-out one.
function giftPieces(price) {
  const m = String(price.discount?.discountText ?? '').match(/^\s*(\d{1,2})\s*\+\s*(\d{1,2})\s*δώρο\s*$/i);
  if (!m) return null;
  const pay = Number(m[1]);
  const take = pay + Number(m[2]);
  return price.oldPrice > 0 && Math.abs((price.oldPrice / price.price) * (pay / take) - 1) <= 0.02 ? { take, words: `${m[1]}+${m[2]} δώρο` } : null;
}

/**
 * The size as the app writes it: «110g», «6x330ml», «4τεμ. 680g» (the weight is of
 * all four), «540g» (what Lidl's own price per kilo counts of «600 g (540 g)»),
 * «400g+100g δώρο», «3x300g (2+1 δώρο)». A text without a size («Το κιλό», «Κάθε
 * συσκευασία») or with several («70g, 90g, 100g») stays; null when there is none.
 */
export function packOf(price) {
  const text = tidy(price?.packaging?.text);
  if (!text) return null;
  const is = (pattern) => text.match(new RegExp(`^${pattern}$`, 'i'));
  let m;
  if ((m = is(String.raw`(${WEIGHT}) ?\((\d+τεμ\.)\)`))) return `${m[2]} ${m[1]}`;
  if ((m = is(String.raw`${WEIGHT} ?\((${NUMBER}g)\)`))) return m[1];
  if ((m = is(String.raw`${WEIGHT} ?\((\d+x${WEIGHT})\)`))) return m[1];
  if ((m = is(String.raw`(\d+)τεμ\. ?\+ ?(\d+)τεμ\. δώρο ?\((${WEIGHT})\)`))) return `${Number(m[1]) + Number(m[2])}τεμ. ${m[3]}`;
  if ((m = is(String.raw`(${WEIGHT}) (\d+) ?\+ ?(\d+) δώρο`))) return `${Number(m[2]) + Number(m[3])}x${m[1]} (${m[2]}+${m[3]} δώρο)`;
  if ((m = is(String.raw`(\d+) ?\+ ?(\d+) δώρο ?x ?(${WEIGHT})`))) return `${Number(m[1]) + Number(m[2])}x${m[3]} (${m[1]}+${m[2]} δώρο)`;
  if ((m = is(String.raw`(${WEIGHT}) ?\+ ?(${WEIGHT}) δώρο`))) return `${m[1]}+${m[2]} δώρο`;
  if ((m = is(String.raw`\(?(${NUMBER}cm) ?x ?(${NUMBER}) ?m\)?`))) return `${m[1]} x ${m[2]}m`;
  if ((m = is(String.raw`(\d+τεμ\.)\)`))) return m[1];
  const gift = is(WEIGHT) && giftPieces(price);
  return gift ? `${gift.take}x${text} (${gift.words})` : text;
}

// One size: not a unit («Το κιλό») and not a choice of packs («135g / 150g»).
const ONE_SIZE = new RegExp(String.raw`^(?:(?:\d+τεμ\. )?(?:\d+x)?${WEIGHT}(?:\+${WEIGHT} δώρο)?(?: \(\d+\+\d+ δώρο\))?|(?:\d+x)?\d+τεμ\.|${NUMBER}cm x ${NUMBER}m)$`);

const bare = (s) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[\s.]+/g, '').replace(/γρ|gr/g, 'g').replace(/(\d)l(?!t)/g, '$1lt');

/** The name as another store would write it: «ΖΑΓΟΡΙ Φυσικό μεταλλικό νερό 6x1,5lt». */
export function nameWithPack(name, pack) {
  if (!pack || !ONE_SIZE.test(pack) || bare(name).includes(bare(pack))) return name;
  return `${name} ${pack}`;
}
