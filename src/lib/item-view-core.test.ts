import { describe, expect, it } from 'vitest';
import { historyOf } from './item-view-core';
import { buildPriceTimeline } from './price-timeline';
import { viewKind } from './price-history-view';

const now = new Date('2027-01-01T12:00:00Z');
const timeline = buildPriceTimeline({
  snapshots: [{ price: 4.68, kind: 'normal', recordedAt: '2026-06-16' }, { price: 4.98, kind: 'normal', recordedAt: '2026-08-02' }],
  offer: null, shelfFeedAliveAt: now, now,
});

describe('historyOf', () => {
  it('leaves the history alone while the store has the item', () => {
    expect(historyOf('masoutis', [{ chain: 'ab' }, { chain: 'masoutis' }], timeline)).toBe(timeline);
    expect(viewKind(timeline)).not.toBe('none');
  });
  it('draws none when only other stores have it today: their price would be this store’s «Σήμερα»', () => {
    expect(viewKind(historyOf('masoutis', [{ chain: 'ab' }], timeline))).toBe('none');
    expect(viewKind(historyOf('masoutis', [], timeline))).toBe('none');
  });
});
