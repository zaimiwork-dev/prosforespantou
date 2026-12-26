'use client';

import { useEffect, useMemo, useState } from 'react';
import { formatPrice, formatUnitPrice } from '@/lib/format-price';
import Image from 'next/image';
import Link from 'next/link';
import { useShoppingListStore } from '@/lib/store';
import { track } from '@/lib/track';
import { SUPERMARKETS } from '@/lib/constants';
import { nameWithNote } from '@/lib/sticker';
import { leavePanel, useBackToClose } from '@/lib/use-back-to-close';
import { Icon } from './Icons';
import { useDialogFocus } from './use-dialog-focus';
import { getListPrices } from '@/actions/get-list-prices';
import { atChain, basketText, cheaperElsewhere, compareBasket, priceNow } from '@/lib/list-basket';

const chainName = (id) => SUPERMARKETS.find((s) => s.id === id)?.name || id;
// Stores shown before «Δες και τα άλλα …»: the list itself stays in view.
const BASKET_ROWS = 3;

export function ShoppingList({ isOpen, onClose }) {
  const { items: added, addItem, decreaseItem, clearList, getShareText } = useShoppingListStore();
  const [listPrices, setListPrices] = useState({});
  // With the price of today, not of the day each one was added: the sums and
  // «Πιο φθηνά στο …» compared an old price with the other stores' new ones.
  const items = useMemo(() => added.map((i) => ({
    ...i, discountedPrice: priceNow(Number(i.discountedPrice || i.discounted_price), listPrices[i.id]),
  })), [added, listPrices]);
  const [allChains, setAllChains] = useState(false);
  const [copied, setCopied] = useState(false);
  const [confirming, setConfirming] = useState(false);

  // Offers that are over (lib/list-prices `live`): marked «Έληξε» and left out of
  // the sums, as in the app.
  const endedIds = useMemo(() => items.filter((i) => listPrices[i.id]?.live === false).map((i) => i.id), [items, listPrices]);

  const groups = useMemo(() => {
    const map = new Map();
    for (const item of items) {
      const smId = item.supermarket || item.supermarket_id;
      if (!map.has(smId)) map.set(smId, { smId, items: [], subtotal: 0 });
      const g = map.get(smId);
      g.items.push(item);
      if (!endedIds.includes(item.id)) g.subtotal += Number(item.discountedPrice || item.discounted_price) * (item.quantity || 1);
    }
    return [...map.values()].sort((a, b) => b.subtotal - a.subtotal);
  }, [items, endedIds]);

  const total = groups.reduce((s, g) => s + g.subtotal, 0);

  useBackToClose(isOpen, onClose, 'list');
  const panelRef = useDialogFocus(isOpen);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  const itemIdsKey = useMemo(() => items.map((i) => i.id).sort().join(','), [items]);

  // Once per set of items: a tap on + or − changes no price (and the server
  // stops answering after 120 requests a minute).
  useEffect(() => {
    const ids = itemIdsKey.split(',').filter(Boolean);
    if (!isOpen || ids.length === 0) return;
    let cancelled = false;
    getListPrices(ids).then((res) => {
      if (!cancelled) setListPrices(res || {});
    }).catch(() => {});
    return () => { cancelled = true; };
  }, [isOpen, itemIdsKey]);

  // The list items as lib/list-basket reads them (unit price, quantity).
  const basketItems = useMemo(() => items.map((i) => ({
    id: i.id,
    chain: i.supermarket || i.supermarket_id || null,
    price: Number(i.discountedPrice || i.discounted_price),
    quantity: i.quantity || 1,
  })), [items]);

  // «Πιο φθηνά στο …» per item — the same prices as the card above
  // (lib/list-basket cheaperElsewhere), so a tag and a chain row never disagree.
  const alternatives = useMemo(() => {
    const out = {};
    for (const b of basketItems) {
      const alt = cheaperElsewhere(b, listPrices[b.id]);
      if (alt) out[b.id] = alt;
    }
    return out;
  }, [basketItems, listPrices]);

  const groupSavings = useMemo(() => {
    const sums = new Map();
    for (const item of items) {
      const alt = alternatives[item.id];
      if (!alt) continue;
      const smId = item.supermarket || item.supermarket_id;
      const qty = item.quantity || 1;
      sums.set(smId, (sums.get(smId) || 0) + alt.savings * qty);
    }
    return sums;
  }, [items, alternatives]);

  // «Σε ποιο κατάστημα βγαίνει φθηνότερα» (lib/list-basket): the list priced
  // at each chain from the rows its comparison sheets show.
  const basket = useMemo(
    () => basketText(compareBasket(basketItems, listPrices), formatPrice, chainName),
    [basketItems, listPrices],
  );

  const totalSavings = useMemo(
    () => Array.from(groupSavings.values()).reduce((a, b) => a + b, 0),
    [groupSavings]
  );

  // An armed «Άδειασμα» gives itself back if the shopper does nothing.
  useEffect(() => {
    if (!confirming) return undefined;
    const t = setTimeout(() => setConfirming(false), 5000);
    return () => clearTimeout(t);
  }, [confirming]);

  if (!isOpen) return null;

  const handleShare = async () => {
    const text = getShareText(listPrices);
    if (!text) return;
    if (navigator.share) {
      try {
        // Pass text only — NOT url. When both are present most share targets
        // (Messenger/Viber/WhatsApp, desktop) keep the url and drop the text,
        // so the user ends up sharing just the bare site link instead of the
        // list. The site link is already appended inside the share text.
        await navigator.share({ title: 'Η λίστα με τις προσφορές μου', text });
      } catch (err) { console.error('Error sharing:', err); }
    } else {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    }
  };

  // Emptying the list is the one destructive thing in here, and a browser
  // confirm() is a jarring grey box that names the site, not the action. The
  // button asks in place instead and gives itself back after a few seconds.
  const handleClear = () => {
    if (!confirming) {
      setConfirming(true);
      return;
    }
    setConfirming(false);
    track({ eventType: 'list_remove', page: 'list', query: 'clear', resultCount: items.length });
    clearList();
  };

  return (
    <div className="drawer-backdrop" onClick={onClose} role="dialog" aria-modal="true" aria-label="Η λίστα μου">
      <div className="drawer" onClick={(e) => e.stopPropagation()} ref={panelRef} tabIndex={-1} style={{ outline: 'none' }}>
        <div className="drawer-head">
          <h2>Η λίστα μου</h2>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Κλείσιμο">
            <Icon.X size={18} />
          </button>
        </div>

        <div className="drawer-body">
          {items.length === 0 ? (
            <div className="drawer-empty">
              <div className="empty-ico"><Icon.Bag size={24} /></div>
              <p>Η λίστα σου είναι άδεια</p>
              <p style={{ fontSize: 13, color: 'var(--ink-3)', margin: '4px 0 0', maxWidth: 260 }}>
                Πρόσθεσε προσφορές για να συγκρίνεις τιμές και να δεις πού συμφέρει.
              </p>
              <Link href="/deals" className="btn btn-primary btn-sm" replace style={{ marginTop: 16 }} onClick={() => { leavePanel(); onClose(); }}>
                Δες τις προσφορές
              </Link>
            </div>
          ) : (
            <>
              {groups.length > 1 && (
                <div className="drawer-multistore">
                  Η λίστα σου απλώνεται σε <b>{groups.length} καταστήματα</b>.
                  Παρακάτω χωρίζεται ανά κατάστημα με επιμέρους σύνολο.
                </div>
              )}

              {basket.lead && (
                <section className="list-basket" aria-labelledby="list-basket-title">
                  <h3 id="list-basket-title">Σε ποιο κατάστημα βγαίνει φθηνότερα</h3>
                  <p className="list-basket-lead">{basket.lead}</p>
                  <ul>
                    {(allChains ? basket.rows : basket.rows.slice(0, BASKET_ROWS)).map((r) => (
                      <li key={r.chain}>
                        <span className="list-basket-dot" style={{ background: SUPERMARKETS.find((s) => s.id === r.chain)?.color || 'var(--ink-3)' }} aria-hidden="true" />
                        <span className="list-basket-body">
                          <b>{chainName(r.chain)}</b>
                          <span>{r.label}</span>
                          <span className={`list-basket-diff ${r.tone}`}>{r.detail}</span>
                        </span>
                      </li>
                    ))}
                  </ul>
                  {!allChains && basket.rows.length > BASKET_ROWS && (
                    <button type="button" className="list-basket-more" onClick={() => setAllChains(true)}>
                      Δες και {basket.rows.length - BASKET_ROWS === 1 ? 'το άλλο κατάστημα' : `τα άλλα ${basket.rows.length - BASKET_ROWS} καταστήματα`}
                    </button>
                  )}
                  <p className="list-basket-note">{basket.note}</p>
                </section>
              )}

              {groups.map((g) => {
                const sm = SUPERMARKETS.find((s) => s.id === g.smId);
                const savings = groupSavings.get(g.smId) || 0;
                return (
                  <div key={g.smId} className="list-group">
                    <div className="list-group-head" style={{ background: sm?.color || 'var(--ink-2)' }}>
                      <span>{sm?.name || g.smId}</span>
                      <span style={{ fontVariantNumeric: 'tabular-nums' }}>{formatPrice(g.subtotal)}</span>
                    </div>
                    {savings >= 0.10 && (
                      <div className="list-group-savings">
                        <Icon.Info size={14} /> Με αλλαγή καταστήματος σε αυτά τα προϊόντα γλιτώνεις έως <b>{formatPrice(savings)}</b>
                      </div>
                    )}
                    <div className="list-group-body">
                      {g.items.map((item) => {
                        // The offer's own name first, as on the card: it is the pack this price buys.
                        const name = nameWithNote(item.productName || item.product_name || item.product?.name, item.description);
                        // Offer-own image first (see DiscountCard) — the
                        // catalog product's image can be a dead cross-chain URL.
                        let img = item.imageUrl || item.image_url || item.product?.imageUrl;
                        if (img && !img.startsWith('http') && !img.startsWith('/')) {
                          img = `/wolt_images/${img.split('/').pop()}`;
                        }
                        const price = Number(item.discountedPrice || item.discounted_price);
                        const alt = alternatives[item.id];
                        const altSm = alt ? SUPERMARKETS.find((s) => s.id === alt.chain) : null;
                        return (
                          <div key={item.id} className="list-item">
                            <div className="list-item-img">
                              {img ? (
                                <Image src={img} alt="" fill sizes="44px" style={{ objectFit: 'contain' }} />
                              ) : (
                                <Icon.Bag size={18} />
                              )}
                            </div>
                            <div className="list-item-body">
                              <h4 className="list-item-name">{name}</h4>
                              <div className="list-item-price">{endedIds.includes(item.id) ? 'Έληξε' : formatPrice(price * (item.quantity || 1))}</div>
                              {alt && (
                                // An offer there opens that offer; a regular
                                // shelf price opens this item's own page, whose
                                // comparison shows it as «Κανονική τιμή».
                                <a
                                  href={`/offer/${alt.kind === 'offer' && alt.offerId ? alt.offerId : item.id}`}
                                  className="cheaper-chip"
                                  style={{ borderColor: altSm?.color, color: altSm?.color }}
                                  title={`${alt.kind === 'shelf' ? 'Κανονική τιμή ' : ''}${formatPrice(alt.price)} ${atChain(alt.chain, chainName(alt.chain))}`}
                                >
                                  Πιο φθηνά στο {altSm?.short || alt.chain} · −{formatPrice(alt.savings)}
                                </a>
                              )}
                            </div>
                            <div className="qty-stepper">
                              <button
                                type="button"
                                onClick={() => {
                                  // The last unit leaving the list is a removal.
                                  if ((item.quantity || 1) <= 1) {
                                    track({ eventType: 'list_remove', supermarket: item.supermarket || undefined, discountId: item.id, page: 'list' });
                                  }
                                  decreaseItem(item.id);
                                }}
                                aria-label="Μείωση"
                              >
                                <Icon.Minus size={12} />
                              </button>
                              <span className="qty-val">{item.quantity}</span>
                              <button type="button" onClick={() => addItem(item)} aria-label="Αύξηση">
                                <Icon.Plus size={12} />
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </>
          )}
        </div>

        {items.length > 0 && (
          <div className="drawer-foot">
            <div className="drawer-totals">
              <span className="lbl">Συνολικό κόστος</span>
              <span className="val">{formatPrice(total)}</span>
            </div>
            {totalSavings >= 0.10 && (
              <div className="drawer-savings">
                Με αλλαγή καταστημάτων η λίστα γίνεται έως <b>{formatPrice(totalSavings)}</b> φθηνότερη
              </div>
            )}
            <div className="drawer-actions">
              <button type="button" className="btn btn-primary" onClick={handleShare}>
                <Icon.Share size={14} /> Κοινοποίηση
              </button>
              <button
                type="button"
                className={confirming ? 'btn btn-danger' : 'btn btn-outline'}
                onClick={handleClear}
              >
                <Icon.Trash size={14} /> {confirming ? 'Σίγουρα;' : 'Άδειασμα'}
              </button>
            </div>
            {confirming && (
              <div className="drawer-note">
                {items.length === 1
                  ? 'Θα αφαιρεθεί το προϊόν από τη λίστα.'
                  : `Θα αφαιρεθούν και τα ${items.length} προϊόντα.`}{' '}
                <button type="button" className="linkish" onClick={() => setConfirming(false)}>Ακύρωση</button>
              </div>
            )}
            {copied && <div className="drawer-note">Η λίστα αντιγράφηκε στο πρόχειρο.</div>}
          </div>
        )}
      </div>
    </div>
  );
}
