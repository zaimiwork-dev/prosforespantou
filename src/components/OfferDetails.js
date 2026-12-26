'use client';

import { useState } from 'react';
import { formatPrice, formatUnitPrice } from '@/lib/format-price';
import Image from 'next/image';
import { CategoryIcon } from './CategoryIcon';
import { Icon } from './Icons';
import { PriceHistory } from './PriceHistory';
import { WatchByEmail } from './WatchByEmail';
import { PriceComparison } from './PriceComparison';
import { SUPERMARKETS, categoryFullName } from '@/lib/constants';
import { track } from '@/lib/track';
import { hiResImage } from '@/lib/images';
import { parsePack, perUnitPrice } from '@/lib/pack-info';
import { isPerKilo, isUnclearPack, offerUnitPrice, recordSize } from '@/lib/offer-unit';
import { useShoppingListStore, favoriteKeyFor } from '@/lib/store';
import { recordInterest, WEIGHT } from '@/lib/interest-profile';
import { offerCategory } from '@/lib/display-category';
import { expiryInfo, isEnded } from '@/lib/expiry-label';
import { nameWithNote, stickerText } from '@/lib/sticker';

// A small linked tile in the "Παρόμοιες προσφορές" strip. Plain <img> on
// purpose: these are tiny, and skipping the optimizer avoids the
// datacenter-blocked chain CDNs entirely.
function SimilarCard({ d }) {
  const [imgFailed, setImgFailed] = useState(false);
  const sm = SUPERMARKETS.find((s) => s.id === d.supermarket);
  return (
    <a className="similar-card" href={`/offer/${d.id}`}>
      <div className="similar-img">
        {d.imageUrl && !imgFailed ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={d.imageUrl} alt="" loading="lazy" onError={() => setImgFailed(true)} />
        ) : (
          <CategoryIcon id={offerCategory(d)} size={32} />
        )}
      </div>
      <div className="similar-name">{nameWithNote(d.productName, d.description)}</div>
      <div className="similar-foot">
        <span className="similar-price">{formatPrice(d.discountedPrice)}</span>
        {sm && <span className="similar-chain" style={{ color: sm.color }}>{sm.short}</span>}
      </div>
    </a>
  );
}

// The single source of truth for what an offer looks like opened up. Rendered
// by BOTH the bottom sheet (ProductSheet) and the /offer/[id] page — the two
// used to be parallel implementations and drifted (the sheet lost the validity
// dates and the verdict). Keep every section here so they can't diverge again.
export function OfferDetails({ offer, comparison = [], timeline = null, similar = [], onAdd, compact = false }) {
  const [qty, setQty] = useState(1);
  const [added, setAdded] = useState(false);
  // Some chain CDNs (AB) 403 every off-site fetch — fall back to the category
  // icon instead of a blank void, same as the cards do.
  const [imgFailed, setImgFailed] = useState(false);
  // One clock snapshot per mount — date labels don't need live ticking, and an
  // impure Date.now() during render defeats memoization.
  const [nowMs] = useState(() => Date.now());
  const favorites = useShoppingListStore((s) => s.favorites);
  const toggleFavorite = useShoppingListStore((s) => s.toggleFavorite);
  const isFavorite = favorites.some((f) => f.key === favoriteKeyFor(offer));

  const discountedPrice = Number(offer.discountedPrice ?? offer.discounted_price);
  const originalPrice = offer.originalPrice ?? offer.original_price
    ? Number(offer.originalPrice ?? offer.original_price) : null;
  const discountPercent = offer.discountPercent ?? offer.discount_percent;
  // Raw offer name first: it matches this offer's price/pack ("9+3 Δώρο");
  // the canonical product.name can be a single-unit variant.
  const displayName = offer.productName || offer.product_name || offer.product?.name;
  const description = offer.product?.description || offer.description;
  const supermarketId = offer.supermarket || offer.supermarket_id;
  const category = offerCategory(offer);

  // Offer-own image first — see DiscountCard: the catalog product's image can
  // be another chain's rotated/dead URL; the offer's own is always current.
  let displayImage = hiResImage(offer.imageUrl || offer.image_url || offer.product?.imageUrl);
  if (displayImage && !displayImage.startsWith('http') && !displayImage.startsWith('/')) {
    displayImage = `/wolt_images/${displayImage.split('/').pop()}`;
  }

  const sm = SUPERMARKETS.find((s) => s.id === supermarketId)
    || { name: supermarketId || '', color: 'var(--ink-2)' };
  const pct = discountPercent || (originalPrice && discountedPrice
    ? Math.round((1 - discountedPrice / originalPrice) * 100)
    : null);

  // Honest dates: countdown/date vocabulary only when the chain published the
  // window (datesFromSource); otherwise "Σε ισχύ / ελέγχθηκε <last-verified>".
  const exp = expiryInfo({
    validFrom: offer.validFrom ?? offer.valid_from,
    validUntil: offer.validUntil ?? offer.valid_until,
    updatedAt: offer.updatedAt ?? offer.updated_at,
    datesFromSource: offer.datesFromSource ?? offer.dates_from_source,
  }, nowMs);
  // Shared links and old results still open an offer after its end: say so, in the app's words.
  const ended = isEnded({ isActive: offer.isActive, validUntil: offer.validUntil ?? offer.valid_until }, nowMs);
  // The page's own title on /offer/[id]; one of many in the sheet.
  const Title = compact ? 'h2' : 'h1';

  const handleAdd = () => {
    track({
      eventType: 'list_add',
      supermarket: supermarketId,
      discountId: offer.id,
      category,
    });
    recordInterest({ category, productName: displayName }, WEIGHT.listAdd);
    for (let i = 0; i < qty; i++) onAdd(offer);
    setAdded(true);
    setTimeout(() => setAdded(false), 1800);
  };

  return (
    <div className={`offer-details${compact ? ' compact' : ''}`}>
      <div className={`od-img${displayImage && !imgFailed ? '' : ' no-photo'}`}>
        {/* Same offer-type clarity as the card: a real −X% when the chain
            published a reference price, else the chain's own sticker text
            ("ΧΑΜΗΛΗ ΤΙΜΗ", "1+1") or a generic ΜΟΝΟ for hidden-reference promos.
            We deliberately do NOT show a computed "κανονική τιμή". */}
        {pct > 0 ? (
          <div className="discount-badge">-{pct}%</div>
        ) : !originalPrice ? (
          <div className="discount-badge" style={{ backgroundColor: 'var(--accent)', fontSize: '0.7rem', padding: '4px 8px', letterSpacing: '0.5px' }}>
            {(stickerText(offer.description) ?? 'ΜΟΝΟ').toLocaleUpperCase('el')}
          </div>
        ) : null}
        <div className="chain-pill" style={{ color: sm.color }}>{sm.name}</div>
        {displayImage && !imgFailed ? (
          <div className="od-photo-frame">
            <Image
              src={displayImage}
              alt={displayName || ''}
              fill
              sizes={compact ? '(max-width: 640px) 100vw, 640px' : '(max-width: 820px) 100vw, 820px'}
              style={{ objectFit: 'contain' }}
              onError={() => setImgFailed(true)}
              // See DiscountCard: AB 403s the optimizer's IPs, not browsers.
              unoptimized={displayImage.includes('www.ab.gr')}
            />
          </div>
        ) : (
          <CategoryIcon id={category} size={64} />
        )}
      </div>

      <div className="od-body">
        {category && <div className="od-category">{categoryFullName(category)}</div>}
        <Title className="od-title">{nameWithNote(displayName, offer.description)}</Title>
        {description && <p className="od-desc">{description}</p>}

        {ended && <div className="od-upcoming">Η προσφορά έχει λήξει</div>}
        <div className="od-price-row">
          <div>
            {/* A points offer (AB Plus) is at the regular price: never call it an offer price. */}
            <div className="od-price-label">{offer.offerType === 'points' ? 'Τιμή' : 'Τιμή προσφοράς'}</div>
            <div className="od-price">{formatPrice(discountedPrice)}</div>
            {offer.offerType === 'points' && (
              <div className="od-points-note">Προσφορά πόντων για μέλη της κάρτας, η τιμή δεν αλλάζει{description ? `: «${description}»` : ''}.</div>
            )}
          </div>
          {originalPrice && (
            <div>
              <div className="od-price-label">Αρχική</div>
              <div className="od-price-old">{formatPrice(originalPrice)}</div>
            </div>
          )}
        </div>

        {/* Honesty block: what the price actually buys. Multipack count ("9+3
            Δώρο" = 12 cans — the photo shows one) plus the shelf-label unit
            price (€/κιλό, €/λίτρο, €/μεζούρα) that makes pack sizes and
            shrinkflation comparable across chains. */}
        {(() => {
          const pack = isPerKilo(offer.description) || isUnclearPack(offer.description) ? null : parsePack(displayName);
          const perPiece = pack ? perUnitPrice(discountedPrice, pack.units) : null;
          const unit = offerUnitPrice({ name: displayName, price: discountedPrice, description: offer.description, unitInfo: recordSize(offer.product) });
          if (!perPiece && !unit) return null;
          const parts = [];
          if (perPiece) parts.push(`Η τιμή αφορά ${pack.units} τεμάχια — περίπου ${formatUnitPrice(perPiece, 'τεμ.')}`);
          if (unit && unit.per !== 'τεμ.') parts.push(`≈ ${formatUnitPrice(unit.value, unit.per)}`);
          else if (unit && !perPiece) parts.push(`≈ ${formatUnitPrice(unit.value, 'τεμ.')}`);
          return (
    <div className="od-pack">
      <Icon.Box size={14} />
      <span>{parts.join(' · ')}</span>
    </div>
  );
        })()}

        {!ended && exp.upcoming && exp.startFull && (
          <div className="od-upcoming">Η προσφορά ξεκινά στις {exp.startFull}</div>
        )}

        {/* Λήξη box only for chain-published end dates; for the rest the
            verification date lives as a footnote at the very bottom. No
            Έναρξη box at all: most chains publish only the END date, so
            validFrom is usually our ingest timestamp — showing it as a promo
            start would be fabricated. (Lidl's real validFrom still powers the
            «ξεκινά» notice above.) */}
        {exp.real && (!ended || exp.daysLeft < 0) && (
          <div className="od-dates">
            <div className="od-date-box">
              <div className="od-date-label">Λήξη προσφοράς</div>
              <div className={`od-date-val${exp.urgent ? ' urgent' : ''}`}>{exp.status}</div>
              {exp.statusSub && <div className="od-date-sub">{exp.statusSub}</div>}
            </div>
          </div>
        )}

        <div className="od-cta-row">
          <button
            type="button"
            className={`od-fav${isFavorite ? ' active' : ''}`}
            onClick={() => {
              if (!isFavorite) recordInterest({ category, productName: displayName }, WEIGHT.favorite);
              track({
                eventType: isFavorite ? 'unfavorite' : 'favorite',
                supermarket: supermarketId,
                discountId: offer.id,
                category,
              });
              toggleFavorite(offer);
            }}
            aria-pressed={isFavorite}
            aria-label={isFavorite ? 'Αφαίρεση από τα αγαπημένα' : 'Προσθήκη στα αγαπημένα'}
            title={isFavorite ? 'Στα αγαπημένα — θα το βλέπεις στην αρχική όταν είναι σε προσφορά' : 'Παρακολούθησε αυτό το προϊόν'}
          >
            <Icon.Star size={18} filled={isFavorite} />
          </button>
          <div className="qty-stepper" aria-label="Ποσότητα">
            <button type="button" onClick={() => setQty(Math.max(1, qty - 1))} disabled={qty <= 1} aria-label="Μείωση">
              <Icon.Minus size={14} />
            </button>
            <span className="qty-val">{qty}</span>
            <button type="button" onClick={() => setQty(qty + 1)} aria-label="Αύξηση">
              <Icon.Plus size={14} />
            </button>
          </div>
          <button
            type="button"
            className={`btn btn-lg od-add${added ? ' added' : ''}`}
            onClick={handleAdd}
            disabled={added}
          >
            {added ? <><Icon.Check size={16} /> Προστέθηκε</> : <><span className="od-add-long">Προσθήκη στη λίστα</span><span className="od-add-short">Στη λίστα</span></>}
          </button>
        </div>
        {/* «Ειδοποίησέ με» by email: on offer anywhere / cheaper / my price. */}
        <WatchByEmail offerId={offer.id} />

        <PriceComparison offer={offer} comparison={comparison} compact={compact} />
        <PriceHistory timeline={timeline} price={Number(offer.discountedPrice ?? offer.discounted_price)} compact={compact} />

        {similar.length > 0 && (
          <section style={{ marginTop: compact ? 14 : 18 }}>
            <div className="similar-title">Παρόμοιες προσφορές</div>
            <div className="similar-strip">
              {similar.map((d) => <SimilarCard key={d.id} d={d} />)}
            </div>
          </section>
        )}

        {!ended && !exp.real && exp.statusSub && (
          <div className="od-checked-note">Η προσφορά είναι σε ισχύ · {exp.statusSub}</div>
        )}
      </div>
    </div>
  );
}
