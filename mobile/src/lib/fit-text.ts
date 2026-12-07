// How big a label may be so its LONGEST WORD fits on one line of the box.
// Narrow tiles broke long Greek words across lines («Σκλαβενίτ / ης»,
// «Γαλακτοκομικ / ά») and cut badges to «ΠΡΟΣΦ…» (persona rounds 4–6):
// `adjustsFontSizeToFit` does nothing on the web build, and on Android a word
// split over two lines counts as «fits». This estimate works on every platform:
// Inter's glyph widths as measured in the app (canvas measureText, 12-07:
// Greek lower-case is wider than Latin — «Μασούτης» is 5.08 em in Medium), with
// a small margin on top.

const EM: Record<'regular' | 'bold' | 'black', { grUpper: number; grLower: number; upper: number; lower: number; digit: number; other: number }> = {
  regular: { grUpper: 0.72, grLower: 0.62, upper: 0.7, lower: 0.55, digit: 0.61, other: 0.38 },
  bold: { grUpper: 0.735, grLower: 0.645, upper: 0.715, lower: 0.57, digit: 0.63, other: 0.4 },
  black: { grUpper: 0.755, grLower: 0.67, upper: 0.735, lower: 0.6, digit: 0.655, other: 0.42 },
};

export type Weight = keyof typeof EM;

export function weightOf(fontFamily: string | undefined): Weight {
  if (!fontFamily) return 'regular';
  if (/900|black/i.test(fontFamily)) return 'black';
  if (/[67]00|bold/i.test(fontFamily)) return 'bold';
  return 'regular';
}

/** Width of one word in ems. */
export function wordEms(word: string, weight: Weight = 'regular'): number {
  const w = EM[weight];
  let ems = 0;
  for (const ch of word) {
    const greek = /[\u0370-\u03ff\u1f00-\u1fff]/.test(ch);
    if (/\d/.test(ch)) ems += w.digit;
    else if (ch !== ch.toLocaleLowerCase('el')) ems += greek ? w.grUpper : w.upper;
    else if (ch !== ch.toLocaleUpperCase('el')) ems += greek ? w.grLower : w.lower;
    else ems += w.other;
  }
  return ems;
}

/**
 * The font size at which the text's longest word fits in `width` px: `base`
 * when it already fits, never below `base * minScale` (then the word may still
 * break — rarer than before, and never a silent cut). Unknown width → base.
 */
export function fitFontSize(text: string, width: number, base: number, weight: Weight = 'regular', minScale = 0.7): number {
  if (!(width > 0) || !(base > 0)) return base;
  const longest = Math.max(0, ...text.split(/\s+/).filter(Boolean).map((w) => wordEms(w, weight)));
  if (longest === 0) return base;
  // The table above already reads ~4% wide of Inter; 3% more covers kerning.
  const fits = (width * 0.97) / longest;
  if (fits >= base) return base;
  return Math.max(base * minScale, Math.floor(fits * 2) / 2);
}
