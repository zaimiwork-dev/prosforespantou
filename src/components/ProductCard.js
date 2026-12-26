'use client';

import { useState } from 'react';
import { formatPrice, formatUnitPrice } from '@/lib/format-price';
import Image from 'next/image';
import Link from 'next/link';
import { SUPERMARKETS } from '@/lib/constants';
import { formatShortDate } from '@/lib/expiry-label';
import { nameWithNote, stickerText } from '@/lib/sticker';

function normalize(value) {
  return String(value || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' ').trim();
}

const CHAIN_ALIASES = {
  ab: ['ab', 'αβ'],
};

function cleanMeta(value) {
  const text = String(value || '').trim();
  return text && text !== '-' && text !== '—' ? text : null;
}

function isDifferentChainBrand(brand, supermarketId) {
  if (!brand || !supermarketId) return false;
  const b = normalize(brand);
  return SUPERMARKETS.some((s) => {
    if (s.id === supermarketId) return false;
    return [s.id, s.name, s.short, s.heroLabel, `${s.heroLabel || ''} ${s.heroSub || ''}`, ...(CHAIN_ALIASES[s.id] || [])]
      .filter(Boolean)
      .some((label) => normalize(label) === b);
  });
}

// Catalog card: a Product from the full catalog, with its current promoted
// offer when one exists. Offer cards open the same quick-view sheet used by the
// homepage/deals pages; non-offer products remain quiet info tiles.
export function ProductCard({ p, onSelect }) {
  const [imgFailed, setImgFailed] = useState(false);
  const [imgIndex, setImgIndex] = useState(0);
  const offer = p.offer;
  const displayName = nameWithNote(offer?.productName || p.name, offer?.description);
  // Chain pill follows the price being shown: the offer's chain, else the
  // chain whose shelf price we display, else the product's first-seen chain.
  const supermarketId = offer?.supermarket || p.shelf?.supermarket || p.supermarket;
  const sm = supermarketId ? (SUPERMARKETS.find((s) => s.id === supermarketId) || { name: supermarketId, color: 'var(--ink-2)' }) : null;
  const brand = cleanMeta(p.brand);
  const unitInfo = cleanMeta(p.unitInfo);
  const visibleBrand = isDifferentChainBrand(brand, supermarketId) ? null : brand;
  const visibleUnitInfo = isDifferentChainBrand(unitInfo, supermarketId) ? null : unitInfo;
  const pct = offer && offer.originalPrice && offer.discountedPrice
    ? Math.round((1 - offer.discountedPrice / offer.originalPrice) * 100)
    : null;
  const showMono = offer && !pct && (offer.offerType === 'mono' || !offer.originalPrice);

  const imageCandidates = Array.from(new Set([offer?.imageUrl, p.imageUrl].filter(Boolean)));
  let displayImage = imageCandidates[imgIndex];
  if (displayImage && !displayImage.startsWith('http') && !displayImage.startsWith('/')) {
    displayImage = `/wolt_images/${displayImage.split('/').pop()}`;
  }

  const img = displayImage && !imgFailed ? (
    <div style={{ position: 'relative', width: '100%', height: '100%' }}>
      <Image
        src={displayImage}
        alt={displayName || ''}
        fill
        sizes="(max-width: 768px) 180px, 220px"
        style={{ objectFit: 'contain' }}
        onError={() => {
          if (imgIndex < imageCandidates.length - 1) {
            setImgIndex((i) => i + 1);
          } else {
            setImgFailed(true);
          }
        }}
        unoptimized={displayImage.includes('www.ab.gr')}
      />
    </div>
  ) : (
    <div className="catalog-img-empty" aria-hidden="true" />
  );

  const body = (
    <>
      <div className="card-img">
        <div className="card-top-strip">
          {pct > 0 ? (
            <div className="discount-badge">-{pct}%</div>
          ) : showMono ? (
            <div className="discount-badge" style={{ backgroundColor: 'var(--accent)', fontSize: '0.65rem', padding: '3px 6px', letterSpacing: '0.5px' }}>
              {(stickerText(offer.description) ?? 'ΜΟΝΟ').toLocaleUpperCase('el')}
            </div>
          ) : null}
          {sm && (
            <div className="card-top-right">
              <div className="chain-pill" style={{ color: sm.color }}>{sm.name}</div>
            </div>
          )}
        </div>
        {img}
      </div>

      <div className="card-body">
        <h3 className="card-title" title={displayName}>{displayName}</h3>
        {(visibleBrand || visibleUnitInfo) && (
          <div style={{ fontSize: 11, color: 'var(--ink-3, #888)', marginBottom: 6 }}>
            {[visibleBrand, visibleUnitInfo].filter(Boolean).join(' · ')}
          </div>
        )}
        <div className="card-price-row">
          {offer ? (
            <div className={offer.originalPrice ? 'has-discount' : undefined}>
              <div className="price">{formatPrice(offer.discountedPrice)}</div>
              {offer.originalPrice && <div className="price-old">{formatPrice(offer.originalPrice)}</div>}
            </div>
          ) : p.shelf ? (
            // Not on offer — show the last-known shelf price with the date we
            // recorded it, instead of a priceless "Κατάλογος" label.
            <div>
              <div className="price catalog-shelf-price">{formatPrice(p.shelf.price)}</div>
              <div className="catalog-shelf-date">τιμή ραφιού {formatShortDate(p.shelf.recordedAt)}</div>
            </div>
          ) : (
            <div className="catalog-card-muted">Κατάλογος</div>
          )}
        </div>
      </div>
    </>
  );

  if (!offer) {
    // Not on offer: its own page — prices at each store + «Ειδοποίησέ με»
    // (owner 2026-12-02). Quiet tile only when the product has no store item.
    if (p.item) {
      return (
        <Link href={`/item/${p.item.chain}/${encodeURIComponent(p.item.code)}`} className="card" style={{ textDecoration: 'none', color: 'inherit' }}>
          {body}
        </Link>
      );
    }
    return <div className="card" aria-disabled="true">{body}</div>;
  }

  if (!onSelect) {
    return (
      <Link href={`/offer/${offer.id}`} className="card" style={{ textDecoration: 'none', color: 'inherit' }}>
        {body}
      </Link>
    );
  }

  return (
    <button type="button" className="card catalog-card-button" onClick={() => onSelect(offer)}>
      {body}
    </button>
  );
}
