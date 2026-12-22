// «γάλα» typed on the list priced with its closest offer (owner 12-13), so the
// one line at the top of the list can compare the WHOLE list. The guess is the
// FIRST choice «Διάλεξε προϊόν» would show (same search, same scope rules), and
// only when that search found full matches (`exact`); otherwise the line stays
// unpriced. Never blocks the list: it fills in as the searches come back.
import { useEffect, useMemo, useState } from 'react';
import { api, type DealCard } from './api';
import { getSettings, useSettings } from './settings';
import { noteQuery, pickChoices, quantityFor } from '@/components/list/pick-choices';
import type { ListItem } from './shopping-list';

export type Guess = {
  // The offer's id (what list-prices is asked for).
  id: string;
  chain: string | null;
  price: number;
  name: string;
  quantity: number;
};

// The unit price tells how many packs «2 λίτρα» is (quantityFor).
type Hit = (Omit<Guess, 'quantity'> & Pick<DealCard, 'unit'>) | null;

// By query + store scope, for the session: reopening the tab does not search again.
const cache = new Map<string, Hit>();

const scopeOf = (only: boolean, mine: string[]) => (only ? `only:${mine.join(',')}` : `all:${mine.join(',')}`);
const normalize = (q: string) => q.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();

export function useNoteGuesses(notes: ListItem[]): Record<string, Guess | null> {
  const { onlyMine, myChains } = useSettings();
  const only = onlyMine && myChains.length > 0;
  const scope = scopeOf(only, myChains);
  const [version, setVersion] = useState(0);

  const wanted = useMemo(
    () => notes.map((n) => {
      const { query } = noteQuery(n.name);
      return { id: n.id, query, key: `${scope}|${normalize(query)}`, text: n.name, quantity: n.quantity };
    }),
    [notes, scope],
  );
  // One effect run per distinct set of searches (cached ones are skipped).
  const wantedKey = useMemo(() => [...new Set(wanted.map((w) => `${w.key}\u0000${w.query}`))].join('\u0001'), [wanted]);

  useEffect(() => {
    if (!wantedKey) return undefined;
    const ctrl = new AbortController();
    const run = async () => {
      const st = getSettings();
      const scoped = st.onlyMine && st.myChains.length > 0;
      for (const entry of wantedKey.split('\u0001')) {
        const [key, query] = entry.split('\u0000');
        if (cache.has(key)) continue;
        try {
          const res = await api.search(query, scoped ? st.myChains.join(',') : undefined, ctrl.signal, scoped ? undefined : st.myChains);
          const { deals, exact } = pickChoices(res.deals, res.strong);
          const first = exact ? deals[0] : undefined;
          cache.set(key, first ? { id: first.id, chain: first.chain, price: first.price, name: first.title || first.name, unit: first.unit } : null);
        } catch {
          // Offline, or left the screen: not cached, tried again next time.
          if (ctrl.signal.aborted) return;
          continue;
        }
        if (ctrl.signal.aborted) return;
        setVersion((v) => v + 1);
      }
    };
    void run();
    return () => ctrl.abort();
  }, [wantedKey]);

  return useMemo(() => {
    const out: Record<string, Guess | null> = {};
    for (const w of wanted) {
      const hit = cache.get(w.key);
      if (hit !== undefined) out[w.id] = hit && Number.isFinite(hit.price) && hit.price > 0
        ? { id: hit.id, chain: hit.chain, price: hit.price, name: hit.name, quantity: w.quantity > 1 ? w.quantity : (quantityFor(w.text, hit) ?? 1) }
        : null;
    }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wanted, version]);
}
