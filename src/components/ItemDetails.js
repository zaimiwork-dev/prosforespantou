'use client';

// Any catalogue item, on offer or not (owner 2026-12-02: «the whole catalog
// exists so that people can check the items they want even if they are not on
// a sale, and they can get notifications for when it's on sale, and of course
// for price comparison»). Prices at each store, «Ειδοποίησέ με», price history.
// Same visual language as OfferDetails (od-*, pc-* classes).
import { useState } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { formatPrice } from '@/lib/format-price';
import { SUPERMARKETS, categoryFullName } from '@/lib/constants';
import { displayCategoryForProduct } from '@/lib/display-category';
import { hiResImage } from '@/lib/images';
import { CategoryIcon } from './CategoryIcon';
import { PriceHistory } from './PriceHistory';
import { WatchByEmail } from './WatchByEmail';

const storeOf = (id) => SUPERMARKETS.find((s) => s.id === id) || { name: id, color: 'var(--ink-2)' };

function ItemPrices({ prices }) {
  if (prices.length === 0) {
    return (
      <section style={{ marginTop: 22 }}>
        <div className="pc-head"><h2>Τιμές ανά κατάστημα</h2></div>
        <p className="pc-empty">Δεν έχουμε πρόσφατη τιμή για αυτό το προϊόν. Πάτησε «Ειδοποίησέ με» και θα σου πούμε όταν μπει σε προσφορά.</p>
      </section>
    );
  }
  const cheapest = prices[0].price;
  return (
    <section style={{ marginTop: 22 }}>
      <div className="pc-head">
        <h2>Τιμές ανά κατάστημα</h2>
        <span>{prices.length} {prices.length === 1 ? 'κατάστημα' : 'καταστήματα'}</span>
      </div>
      <div className="pc-table">
        {prices.map((row, i) => {
          const sm = storeOf(row.chain);
          const diff = row.price - cheapest;
          const body = (
            <>
              <div className="pc-chain" style={{ background: sm.color }}>{sm.name.toLocaleUpperCase('el')}</div>
              <div className="pc-tags">
                {i === 0 && prices.length > 1 && <span className="pc-best">ΦΘΗΝΟΤΕΡΑ</span>}
                {row.kind === 'offer' ? <span className="pc-current">Σε προσφορά</span> : <span className="pc-normal">Κανονική τιμή</span>}
                {diff > 0.004 && <span className="pc-diff">+{formatPrice(diff)}</span>}
              </div>
              <div className="pc-price">{formatPrice(row.price)}</div>
            </>
          );
          return row.kind === 'offer' && row.offerId ? (
            <Link key={`${row.chain}-${i}`} href={`/offer/${row.offerId}`} className="pc-row">{body}</Link>
          ) : (
            <div key={`${row.chain}-${i}`} className="pc-row is-shelf">{body}</div>
          );
        })}
      </div>
    </section>
  );
}

export function ItemDetails({ view }) {
  const { item, prices, timeline } = view;
  const [imgFailed, setImgFailed] = useState(false);
  const sm = storeOf(item.chain);
  const category = displayCategoryForProduct(item.name, null);
  const image = hiResImage(item.imageUrl);
  const onOffer = prices.some((p) => p.kind === 'offer');
  return (
    <div className="offer-details">
      <div className={`od-img${image && !imgFailed ? '' : ' no-photo'}`}>
        <div className="chain-pill" style={{ color: sm.color }}>{sm.name}</div>
        {image && !imgFailed ? (
          <div className="od-photo-frame">
            <Image
              src={image}
              alt={item.name}
              fill
              sizes="(max-width: 820px) 100vw, 820px"
              style={{ objectFit: 'contain' }}
              onError={() => setImgFailed(true)}
              unoptimized={image.includes('www.ab.gr')}
            />
          </div>
        ) : (
          <CategoryIcon id={category} size={64} />
        )}
      </div>
      <div className="od-body">
        {category && <div className="od-category">{categoryFullName(category)}</div>}
        <h2 className="od-title">{item.name}</h2>
        {prices.length > 0 && (
          <div className="od-price-row">
            <div>
              {/* The cheapest proven price today, and where. «Από» when several stores. */}
              <div className="od-price-label">{prices.length > 1 ? 'Από' : 'Τιμή'}</div>
              <div className="od-price">{formatPrice(prices[0].price)}</div>
              <div className="od-price-store">{storeOf(prices[0].chain).name}{prices[0].kind === 'offer' ? ' · σε προσφορά' : ''}</div>
            </div>
          </div>
        )}
        {!onOffer && (
          <p className="od-desc">Δεν είναι σε προσφορά αυτή τη στιγμή. Πάτησε «Ειδοποίησέ με» για να μάθεις μόλις μπει σε προσφορά σε οποιοδήποτε κατάστημα.</p>
        )}
        <WatchByEmail chain={item.chain} code={item.code} />
        <ItemPrices prices={prices} />
        <PriceHistory timeline={timeline} price={prices.find((p) => p.chain === item.chain)?.price ?? prices[0]?.price ?? null} />
      </div>
    </div>
  );
}
