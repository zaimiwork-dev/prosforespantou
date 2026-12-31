import { describe, expect, it } from 'vitest';
import { NAMES, readings } from './__fixtures__/paper-page';
import { printedOn } from './paper-result.mjs';
import { lexicon } from './paper-words.mjs';

const lex = lexicon([...NAMES, ...NAMES]);
const white = { n: 15, data: Buffer.alloc(1614 * 2205 * 3, 255), width: 1614, height: 2205 };
const label = [['Σε', 'επιλεγμένα'], ['καταστήματα']];

describe('what is kept of a page', () => {
  const kept = printedOn(white, readings, lex);
  it('is what the import needs: the words of the name, the price per kilo, the circle', () => {
    expect(kept.page).toBe(15);
    expect(kept.items.length).toBeGreaterThan(5);
    for (const i of kept.items) { expect(i).not.toHaveProperty('name'); expect(i.disc.red).toBe(0); expect(Array.isArray(i.lines)).toBe(true); }
    expect(JSON.parse(JSON.stringify(kept.items))).toHaveLength(kept.items.length);
    expect(kept.items.some((i) => i.someShops)).toBe(false);
  });
  it('gives a label to the item under it', () => {
    const one = kept.items.find((i) => i.text.startsWith('Κλημεντίνες'))!; const [x0, y0, x1] = one.nameBox!; const x = (x0 + x1) / 2;
    const said = Array.from({ length: 3 }, () => label.map((ws, row) => ({ way: 'full', lang: 'el', words: ws.map((t, k) => ({ t, b: ws.length > 1 ? [x - 47 + 22 * k, y0 - 200, x - 27 + 74 * k, y0 - 184] : [x - 45, y0 - 200 + 18 * row, x + 45, y0 - 184 + 18 * row] })) }))).flat();
    const again = printedOn(white, [...readings, ...said], lex);
    const its = again.items.filter((i) => i.someShops);
    expect(its.length).toBeGreaterThan(0); expect(its.map((i) => i.text)).toContain(one.text);
    expect(its.length).toBeLessThan(kept.items.length / 2);
  });
});
