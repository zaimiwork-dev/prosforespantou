'use client';

import { useRouter } from "next/navigation";
import { Icon } from "@/components/Icons";

export function Hero({ search, onSearch, totalCount, supermarketCount }) {
  const router = useRouter();

  const submitSearch = () => {
    if (search.trim().length >= 2) {
      router.push("/search?q=" + encodeURIComponent(search.trim()));
    }
  };

  const handleKeyDown = (e) => {
    if (e.key === "Enter") submitSearch();
  };

  return (
    <section className="hero">
      <div className="container">
        <div className="hero-compact">
          <div className="hero-compact-head">
            <h1>Όλες οι προσφορές, <em>σε ένα μέρος</em></h1>
            <div className="hero-meta">
              {typeof totalCount === "number" && totalCount > 0 && (
                <>
                  <span><b>{totalCount.toLocaleString("el-GR")}</b> προσφορές</span>
                  <span className="dot">·</span>
                </>
              )}
              <span><b>{supermarketCount}</b> αλυσίδες</span>
              <span className="dot">·</span>
              <span className="live-dot" />
              <span>Ενημερώνεται καθημερινά</span>
            </div>
          </div>

          <div className="big-search" style={{ position: "relative" }}>
            <Icon.Search size={18} />
            <input
              aria-label="Αναζήτηση προσφορών"
              enterKeyHint="search"
              value={search}
              onChange={(e) => onSearch(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder="Τι ψάχνεις; π.χ. ελαιόλαδο, γιαούρτι, χαρτί κουζίνας…"
            />
            <button type="button" className="btn btn-primary" onClick={submitSearch}>
              Αναζήτηση
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}
