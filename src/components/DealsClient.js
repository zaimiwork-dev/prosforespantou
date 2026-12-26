'use client';

import { useState, useEffect, useCallback, useRef, useMemo } from "react";
import { track } from "@/lib/track";
import Link from "next/link";
import { getActiveDeals } from "@/actions/get-active-deals";
import { getBlendedDeals } from "@/actions/get-blended-deals";
import { useShoppingListStore } from "@/lib/store";

import { ProductSheet } from "@/components/ProductSheet";
import { ShoppingList } from "@/components/ShoppingList";
import { PreferredStoresSheet } from "@/components/PreferredStoresSheet";
import { SiteHeader } from "@/components/SiteHeader";
import { DealGrid } from "@/components/DealGrid";
import { appendPage } from "@/components/deal-pages";
import { Sheet } from "@/components/Sheet";
import { Icon } from "@/components/Icons";
import { SUPERMARKETS, CATEGORIES } from "@/lib/constants";

const PAGE_SIZE = 24;

const SORTS = [
  { id: "hot",       label: "Δημοφιλή" },
  { id: "expiring",  label: "Λήγουν σύντομα" },
  { id: "discount",  label: "Μεγαλύτερη έκπτωση" },
  { id: "price_asc", label: "Τιμή: χαμηλή → υψηλή" },
  { id: "price_desc",label: "Τιμή: υψηλή → χαμηλή" },
  { id: "newest",    label: "Νεότερες" },
];

export default function DealsClient({ initial }) {
  // Default (hot) view: departments rotate and same-brand rows are spaced out, so
  // no single one floods the first screenful. Explicit sorts render exactly what
  // the user asked for.
  const [discounts, setDiscounts] = useState(() => appendPage([], initial.deals, (initial.sort || "hot") === "hot"));
  const [totalCount, setTotalCount] = useState(initial.total);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  // The list for the chosen filters did not arrive (no signal).
  const [failed, setFailed] = useState(false);
  const [offset, setOffset] = useState(initial.deals.length);
  const [hasMore, setHasMore] = useState(initial.deals.length < initial.total);

  const [selectedSMs, setSelectedSMs] = useState(() => initial.supermarkets || []);
  const [activeCategory, setActiveCategory] = useState(initial.category || "all");
  const [sortBy, setSortBy] = useState(initial.sort || "hot");

  const [selectedProduct, setSelectedProduct] = useState(null);
  const [isCartOpen, setIsCartOpen] = useState(false);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [isFilterOpen, setIsFilterOpen] = useState(false);
  const { items: cart, addItem, preferredStores } = useShoppingListStore();

  const skipNextReloadRef = useRef(true);
  // Two cursors for the blended default view: one into the shopper's own
  // chains, one into everyone else's (see actions/get-blended-deals).
  const streamRef = useRef({ mine: 0, rest: 0 });
  // The newest request; an older answer is for filters no longer on the screen.
  const requestRef = useRef(0);

  // «Τα καταστήματά μου» leads the default order instead of filtering it.
  // Measured 2026-09-16: as a WHERE clause it showed an ΑΒ+Lidl shopper 471
  // of 15,907 offers under the title «Ολες οι προσφορες» and hid 2,951
  // cheapest-in-cluster rows — the app's whole point. An explicit SORT is
  // left alone (a blended «Τιμή: χαμηλή → υψηλή» would not be sorted at
  // all), and explicit chips mean the shopper asked for exactly those chains.
  const blendPreferred =
    sortBy === "hot" && selectedSMs.length === 0 && preferredStores.length > 0;

  const load = useCallback(
    async (reset) => {
      const request = ++requestRef.current;
      if (reset) setLoading(true);
      else setLoadingMore(true);
      setFailed(false);

      try {
        const currentOffset = reset ? 0 : offset;
        let deals;
        let total;
        if (blendPreferred) {
          const cursor = reset ? { mine: 0, rest: 0 } : streamRef.current;
          const res = await getBlendedDeals({
            stores: preferredStores,
            category: activeCategory,
            limit: PAGE_SIZE,
            mineOffset: cursor.mine,
            restOffset: cursor.rest,
          });
          if (request !== requestRef.current) return;
          streamRef.current = { mine: res.mineOffset, rest: res.restOffset };
          deals = res.deals;
          total = res.total;
          setHasMore(res.hasMore);
        } else {
          const res = await getActiveDeals(
            PAGE_SIZE,
            currentOffset,
            "all",
            activeCategory,
            sortBy,
            selectedSMs.length > 0 ? selectedSMs : undefined
          );
          if (request !== requestRef.current) return;
          deals = res.deals;
          total = res.total;
          setHasMore(currentOffset + deals.length < total);
        }
        setTotalCount(total);
        // Only reset loads come from a filter/sort/store change (the initial
        // server render never calls load).
        if (reset) {
          track({
            eventType: 'filter',
            page: 'deals',
            category: activeCategory,
            query: `sort=${sortBy}${selectedSMs.length ? `;stores=${selectedSMs.join(',')}` : ''}`,
            resultCount: total,
          });
        }
        setOffset(currentOffset + deals.length);
        setDiscounts((prev) => appendPage(reset ? [] : prev, deals, sortBy === "hot"));
      } catch (e) {
        console.error(e);
        if (request !== requestRef.current) return;
        // Never the previous filters' offers under the new title.
        if (reset) {
          setDiscounts([]);
          setHasMore(false);
          setFailed(true);
        }
      }
      setLoading(false);
      setLoadingMore(false);
    },
    [selectedSMs, activeCategory, sortBy, offset, preferredStores, blendPreferred]
  );

  const selectedSMsKey = selectedSMs.join(",");
  const preferredKey = preferredStores.join(",");
  useEffect(() => {
    if (skipNextReloadRef.current) {
      skipNextReloadRef.current = false;
      // The server render cannot know the shopper's chains — they live in
      // localStorage, and zustand may have rehydrated them before this mount.
      // With chains ticked, the first paint is the plain all-chain list, so
      // fetch the blended page now; without them it is already correct.
      if (!blendPreferred) return;
    }
    load(true);
    const url = new URL(window.location);
    if (selectedSMs.length > 0) url.searchParams.set("supermarket", selectedSMs.join(",")); else url.searchParams.delete("supermarket");
    if (activeCategory !== "all") url.searchParams.set("category", activeCategory); else url.searchParams.delete("category");
    if (sortBy !== "hot") url.searchParams.set("sort", sortBy); else url.searchParams.delete("sort");
    window.history.replaceState({}, "", url);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedSMsKey, activeCategory, sortBy, preferredKey]);

  const handleLoadMore = useCallback(() => {
    if (hasMore && !loading && !loadingMore) load(false);
  }, [hasMore, loading, loadingMore, load]);

  const handleClearFilters = () => {
    setSelectedSMs([]);
    setActiveCategory("all");
    setSortBy("hot");
  };

  const toggleSM = (id) => {
    track({ eventType: 'store_select', supermarket: id, page: 'deals', query: selectedSMs.includes(id) ? 'remove' : 'add' });
    setSelectedSMs((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const hasActiveFilters = selectedSMs.length > 0 || activeCategory !== "all";
  const activeFilterCount = selectedSMs.length + (activeCategory !== "all" ? 1 : 0);

  // Only offer filters that lead somewhere: chains/categories with 0 active
  // offers (Lidl, Bazaar, … until their adapters ship) would return an empty
  // grid, which reads as "the app is broken".
  const counts = initial.counts || { bySupermarket: {}, byCategory: {} };
  const liveSMs = useMemo(
    () => SUPERMARKETS.filter((s) => (counts.bySupermarket[s.id] || 0) > 0),
    [counts.bySupermarket]
  );

  const title = useMemo(() => {
    const c = CATEGORIES.find((x) => x.id === activeCategory);
    const smObjs = SUPERMARKETS.filter((s) => selectedSMs.includes(s.id));
    let smLabel = "";
    if (smObjs.length === 1) smLabel = smObjs[0].name;
    else if (smObjs.length > 1 && smObjs.length <= 3) smLabel = smObjs.map((s) => s.name).join(" + ");
    else if (smObjs.length > 3) smLabel = `${smObjs.length} καταστήματα`;

    // Full names up here — the page title has room; `label` is the chip short form.
    if (c && activeCategory !== "all" && smLabel) return `${c.full ?? c.id} · ${smLabel}`;
    if (c && activeCategory !== "all") return c.full ?? c.id;
    if (smLabel) return `Προσφορές ${smLabel}`;
    return "Όλες οι προσφορές";
  }, [activeCategory, selectedSMs]);

  const categoryItems = CATEGORIES.filter(
    (c) => c.id !== "all" && (counts.byCategory[c.id] || 0) > 0
  );

  return (
    <div style={{ minHeight: "100vh", display: "flex", flexDirection: "column" }}>
      <SiteHeader
        cartCount={cart.length}
        onCartOpen={() => setIsCartOpen(true)}
        onSettingsOpen={() => setIsSettingsOpen(true)}
      />

      <main style={{ flex: 1 }}>
        <div className="container">
          <nav className="crumbs" aria-label="Breadcrumb">
            <Link href="/">Αρχική</Link>
            <Icon.ChevronRight size={14} />
            <span>Όλες οι προσφορές</span>
          </nav>

          <header className="listing-head">
            <h1>{title}</h1>
            <div className="count">
              {!failed && `${totalCount.toLocaleString("el-GR")} προσφορές`}
            </div>
          </header>

          {/* One compact row instead of two walls of chips — products start
              right below the fold instead of two screens down. */}
          <div className="listing-toolbar">
            <button
              type="button"
              className="btn-filters"
              onClick={() => setIsFilterOpen(true)}
              aria-haspopup="dialog"
            >
              <Icon.Sort size={14} /> Φίλτρα
              {activeFilterCount > 0 && <span className="badge">{activeFilterCount}</span>}
            </button>
            <label className="sort-select">
              <span>Ταξινόμηση:</span>
              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value)}
                aria-label="Ταξινόμηση"
              >
                {SORTS.map((s) => (
                  <option key={s.id} value={s.id}>{s.label}</option>
                ))}
              </select>
            </label>
          </div>

          {hasActiveFilters && (
            <div className="active-filters">
              {selectedSMs.map((id) => {
                const s = SUPERMARKETS.find((x) => x.id === id);
                if (!s) return null;
                return (
                  <button key={id} type="button" className="af-chip" onClick={() => toggleSM(id)}>
                    {s.name} <span className="x">×</span>
                  </button>
                );
              })}
              {activeCategory !== "all" && (
                <button type="button" className="af-chip" onClick={() => setActiveCategory("all")}>
                  {(() => { const c = CATEGORIES.find((x) => x.id === activeCategory); return c ? (c.full ?? c.id) : activeCategory; })()} <span className="x">×</span>
                </button>
              )}
              <button type="button" className="af-clear" onClick={handleClearFilters}>
                Καθαρισμός
              </button>
            </div>
          )}

          {preferredStores.length > 0 && selectedSMs.length === 0 && (
            <div className="pref-banner">
              <span>
                {blendPreferred
                  ? "Τα καταστήματά σου εμφανίζονται πρώτα, μαζί με τις υπόλοιπες αλυσίδες."
                  : "Εμφανίζονται όλες οι αλυσίδες."}
              </span>
              <button type="button" className="link" onClick={() => setSelectedSMs(preferredStores)}>
                Μόνο τα δικά μου <Icon.ArrowRight size={12} />
              </button>
            </div>
          )}

          <DealGrid
            deals={discounts}
            loading={loading}
            loadingMore={loadingMore}
            hasMore={hasMore}
            totalCount={totalCount}
            onLoadMore={handleLoadMore}
            onAdd={addItem}
            onSelect={setSelectedProduct}
            emptyTitle={failed ? "Κάτι πήγε στραβά" : "Δεν βρέθηκαν προσφορές"}
            emptyText={failed ? "Οι προσφορές δεν φορτώθηκαν." : "Δοκίμασε να καθαρίσεις κάποιο φίλτρο ή να αλλάξεις ταξινόμηση."}
            onRetry={failed ? () => load(true) : null}
            onClearFilters={hasActiveFilters && !failed ? handleClearFilters : null}
          />
        </div>
      </main>

      <Sheet
        isOpen={isFilterOpen}
        onClose={() => setIsFilterOpen(false)}
        title="Φίλτρα"
        footer={
          <>
            {hasActiveFilters && (
              <button type="button" className="btn btn-outline" onClick={handleClearFilters}>
                Καθαρισμός
              </button>
            )}
            <button type="button" className="btn btn-primary" onClick={() => setIsFilterOpen(false)}>
              {loading ? "Φόρτωση…" : failed ? "Κλείσιμο" : `Δες ${totalCount.toLocaleString("el-GR")} προσφορές`}
            </button>
          </>
        }
      >
        <div className="sheet-section">
          <div className="sheet-section-title">Καταστήματα</div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
            <button
              type="button"
              className={`sm-chip sm-chip-all${selectedSMs.length === 0 ? " active" : ""}`}
              onClick={() => setSelectedSMs([])}
              aria-pressed={selectedSMs.length === 0}
            >
              <span className="sm-chip-all-icon" aria-hidden="true"><Icon.Star size={12} filled /></span>
              <span className="sm-chip-label">Όλα</span>
            </button>
            {liveSMs.map((s) => (
              <SupermarketChip
                key={s.id}
                sm={s}
                active={selectedSMs.includes(s.id)}
                onClick={() => toggleSM(s.id)}
              />
            ))}
          </div>
        </div>

        <div className="sheet-section">
          <div className="sheet-section-title">Κατηγορίες</div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
            <button
              type="button"
              className={`chip${activeCategory === "all" ? " active" : ""}`}
              onClick={() => setActiveCategory("all")}
            >
              Όλες
            </button>
            {categoryItems.map((c) => (
              <button
                key={c.id}
                type="button"
                className={`chip${activeCategory === c.id ? " active" : ""}`}
                onClick={() => setActiveCategory(c.id)}
              >
                {c.label}
              </button>
            ))}
          </div>
        </div>
      </Sheet>

      <ProductSheet product={selectedProduct} onClose={() => setSelectedProduct(null)} onAdd={addItem} />
      <ShoppingList isOpen={isCartOpen} onClose={() => setIsCartOpen(false)} />
      <PreferredStoresSheet isOpen={isSettingsOpen} onClose={() => setIsSettingsOpen(false)} />
    </div>
  );
}

function SupermarketChip({ sm, active, onClick }) {
  const [imgErr, setImgErr] = useState(false);
  const style = active
    ? { background: sm.color, borderColor: sm.color, color: "#fff" }
    : { borderColor: active ? sm.color : undefined };

  return (
    <button
      type="button"
      className={`sm-chip${active ? " active" : ""}`}
      onClick={onClick}
      style={style}
      aria-pressed={active}
      aria-label={sm.name}
    >
      <span className="sm-chip-logo" style={{ background: active ? "#fff" : sm.bg }}>
        {!imgErr ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={`/logos/${sm.logo || `${sm.id}.png`}`}
            alt=""
            onError={() => setImgErr(true)}
          />
        ) : (
          <span
            className="sm-chip-fallback"
            style={{ color: active ? sm.color : sm.color }}
          >
            {sm.short}
          </span>
        )}
      </span>
      <span className="sm-chip-label">{sm.name}</span>
      {active && (
        <span className="sm-chip-check" aria-hidden="true">
          <Icon.Check size={12} />
        </span>
      )}
    </button>
  );
}
