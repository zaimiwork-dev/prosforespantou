// The few words between the photo and the button of the product page. Each fact
// is said once (owner 2027-01-01: «we don't need too much words … practical»).
import { eachWithGift } from '@shared/offer-unit';
import { formatPiecePrice, formatUnitPrice } from '@/lib/format';

type Pack = {
  name: string;
  price: number;
  size: string | null;
  sticker: string | null;
  condition?: string | null;
  unit: { value: number; per: string } | null;
  piece?: { units: number; value: number } | null;
};

// A size that tells by itself what one kilo or one litre costs.
const WHOLE = /κιλό|λίτρο|(^|\D)1\s?(kg|lt?|κιλ)(?![a-z])|(^|\D)1000\s?(g|ml)/i;

// The store's card stands in no sentence below: «Με ΑΒ Plus, εξαντλημένο online» explains only the second part.
const CARD = /^με\s+\S+\s+plus/i;

/**
 * «750ml · 5,05 €/τεμ. με το δώρο · 6,73 €/λίτρο». Not «1kg · 3,75 €/κιλό» under a price
 * of 3,75 €, and not the condition («Μόνο online») when a sentence explains it (`explained`).
 */
export function packLine(o: Pack, explained: boolean): string {
  const size = explained && o.condition && o.size?.startsWith(o.condition)
    ? [o.condition.match(CARD)?.[0], o.size.slice(o.condition.length).replace(/^[\s·]+/, '')].filter(Boolean).join(' · ')
    : o.size ?? '';
  const gift = o.piece ? eachWithGift(o.name, o.sticker, o.price) !== null : false;
  const counted = o.piece ? gift || new RegExp(`(^|\\D)${o.piece.units}(\\D|$)`).test(size) : false;
  const same = o.unit !== null && Math.abs(o.unit.value - o.price) < 0.005 && WHOLE.test(size);
  return [
    size,
    o.piece ? `${counted ? '' : `${o.piece.units} τεμάχια, `}${formatPiecePrice(o.piece)}${gift ? ' με το δώρο' : ''}` : '',
    o.unit && !same ? formatUnitPrice(o.unit) : '',
  ].filter(Boolean).join(' · ');
}

type Expiry = { real: boolean; urgent: boolean; upcoming: boolean; startFull: string | null; status: string; statusSub: string | null };

/**
 * When it holds, in one line: only a date the store gave. A price that has not started says
 * so first. An offer the store took down early gets no line: its printed date is still ahead
 * and would say it holds.
 */
export function holdsLine(exp: Expiry, ended: boolean): string | null {
  const until = exp.real ? exp.statusSub : null;
  if (ended) return until && exp.status === 'Έχει λήξει' ? `Ίσχυε ${until}` : null;
  if (exp.upcoming && exp.startFull) return [`Ξεκινά ${exp.startFull}`, until].filter(Boolean).join(', ');
  if (!until) return null;
  if (!exp.urgent) return `Ισχύει ${until}`;
  return exp.status === 'Τελειώνει σήμερα' ? exp.status : `${exp.status}, ${until}`;
}
