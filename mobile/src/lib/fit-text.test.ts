import { describe, expect, it } from 'vitest';
import { fitFontSize, linesAt, weightOf, wordEms } from './fit-text';

describe('fitFontSize', () => {
  it('keeps the size when the longest word already fits', () => {
    expect(fitFontSize('My Market', 150, 14, 'bold')).toBe(14);
    expect(fitFontSize('anything', 0, 14)).toBe(14); // not measured yet
  });

  it('shrinks so «Σκλαβενίτης» stays one word in a three-to-a-row tile', () => {
    const size = fitFontSize('Σκλαβενίτης', 84, 14, 'bold');
    expect(size).toBeLessThan(14);
    expect(wordEms('Σκλαβενίτης', 'bold') * size).toBeLessThanOrEqual(84);
  });

  it('shrinks a capital badge word, never below the floor', () => {
    expect(fitFontSize('ΠΡΟΣΦΟΡΑ', 80, 14, 'black')).toBeLessThan(14);
    expect(fitFontSize('ΠΡΟΣΦΟΡΑ', 20, 14, 'black')).toBeCloseTo(9.8);
  });

  it('measures the longest word, not the whole label', () => {
    expect(fitFontSize('Τα καταστήματά μου', 100, 14, 'bold'))
      .toBe(fitFontSize('καταστήματά', 100, 14, 'bold'));
  });

  it('with a line limit, shrinks until the whole label fits in it', () => {
    // «Τα / καταστήματά / μου» in a two-line tile was cut to «Τα καταστήματ…».
    const free = fitFontSize('Τα καταστήματά μου', 130, 17, 'regular');
    const two = fitFontSize('Τα καταστήματά μου', 130, 17, 'regular', 0.7, 2);
    expect(linesAt('Τα καταστήματά μου', 130, free)).toBe(3);
    expect(two).toBeLessThan(free);
    expect(linesAt('Τα καταστήματά μου', 130, two)).toBeLessThanOrEqual(2);
    // Fits already → unchanged.
    expect(fitFontSize('Κρέας & ψάρι', 130, 17, 'regular', 0.7, 2)).toBe(17);
  });

  it('reads the weight from the font family', () => {
    expect(weightOf('Inter_900Black')).toBe('black');
    expect(weightOf('Commissioner_900Black')).toBe('black');
    expect(weightOf('Commissioner_700Bold')).toBe('bold');
    expect(weightOf('Inter_700Bold')).toBe('bold');
    expect(weightOf('Inter_500Medium')).toBe('regular');
  });
});
