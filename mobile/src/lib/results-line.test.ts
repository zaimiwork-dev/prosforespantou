import { describe, expect, it } from 'vitest';
import { foundMore, resultsLine } from './results-line';

describe('resultsLine', () => {
  it('counts what is shown when that is everything', () => {
    expect(resultsLine({ query: 'φέτα', shown: 52, all: 52, more: false })).toBe('52 αποτελέσματα για «φέτα»');
    expect(resultsLine({ query: 'φέτα', shown: 1, all: 1, more: false })).toBe('1 αποτέλεσμα για «φέτα»');
  });
  it('says «the most relevant» when more were found', () => {
    expect(resultsLine({ query: 'γάλα', shown: 60, all: 60, more: true })).toBe('Οι 60 πιο σχετικές προσφορές για «γάλα»');
    expect(resultsLine({ query: 'γάλα', shown: 12, all: 60, more: true })).toBe('12 από τις 60 πιο σχετικές προσφορές για «γάλα»');
  });
  it('filters and near misses', () => {
    expect(resultsLine({ query: 'φέτα', shown: 3, all: 52, more: false })).toBe('3 από 52 αποτελέσματα για «φέτα»');
    expect(resultsLine({ query: 'xyz', shown: 2, all: 2, more: false, related: true })).toBe('2 σχετικές προσφορές');
  });
  it('an older server sends no total', () => {
    expect(foundMore({ deals: [1, 2] })).toBe(false);
    expect(foundMore({ deals: [1, 2], total: 2 })).toBe(false);
    expect(foundMore({ deals: [1, 2], total: 9 })).toBe(true);
  });
});
