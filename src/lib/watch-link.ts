// What a person asked to be told about, inside the link of the email that confirms it
// (actions/watch-product → /subscribe/confirm): nothing is kept until they click. The link also
// carries their own secret (Subscriber.confirmToken), which only the owner of the address gets.
import { z } from 'zod';
import { formatPrice } from './format-price.ts';

const AskedWatch = z.object({
  chain: z.string().regex(/^[a-z]{2,20}$/),
  code: z.string().min(1).max(64),
  onOffer: z.boolean(),
  onDrop: z.boolean(),
  targetPrice: z.number().positive().max(10000).nullable(),
}).refine((w) => w.onOffer || w.onDrop || w.targetPrice != null);
export type AskedWatch = { chain: string; code: string; onOffer: boolean; onDrop: boolean; targetPrice: number | null };

export const watchFields = (w: AskedWatch): Record<string, string> => ({
  chain: w.chain,
  code: w.code,
  when: [w.onOffer && 'offer', w.onDrop && 'drop'].filter(Boolean).join('.'),
  ...(w.targetPrice != null ? { price: String(w.targetPrice) } : {}),
});

/** From a link or a form; null when it is no watch, or a broken one. */
export function readWatch(get: (field: string) => unknown): AskedWatch | null {
  const when = String(get('when') ?? '').split('.');
  const price = get('price');
  const parsed = AskedWatch.safeParse({
    chain: get('chain'), code: get('code'), onOffer: when.includes('offer'), onDrop: when.includes('drop'),
    targetPrice: price == null || price === '' ? null : Number(price),
  });
  return parsed.success ? (parsed.data as AskedWatch) : null;
}

/** «όταν μπει σε προσφορά, όταν πέσει η τιμή»: the words of the form. */
export const watchWords = (w: AskedWatch): string => [
  w.onOffer && 'όταν μπει σε προσφορά',
  w.onDrop && 'όταν πέσει η τιμή',
  w.targetPrice != null && `όταν φτάσει ${formatPrice(w.targetPrice)}`,
].filter(Boolean).join(', ');
