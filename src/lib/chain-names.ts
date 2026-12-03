// Store names that say something the shelf price does not.
//
// Γαλαξίας names some single items with the wholesale case count in front of
// the size: «HELLMANN'S ΚΕΤΣΑΠ 12X550 ΓΡ» at 4,14 € is ONE 550 g bottle, and
// «KNORR NOODLES 11x70ΓΡ» at 0,88 € is one 70 g pack. Read as written, the card
// said 0,47 €/κιλό and 0,06 € per piece, and «12X550» never looked the same
// size as the other stores' 550 g, so those items got no comparison (12-03).
//
// The name alone cannot tell: «ΖΑΓΟΡΙ ΝΕΡΟ 12x500ml» (2,25 €) IS a 12-pack and
// «PASSATA ΓΚΡΕΚΑ 12x500gr» (0,87 €) is one carton. The shop's own shelf figure
// can: Magento's cost_per_unit (€ per κιλό/λίτρο, of the regular price) gives
// the net quantity the price buys — 4,14 € at 7,53 €/κιλό = 550 g, one bottle;
// 2,25 € at 0,375 €/λίτρο = 6 l, twelve bottles. So the count is dropped only
// when the shop's figure says ONE piece of a 6+ «pack»; without the figure the
// name is left alone.
//
// Pure + strip-safe (imported by the .mjs adapters and the backfill script).

const MIN_CASE = 6;
const PACK = /(^|[^\d.,])(\d{1,2})\s*[xχ×*]\s*(\d+(?:[.,]\d+)?)(\s*)(γρ\.?|gr\.?|g|ml|lt|l|kg)(?=[^a-zα-ω]|$)/i;

export function dropCaseCount(
  name: string,
  regularPrice: number | null | undefined,
  costPerUnit: number | null | undefined,
): string {
  if (!regularPrice || !costPerUnit || !(regularPrice > 0) || !(costPerUnit > 0)) return name;
  const m = name.match(PACK);
  if (!m || m.index === undefined) return name;
  const count = parseInt(m[2], 10);
  const size = parseFloat(m[3].replace(',', '.'));
  const unit = m[5].toLowerCase();
  const one = unit === 'kg' || unit === 'lt' || unit === 'l' ? size * 1000 : size; // g or ml
  // Small packs are real (and the shop's own figure is wrong for them: it
  // prices «RIO mare Τόνος 2x160g», 5,56 €, as ONE 160 g tin). Cases are 6+.
  if (count < MIN_CASE || !(one > 0)) return name;
  // What the shop says the price buys, against the two readings of the name.
  // By ratio: the shop's figure for ice cream is per KILO while the name says
  // ml («LACTA Ξυλάκι 20x90ml», 3,50 € at 53,44 €/κιλό = 65 g ≈ one 90 ml stick).
  const bought = (regularPrice / costPerUnit) * 1000;
  const offOne = Math.abs(Math.log(bought / one));
  const offCase = Math.abs(Math.log(bought / (count * one)));
  if (offOne > Math.log(1.6) || offOne >= offCase) return name;
  const start = m.index + m[1].length;
  const end = m.index + m[0].length;
  return `${name.slice(0, start)}${m[3]}${m[4]}${m[5]}${name.slice(end)}`;
}
