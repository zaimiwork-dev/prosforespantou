// How big a label may be so its LONGEST WORD fits on one line of the box.
// Narrow tiles broke long Greek words across lines («Σκλαβενίτ / ης»,
// «Γαλακτοκομικ / ά») and cut badges to «ΠΡΟΣΦ…» (persona rounds 4–6):
// `adjustsFontSizeToFit` does nothing on the web build, and on Android a word
// split over two lines counts as «fits». This estimate works on every platform:
// Inter's glyph widths as measured in the app (canvas measureText, 12-07:
// Greek lower-case is wider than Latin — «Μασούτης» is 5.08 em in Medium), with
// a small margin on top. Still right for Commissioner (the app's font since
// 12-16): measured from the font files, its letters are 93–101 % of Inter's.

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

/** Lines the text takes at `size` px in `width` px, wrapping at spaces. */
export function linesAt(text: string, width: number, size: number, weight: Weight = 'regular'): number {
  const room = width * ROOM;
  const space = SPACE_EM * size;
  let lines = 1;
  let used = 0;
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const w = wordEms(word, weight) * size;
    if (used === 0) used = w;
    else if (used + space + w <= room) used += space + w;
    else {
      lines++;
      used = w;
    }
  }
  return lines;
}

// The table above already reads ~4% wide of Inter; 3% more covers kerning.
const ROOM = 0.97;
const SPACE_EM = 0.28;

/**
 * The font size at which the text's longest word fits in `width` px — and,
 * with `maxLines`, the whole text in that many lines («Τα καταστήματά μου» took
 * three lines of a two-line tile and was cut to «Τα καταστήματ…»): `base` when
 * it already fits, never below `base * minScale` (then the word may still
 * break — rarer than before, and never a silent cut). Unknown width → base.
 */
export function fitFontSize(text: string, width: number, base: number, weight: Weight = 'regular', minScale = 0.7, maxLines?: number): number {
  if (!(width > 0) || !(base > 0)) return base;
  const longest = Math.max(0, ...text.split(/\s+/).filter(Boolean).map((w) => wordEms(w, weight)));
  if (longest === 0) return base;
  const floor = base * minScale;
  const fits = (width * ROOM) / longest;
  let size = fits >= base ? base : Math.max(floor, Math.floor(fits * 2) / 2);
  if (maxLines) while (size - 0.5 >= floor && linesAt(text, width, size, weight) > maxLines) size -= 0.5;
  return size;
}
