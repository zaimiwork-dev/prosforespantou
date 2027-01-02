'use client';

import { useEffect, useMemo, useState } from 'react';
import { browseSupermarketDeals } from '@/actions/browse-supermarket-deals';
import { DealGrid } from './DealGrid';
import { Icon } from './Icons';

const PAGE_SIZE = 48;
const EMPTY_PAGE = { key: null, deals: [], total: 0, next: 0, failed: false };

function CategoryCard({ node, onClick }) {
  return (
    <button type="button" className="supermarket-category-card" onClick={onClick}>
      <span className="supermarket-category-art" aria-hidden="true">
        {node.image ? (
          // Category imagery can be local or supplied by the supermarket feed.
          // eslint-disable-next-line @next/next/no-img-element
          <img src={node.image} alt="" />
        ) : (
          <Icon.Tag size={22} />
        )}
      </span>
      <strong>{node.label}</strong>
      <small>{node.count.toLocaleString('el-GR')} προσφορές</small>
    </button>
  );
}

export function SupermarketCategoryBrowser({ tree, supermarket, onAdd, onSelect }) {
  const [topKey, setTopKey] = useState(null);
  const [groupKey, setGroupKey] = useState(null);
  const [leafKey, setLeafKey] = useState(null);
  const [page, setPage] = useState(EMPTY_PAGE);
  const [loadingMore, setLoadingMore] = useState(false);
  const [attempt, setAttempt] = useState(0);

  const top = useMemo(() => tree.find((node) => node.key === topKey) || null, [tree, topKey]);
  const group = useMemo(
    () => top?.children.find((node) => node.key === groupKey) || null,
    [top, groupKey]
  );
  const leaf = useMemo(
    () => group?.children.find((node) => node.key === leafKey) || null,
    [group, leafKey]
  );
  const isFinalSelection = Boolean(group && (leaf || group.children.length === 0));
  const visibleNodes = !top ? tree : !group ? top.children : group.children;
  const currentLabel = leaf?.label || group?.label || top?.label || 'Κατηγορίες';

  // One page of results, tagged with the category it belongs to: a late answer
  // for a category the shopper has left is never shown or appended.
  const selectionKey = isFinalSelection ? [supermarket, topKey, groupKey, leafKey].join('|') : null;
  const { deals, total, next, failed } = page.key === selectionKey ? page : EMPTY_PAGE;
  const loading = isFinalSelection && page.key !== selectionKey;

  useEffect(() => {
    if (!selectionKey) return;
    let cancelled = false;
    browseSupermarketDeals({ supermarket, topKey, groupKey, leafKey: leafKey || null, offset: 0, limit: PAGE_SIZE })
      .then((result) => {
        if (!cancelled) setPage({ key: selectionKey, deals: result.deals, total: result.total, next: result.next ?? 0, failed: Boolean(result.failed) });
      })
      .catch(() => { if (!cancelled) setPage({ ...EMPTY_PAGE, key: selectionKey, failed: true }); });
    return () => { cancelled = true; };
  }, [attempt, groupKey, leafKey, selectionKey, supermarket, topKey]);

  const loadMore = async () => {
    setLoadingMore(true);
    try {
      const result = await browseSupermarketDeals({
        supermarket, topKey, groupKey, leafKey: leafKey || null, offset: next, limit: PAGE_SIZE,
      });
      // Not read: what is on screen stays, with its «more» button.
      if (!result.failed) setPage((current) => current.key === selectionKey
        ? { ...current, deals: [...current.deals, ...result.deals], total: result.total, next: result.next ?? current.next }
        : current);
    } catch {
      // No signal: the same.
    } finally {
      setLoadingMore(false);
    }
  };

  const reset = () => {
    setTopKey(null);
    setGroupKey(null);
    setLeafKey(null);
  };

  const selectTop = (key) => {
    setTopKey(key);
    setGroupKey(null);
    setLeafKey(null);
  };

  const selectGroup = (key) => {
    setGroupKey(key);
    setLeafKey(null);
  };

  const selectLeaf = (key) => {
    setLeafKey(key);
  };

  return (
    <section className="supermarket-category-browser">
      <nav className="supermarket-category-crumbs" aria-label="Διαδρομή κατηγορίας">
        <button type="button" onClick={reset}>Κατηγορίες</button>
        {top && (
          <>
            <span>›</span>
            <button type="button" onClick={() => selectTop(top.key)}>{top.label}</button>
          </>
        )}
        {group && (
          <>
            <span>›</span>
            <button type="button" onClick={() => selectGroup(group.key)}>{group.label}</button>
          </>
        )}
        {leaf && (
          <>
            <span>›</span>
            <strong>{leaf.label}</strong>
          </>
        )}
      </nav>

      {!isFinalSelection ? (
        <>
          <div className="supermarket-category-heading">
            <div>
              <h2>{top ? top.label : 'Περιήγηση κατηγοριών'}</h2>
              <p>
                {top
                  ? `${visibleNodes.length} ${visibleNodes.length === 1 ? 'κατηγορία' : 'κατηγορίες'} με ενεργές προσφορές`
                  : 'Διάλεξε τι ψάχνεις και δες μόνο τις σχετικές προσφορές.'}
              </p>
            </div>
          </div>
          <div className="supermarket-category-grid">
            {visibleNodes.map((node) => (
              <CategoryCard
                key={node.key}
                node={node}
                onClick={() => {
                  // The third level (for example Drinks → Alcohol → Beer)
                  // must update the leaf, not replace its parent group.
                  if (group) selectLeaf(node.key);
                  else if (top) selectGroup(node.key);
                  else selectTop(node.key);
                }}
              />
            ))}
          </div>
        </>
      ) : (
        <>
          <div className="supermarket-category-results-head">
            <div>
              <span>Ενεργές προσφορές</span>
              <h2>{currentLabel}</h2>
            </div>
            {!failed && <strong>{total.toLocaleString('el-GR')}</strong>}
          </div>
          <DealGrid
            deals={deals}
            loading={loading}
            loadingMore={loadingMore}
            hasMore={next < total}
            totalCount={total}
            onLoadMore={loadMore}
            onAdd={onAdd}
            onSelect={onSelect}
            emptyTitle={failed ? 'Κάτι πήγε στραβά' : `Δεν βρέθηκαν ενεργές προσφορές στην κατηγορία «${currentLabel}»`}
            emptyText={failed ? 'Οι προσφορές δεν φορτώθηκαν.' : 'Δοκίμασε μια άλλη κατηγορία ή επέστρεψε αργότερα.'}
            onRetry={failed ? () => { setPage(EMPTY_PAGE); setAttempt((n) => n + 1); } : undefined}
          />
        </>
      )}
    </section>
  );
}
