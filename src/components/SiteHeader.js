'use client';

import { useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Icon } from './Icons';
import { ShoppingList } from './ShoppingList';
import { PreferredStoresSheet } from './PreferredStoresSheet';
import { useShoppingListStore } from '@/lib/store';

// A page that keeps a panel of its own passes onCartOpen / onSettingsOpen; for the
// rest the header opens the panel itself, so its two buttons work on every page.
export function SiteHeader({ onAdminTrigger = () => {}, cartCount = null, onCartOpen = null, onSettingsOpen = null }) {
  const [panel, setPanel] = useState(null); // 'list' | 'settings'
  // Show how many preferred stores are active; without visible state the filter
  // feels like it does nothing.
  const preferredCount = useShoppingListStore((s) => s.preferredStores.length);
  const itemCount = useShoppingListStore((s) => s.items.length);
  const count = cartCount ?? itemCount;
  const pathname = usePathname() || '/';
  return (
    <>
    <header className="topbar">
      <div className="container topbar-inner">
        <Link href="/" className="logo" onDoubleClick={onAdminTrigger}>
          <span className="logo-mark">Π</span>
          <span className="logo-text">Προσφορές Παντού</span>
        </Link>

        <nav className="topbar-nav" aria-label="Κύρια πλοήγηση">
          <Link href="/deals" className={`topbar-link${pathname.startsWith('/deals') || pathname.startsWith('/offer') || pathname.startsWith('/supermarket') ? ' active' : ''}`}>
            Προσφορές
          </Link>
        </nav>

        <div className="topbar-right">
          <button
            type="button"
            onClick={onSettingsOpen ?? (() => setPanel('settings'))}
            aria-label="Ρυθμίσεις καταστημάτων"
            className="icon-btn"
          >
            <Icon.Settings size={18} />
            {preferredCount > 0 && <span className="badge-count">{preferredCount}</span>}
          </button>

          <button
            type="button"
            onClick={onCartOpen ?? (() => setPanel('list'))}
            aria-label="Λίστα αγορών"
            className="icon-btn"
          >
            <Icon.Bag size={20} />
            {count > 0 && <span className="badge-count">{count}</span>}
          </button>
        </div>
      </div>
    </header>
    {!onCartOpen && <ShoppingList isOpen={panel === 'list'} onClose={() => setPanel(null)} />}
    {!onSettingsOpen && <PreferredStoresSheet isOpen={panel === 'settings'} onClose={() => setPanel(null)} />}
    </>
  );
}
