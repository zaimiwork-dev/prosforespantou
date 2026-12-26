// Each list item's price at the other chains (GET /api/v1/list-prices), read
// once per list and shared by the store card (components/list-basket-card)
// and the «Πιο φθηνά στο …» tags on the items — same numbers as the website.
import { useEffect, useMemo, useState } from 'react';
import type { ItemPrices } from '@shared/list-basket';
import { api } from './api';
import type { ListItem } from './shopping-list';
const MAX_IDS = 100;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// `extraIds`: offers that are not on the list but priced with it in the same
// request (the guesses for typed lines, lib/note-guesses).
export function useListPrices(items: ListItem[], extraIds: string[] = []): Record<string, ItemPrices> {
  const [prices, setPrices] = useState<Record<string, ItemPrices>>({});
  // Sorted, so the same list asks the same (edge-cached) URL.
  // Offer ids only: a line added at its regular price («shelf:…», item page)
  // is no offer, and one non-uuid id made the server refuse the whole request.
  // So does a 101st id: the list's own offers first, then the guesses.
  const extraKey = extraIds.join(',');
  const idsKey = useMemo(
    () => [...new Set([...items.map((i) => i.id), ...(extraKey ? extraKey.split(',') : [])].filter((id) => UUID.test(id)))].slice(0, MAX_IDS).sort().join(','),
    [items, extraKey],
  );
  useEffect(() => {
    if (!idsKey) return undefined;
    const ctrl = new AbortController();
    api.listPrices(idsKey.split(','), ctrl.signal)
      .then((r) => setPrices(r.items ?? {}))
      // Offline or a server error: no card and no tags; the list itself works.
      .catch(() => {});
    return () => ctrl.abort();
  }, [idsKey]);
  return prices;
}
