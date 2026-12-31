import { describe, expect, it } from 'vitest';
import { bestLines, lexicon, readLine, shapeOf, tidySize } from './paper-words.mjs';

const NAMES = ['NUTELLA Πραλίνα 400γρ.', 'LURPAK Βούτυρο αγελάδος', 'MISKO Πενάκι 500γρ.', 'Scented OIL', 'Μαγική σκόνη', 'Τυρί γάλακτος καρχαρία', 'PALETTE βαφή μαλλιών'];
const lex = lexicon([...NAMES, ...NAMES]);
const read = (text: string, times = 1) => readLine(text, lex, () => times);
type Reading = { way: string; lang: string; words: { t: string; b: number[] }[] };
// One line of words, each 100 wide, read `n` times.
const seen = (n: number, words: string[], lang = 'el'): Reading[] => Array.from({ length: n }, () => ({ way: 'full', lang, words: words.map((t, i) => ({ t, b: [100 + i * 110, 100, 200 + i * 110, 122] })) }));

describe('words as they are drawn', () => {
  it('meets the same drawing in two alphabets', () => {
    expect(shapeOf('ΝΙ-ΙΤΕΙΙΑ')).toBe(shapeOf('NUTELLA'));
    expect(read('ΝΙ-ΙΤΕΙΙΑ')).toMatchObject({ text: 'NUTELLA', unsure: [] });
    expect(read('LlJRPAK')).toMatchObject({ text: 'LURPAK', unsure: [] });
    expect(read('Kapxapia', 3).text).toBe('καρχαρία'.replace(/^κ/, 'Κ'));
  });
  it('knows that small γ is read as ν', () => {
    expect(read('ανελάδος')).toMatchObject({ text: 'αγελάδος', unsure: [] });
    expect(read('μανικές', 5).unsure).toEqual(['μανικές']); // «μαγικές»: only «μαγική» is known
  });
  it('is not sure of bare strokes that no word explains', () => {
    expect(read('ΟΙΙ', 9)).toMatchObject({ text: 'OIL', unsure: [] });
    expect(read('AIMAIIE', 9).unsure).toEqual(['AIMAIIE']); // ALMAVE
  });
  it('believes an unknown word that is well written and was read so three times', () => {
    expect(read('Matonella', 3).unsure).toEqual([]);
    expect(read('Matonella', 1).unsure).toEqual(['Matonella']);
  });
  it('drops the dots beside a name and joins a cut one', () => {
    expect(read('PALETTE— βαφή').text).toBe('PALETTE βαφή');
    expect(read('PLAY- DOH', 3).text).toBe('PLAY-DOH');
  });
});

describe('sizes', () => {
  it.each([['900νρ.', '900γρ.'], ['ιοογρ.', '100γρ.'], ['Ιλίτ.', '1λίτ.'], ['2x14Ογρ', '2x140γρ.'], ['ο,5λίτ.', '0,5λίτ.'], ['43vp.', '43γρ.'], ['2ΟΜΙ', '20ml']])('%s is %s', (seenAs, printed) => {
    expect(tidySize(seenAs)).toBe(printed);
  });
});

describe('many readings of one line', () => {
  it('takes each word as most readings have it', () => {
    const [line] = bestLines([...seen(4, ['LURPAK', 'Βούτυρο']), ...seen(1, ['LURPAK', 'Βούτορο'])], lex);
    expect(line).toMatchObject({ text: 'LURPAK Βούτυρο', unsure: [], against: [] });
  });
  it('does not let a known word win over one that was read more often', () => {
    // A toy called «Τζενάκι», read eleven times, and seven times as the pasta.
    const [line] = bestLines([...seen(11, ['Τζενάκι']), ...seen(7, ['Πενάκι'])], lex);
    expect(line.against).toHaveLength(1);
    expect(bestLines([...seen(3, ['Τζενάκι']), ...seen(7, ['Πενάκι'])], lex)[0].against).toEqual([]);
  });
  it('asks the English reader about figures', () => {
    const size = (el: string, en: string) => bestLines([...seen(4, ['MISKO', el]), ...seen(3, ['MISKO', en], 'en')], lex)[0];
    expect(size('3753', '375g').text).toBe('MISKO 375g');
    expect(size('810', '8/0').text).toBe('MISKO 8/0');
    expect(size('500γρ.', '600yp.').against).toEqual(['500γρ.≠600yp.']);
  });
});
