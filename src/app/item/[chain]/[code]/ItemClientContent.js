'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useShoppingListStore } from '@/lib/store';
import { SiteHeader } from '@/components/SiteHeader';
import { ShoppingList } from '@/components/ShoppingList';
import { ItemDetails } from '@/components/ItemDetails';

export default function ItemClientContent({ view }) {
  const { items } = useShoppingListStore();
  const [isCartOpen, setIsCartOpen] = useState(false);
  return (
    <div style={{ background: 'var(--bg)', color: 'var(--ink)', minHeight: '100vh' }}>
      <SiteHeader cartCount={items.length} onCartOpen={() => setIsCartOpen(true)} />
      <main style={{ maxWidth: 820, margin: '0 auto', padding: '20px 16px 80px' }}>
        <Link
          href="/catalog"
          style={{ display: 'inline-flex', alignItems: 'center', gap: 6, color: 'var(--ink-3)', fontSize: 13, fontWeight: 700, marginBottom: 16 }}
        >
          ← Πίσω στα προϊόντα
        </Link>
        <ItemDetails view={view} />
      </main>
      <ShoppingList isOpen={isCartOpen} onClose={() => setIsCartOpen(false)} />
    </div>
  );
}
