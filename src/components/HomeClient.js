'use client';

import { useState, useEffect, useMemo, useSyncExternalStore } from "react";
import Link from "next/link";
import dynamic from "next/dynamic";
import { useShoppingListStore } from "@/lib/store";
import { getActiveDeals, getPersonalPool } from "@/actions/get-active-deals";
import { isAdminAuthenticated } from "@/actions/admin-session";
import { dedupeDeals } from "@/lib/dedupe-deals";
import { loadProfile, decayProfile, topCategories } from "@/lib/interest-profile";
import { rankPersonalFeed } from "@/lib/personal-feed";
import { getConsent } from "@/lib/consent";
import { stillRunning } from "@/lib/expiry-label";

import { ProductSheet } from "@/components/ProductSheet";
import { ShoppingList } from "@/components/ShoppingList";
import { PreferredStoresSheet } from "@/components/PreferredStoresSheet";

// Admin tooling is ~1k lines that 99.9% of visitors never open — load it only
// when the (hidden) admin trigger fires, keeping it out of the public bundle.
const AdminPanel = dynamic(() => import("@/components/AdminPanel").then((m) => m.AdminPanel), { ssr: false });
const AdminAuth = dynamic(() => import("@/components/AdminPanel").then((m) => m.AdminAuth), { ssr: false });
import { SiteHeader } from "@/components/SiteHeader";
import { Hero } from "@/components/Hero";
import { FeaturedCarousel } from "@/components/FeaturedCarousel";
import { FavoritesRow } from "@/components/FavoritesRow";
import { CategoryGrid } from "@/components/CategoryGrid";
import { SupermarketTiles } from "@/components/SupermarketTiles";
import { Icon } from "@/components/Icons";
import { Footer } from "@/components/Footer";
import { SUPERMARKETS } from "@/lib/constants";

const never = () => () => {};

function PublicSite({ initial: made, onAdmin }) {
  // The page is kept for up to an hour (app/page.tsx). The first draw must match it,
  // then what ended since leaves the rows.
  const drawn = useSyncExternalStore(never, () => true, () => false);
  const [openedAt] = useState(() => Date.now());
  const initial = useMemo(() => {
    const now = (deals) => (drawn ? stillRunning(deals || [], openedAt) : deals || []);
    return { ...made, essentials: now(made.essentials), topDeals: now(made.topDeals), endingSoon: now(made.endingSoon) };
  }, [made, drawn, openedAt]);

  const [search, setSearch] = useState("");
  const [selectedProduct, setSelectedProduct] = useState(null);
  const [isCartOpen, setIsCartOpen] = useState(false);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const { items: cart, addItem, preferredStores, preferredCategories } = useShoppingListStore();

  // First visit → open the preferences sheet as onboarding (once; the flag
  // sets on close however it ends). 11k offers with no steer overwhelms a new
  // user — two stores + four categories in, the page is suddenly about THEM.
  const [introMode, setIntroMode] = useState(false);
  useEffect(() => {
    let opened = false;
    try { opened = !!window.localStorage.getItem("pp-onboarded"); } catch { opened = true; }
    // One question at a time: the cookie message comes first, in the middle of a visit
    // (lib/ask-moment), and this one the next time the home page opens.
    if (opened || getConsent() === null) return;
    const t = setTimeout(() => { setIntroMode(true); setIsSettingsOpen(true); }, 700);
    return () => clearTimeout(t);
  }, []);
  const closeSettings = () => {
    setIsSettingsOpen(false);
    setIntroMode(false);
    try { window.localStorage.setItem("pp-onboarded", "1"); } catch { /* private mode */ }
  };

  // "Τα καταστήματά μου" must shape the WHOLE app, not just /deals — the user
  // sets it from this page's header, so carousels that ignore it read as
  // broken. With a selection we refetch both rails filtered; without one the
  // server-rendered lists stand.
  const [storeLists, setStoreLists] = useState(null);
  const prefKey = preferredStores.join(",");
  const filtered = prefKey ? storeLists : null;
  useEffect(() => {
    if (!prefKey) return;
    let cancelled = false;
    Promise.all([
      getActiveDeals(16, 0, "all", "all", "hot", preferredStores),
      getActiveDeals(12, 0, "all", "all", "expiring", preferredStores),
    ])
      .then(([top, ending]) => {
        if (cancelled) return;
        setStoreLists({ topDeals: dedupeDeals(top.deals), endingSoon: dedupeDeals(ending.deals) });
      })
      .catch(() => { if (!cancelled) setStoreLists(null); });
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [prefKey]);

  // A store between two leaflets has nothing on offer: that rail then shows every
  // store, and must not say «Από τα καταστήματά σου».
  const ownTop = Boolean(filtered?.topDeals?.length);
  const ownEnding = Boolean(filtered?.endingSoon?.length);
  const topDeals = ownTop ? filtered.topDeals : initial.topDeals;
  const endingSoon = ownEnding ? filtered.endingSoon : initial.endingSoon;

  // "✨ Για σένα" — the v1 recommender: declared categories (onboarding) +
  // learned ones (on-device interest profile, see lib/interest-profile) fetch
  // the pools, then lib/personal-feed re-ranks them. Preferred stores are a
  // BOOST there, not a WHERE clause: asking the server for `supermarket in
  // (mine)` hid a cheaper price at a chain the user had not ticked, which is
  // the opposite of what this app promises.
  //
  // Three pools, because ranking can only work with what it is given:
  //   • every chain inside the user's categories — this is where a cheaper
  //     rival comes from (hotScore alone is chain-lumpy: measured 09-16, the
  //     top 30 dairy+cleaning rows were ALL Μασούτης);
  //   • the same categories at the user's own chains, so their shops are
  //     guaranteed a presence instead of depending on hotScore luck;
  //   • the plain hot list for the exploration slots, minus whatever the
  //     rails below already show.
  // All three are cached server-side (5 min): the POOLS are shared between
  // everyone who picked the same departments — only the ranking is personal.
  // No prefs and no history → no rail (never fake personalization).
  const [forYou, setForYou] = useState(null);
  const prefCatKey = preferredCategories.join(",");
  useEffect(() => {
    // Three requests, one after the other: not while the choices are being made.
    if (isSettingsOpen) return;
    const profile = decayProfile(loadProfile(), Date.now());
    const learned = topCategories(profile, 3);
    const cats = [...new Set([...preferredCategories, ...learned])].slice(0, 6);
    if (cats.length === 0) return;
    let cancelled = false;
    Promise.all([
      getPersonalPool(cats, [], 30),
      preferredStores.length ? getPersonalPool(cats, preferredStores, 20) : Promise.resolve({ deals: [] }),
      getActiveDeals(20, 0, "all", "all", "hot"),
    ])
      .then(([everywhere, mine, wide]) => {
        if (cancelled) return;
        const pool = new Map();
        for (const d of [...everywhere.deals, ...mine.deals]) pool.set(d.id, d);
        const shown = new Set([...topDeals, ...endingSoon].map((d) => d.id));
        setForYou(
          rankPersonalFeed({
            deals: dedupeDeals([...pool.values()]),
            explore: dedupeDeals(wide.deals).filter((d) => !shown.has(d.id)),
            profile,
            declaredCategories: preferredCategories,
            learnedCategories: learned,
            preferredStores,
            limit: 14,
          })
        );
      })
      .catch(() => {});
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [prefCatKey, prefKey, isSettingsOpen]);

  // Count only chains that actually have live offers — advertising "10
  // αλυσίδες" while 5 are empty undermines the honest-data positioning.
  const liveChainCount = Object.values(initial.counts?.bySupermarket || {}).filter((n) => n > 0).length
    || SUPERMARKETS.length;

  return (
    <div style={{ minHeight: "100vh", display: "flex", flexDirection: "column" }}>
      <SiteHeader
        onAdminTrigger={onAdmin}
        cartCount={cart.length}
        onCartOpen={() => setIsCartOpen(true)}
        onSettingsOpen={() => setIsSettingsOpen(true)}
      />

      <Hero
        search={search}
        onSearch={setSearch}
        totalCount={initial.total}
        supermarketCount={liveChainCount}
      />

      <main style={{ flex: 1 }}>
        <div className="container">
          {/* Deals first — a shopper opening the app daily should see savings
              before navigation. Browsing by store/category moves below. The
              user's own watchlist outranks everything when it has live hits. */}
          <FavoritesRow onAdd={addItem} onSelect={setSelectedProduct} />

          {/* The question an everyday shopper opens the app with: where are
              milk, oil, detergent cheapest this week? One card per staple,
              compared per kilo/litre (lib/weekly-essentials). Across ALL
              chains on purpose — it is the comparison promise in one rail. */}
          <FeaturedCarousel
            title="Τα βασικά της εβδομάδας"
            sub="Φθηνότερη προσφορά, ανά κιλό ή λίτρο"
            deals={initial.essentials}
            onAdd={addItem}
            onSelect={setSelectedProduct}
            list="home:essentials"
          />

          {forYou?.length > 0 && (
            <FeaturedCarousel
              title="Για σένα"
              sub="Με βάση όσα σε ενδιαφέρουν"
              deals={forYou}
              onAdd={addItem}
              onSelect={setSelectedProduct}
              list="home:foryou"
              viewAllHref="/deals"
            />
          )}

          <FeaturedCarousel
            title="Κορυφαίες προσφορές"
            sub={ownTop ? "Από τα καταστήματά σου" : "Ξεχωρίζουν αυτή την εβδομάδα"}
            deals={topDeals}
            onAdd={addItem}
            onSelect={setSelectedProduct}
            list="home:top"
            viewAllHref="/deals"
            rows={2}
          />

          <FeaturedCarousel
            title="Τελειώνουν σύντομα"
            sub={ownEnding ? "Από τα καταστήματά σου" : "Πρόλαβε πριν λήξουν"}
            deals={endingSoon}
            onAdd={addItem}
            onSelect={setSelectedProduct}
            list="home:ending"
            viewAllHref="/deals?sort=expiring"
          />

          <section className="section-tight">
            <Link href="/deals" className="promo">
              <div>
                <div className="eyebrow">Όλες οι προσφορές</div>
                <h3>Περιήγηση σε {initial.total.toLocaleString("el-GR")} προσφορές</h3>
                <p>Φίλτραρε ανά κατάστημα, κατηγορία ή τιμή</p>
              </div>
              <span className="btn btn-accent btn-lg">
                Δες όλες <Icon.ArrowRight size={16} />
              </span>
            </Link>
          </section>

          <CategoryGrid asLinks limit={8} counts={initial.counts?.byCategory || {}} />

          <SupermarketTiles counts={initial.counts?.bySupermarket || {}} />

          <section className="section-tight">
            <Link href="/catalog" className="catalog-cta">
              <div>
                <div className="eyebrow">Πλήρεις κατάλογοι</div>
                <h3>Βρες προϊόντα πέρα από τις σημερινές προσφορές</h3>
                <p>Αναζήτηση σε προϊόντα, μάρκες, κατηγορίες και καταστήματα.</p>
              </div>
              <span className="btn btn-outline btn-lg">
                Άνοιγμα καταλόγου <Icon.ArrowRight size={16} />
              </span>
            </Link>
          </section>
        </div>
      </main>

      <Footer />

      <ProductSheet product={selectedProduct} onClose={() => setSelectedProduct(null)} onAdd={addItem} />
      <ShoppingList isOpen={isCartOpen} onClose={() => setIsCartOpen(false)} />
      <PreferredStoresSheet isOpen={isSettingsOpen} onClose={closeSettings} intro={introMode} />
    </div>
  );
}

export default function HomeClient({ initial, initiallyAdmin = false }) {
  const [screen, setScreen] = useState("public");
  const [adminOk, setAdminOk] = useState(initiallyAdmin);
  const [showLogin, setShowLogin] = useState(false);

  // The admin session is checked ONLY when the hidden trigger fires, so the
  // homepage itself carries no cookie read and can be cached (see page.tsx).
  const onAdmin = async () => {
    if (adminOk) { setScreen("admin"); return; }
    let ok = false;
    try { ok = await isAdminAuthenticated(); } catch { ok = false; }
    if (ok) { setAdminOk(true); setScreen("admin"); } else { setShowLogin(true); }
  };

  return (
    <>
      {screen === "public" ? (
        <PublicSite initial={initial} onAdmin={onAdmin} />
      ) : (
        <AdminPanel onBack={() => { setScreen("public"); setAdminOk(false); }} />
      )}
      {showLogin && (
        <div style={{ position: "fixed", inset: 0, zIndex: 1000 }}>
          <div style={{ position: "absolute", inset: 0, background: "rgba(0,0,0,0.55)" }} onClick={() => setShowLogin(false)} />
          <div style={{ position: "relative" }}>
            <AdminAuth onAuth={() => { setAdminOk(true); setShowLogin(false); setScreen("admin"); }} />
          </div>
        </div>
      )}
    </>
  );
}
