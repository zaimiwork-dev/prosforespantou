// «Seen» statistics: an offer counts once a card has been at least half on
// screen for a full second. Cards are queued and sent in batches so scrolling
// costs one small request per few seconds, not one per card.
//
// Same gate as analytics.ts: identified after consent, anonymous (no id) while
// the server's switch allows it, otherwise nothing is queued or sent. Failures
// are silent.
import { useEffect, useRef, useState } from 'react';
import { API_BASE, type DealCard } from './api';
import { currentMode, sessionId } from './analytics';

// FlatList's ViewToken, reduced to what we read (react-native does not export it).
type Viewable = { item?: DealCard; index?: number | null; isViewable: boolean };

export type ImpressionItem = { discountId: string; supermarket?: string; page: string; position?: number };

export const FLUSH_MS = 5000;
export const FLUSH_COUNT = 20;

// Pure core, injectable for tests: de-dupes per page per session and decides
// when to flush; `send` does the network.
export function createImpressionQueue(send: (items: ImpressionItem[]) => void, allowed: () => boolean) {
  const seen = new Set<string>();
  let queue: ImpressionItem[] = [];
  let timer: ReturnType<typeof setTimeout> | null = null;

  const flush = () => {
    if (timer) clearTimeout(timer);
    timer = null;
    const batch = queue;
    queue = [];
    if (batch.length && allowed()) send(batch);
  };

  return {
    add(item: ImpressionItem) {
      if (!allowed()) return;
      const key = `${item.page}|${item.discountId}`;
      if (seen.has(key)) return;
      seen.add(key);
      queue.push(item);
      if (queue.length >= FLUSH_COUNT) flush();
      else if (!timer) timer = setTimeout(flush, FLUSH_MS);
    },
    flush,
    pending: () => queue.length,
  };
}

async function post(items: ImpressionItem[]) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 4000);
  try {
    const mode = currentMode();
    const id = mode === 'identified' ? await sessionId() : null;
    if (mode === 'off' || currentMode() !== mode) return;
    await fetch(`${API_BASE}/api/v1/impressions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...(id ? { sessionId: id } : {}), items }),
      signal: ctrl.signal,
    });
  } catch {
    /* fire-and-forget */
  } finally {
    clearTimeout(timer);
  }
}

const queue = createImpressionQueue((items) => void post(items), () => currentMode() !== 'off');

// FlatList throws if these change between renders, so they are created once.
// minimumViewTime does the one-second dwell for us.
const viewabilityConfig = { itemVisiblePercentThreshold: 50, minimumViewTime: 1000 } as const;

export function useImpressionTracker(page: string) {
  // `page` is fixed per list; created once because FlatList rejects changing handlers.
  const [tracker] = useState(() => ({
    viewabilityConfig,
    onViewableItemsChanged: ({ viewableItems }: { viewableItems: Viewable[] }) => {
      for (const v of viewableItems) {
        if (!v.isViewable || !v.item?.id) continue;
        queue.add({ discountId: v.item.id, supermarket: v.item.chain ?? undefined, page, position: v.index ?? undefined });
      }
    },
  }));
  return tracker;
}

// The home's two-row sections (components/home/rail-paged): the list items are
// PAGES of cards, so every card of a page that is on screen counts, with its
// place in the whole section (page × cards per page + slot).
type ViewablePage = { item?: DealCard[]; index?: number | null; isViewable: boolean };
export function usePagedImpressionTracker(page: string, perPage: number, onPage?: (cards: DealCard[], index: number) => void) {
  // Read at call time: the cards per page change with the text size.
  const ref = useRef({ perPage, onPage });
  useEffect(() => {
    ref.current = { perPage, onPage };
  });
  const [tracker] = useState(() => ({
    viewabilityConfig,
    onViewableItemsChanged: ({ viewableItems }: { viewableItems: ViewablePage[] }) => {
      const { perPage: per, onPage: seen } = ref.current;
      for (const v of viewableItems) {
        if (!v.isViewable || !Array.isArray(v.item)) continue;
        const at = (v.index ?? 0) * per;
        v.item.forEach((d, j) => {
          if (d?.id) queue.add({ discountId: d.id, supermarket: d.chain ?? undefined, page, position: at + j });
        });
        seen?.(v.item, v.index ?? 0);
      }
    },
  }));
  return tracker;
}

// For a screen going to the background: don't hold seen cards for 5 s.
export const flushImpressions = () => queue.flush();
