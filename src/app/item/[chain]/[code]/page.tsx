// /item/<store>/<item code> — any catalogue item, on offer or not (owner
// 2026-12-02). Prices at each store, «Ειδοποίησέ με», price history. The data
// is lib/item-view — the same as the app's GET /api/v1/items/:chain/:code.
import { notFound } from 'next/navigation';
import { cache } from 'react';
import prisma from '@/lib/prisma';
import { loadItemView } from '@/lib/item-view';
import { SUPERMARKETS } from '@/lib/constants';
import { atChain } from '@/lib/list-basket';
import ItemClientContent from './ItemClientContent';

const VALID = /^[a-z]{2,20}$/;
const nameOf = (id: string) => SUPERMARKETS.find((s) => s.id === id)?.name ?? id;

// Read once per request (metadata and page share it), not kept between
// visitors: 88,000 items, nearly all opened once, by search engines. Keeping
// each one used up the free plan's cache writes and hardly ever saved a read.
const getView = cache((chain: string, code: string) => loadItemView(prisma as never, chain, code));

type Props = { params: Promise<{ chain: string; code: string }> };

export async function generateMetadata({ params }: Props) {
  const { chain, code } = await params;
  if (!VALID.test(chain)) return { title: 'Προϊόν' };
  const view = await getView(chain, decodeURIComponent(code));
  if (!view) return { title: 'Προϊόν μη διαθέσιμο' };
  const title = view.item.name;
  // Only the stores whose price the page shows (none: no recent price anywhere).
  const n = view.prices.length;
  const where = n > 1 ? `: τιμές σε ${n} καταστήματα` : n === 1 ? `: τιμή ${atChain(view.prices[0].chain, nameOf(view.prices[0].chain))}` : ` (${nameOf(chain)})`;
  const description = `${view.item.name}${where}. Ειδοποίηση όταν μπει σε προσφορά.`;
  return {
    title,
    description,
    alternates: { canonical: `/item/${chain}/${encodeURIComponent(decodeURIComponent(code))}` },
    openGraph: { title, description, images: view.item.imageUrl ? [view.item.imageUrl] : [], type: 'website', locale: 'el_GR' },
  };
}

export default async function ItemPage({ params }: Props) {
  const { chain, code } = await params;
  if (!VALID.test(chain)) notFound();
  const view = await getView(chain, decodeURIComponent(code));
  if (!view) notFound();
  return <ItemClientContent view={JSON.parse(JSON.stringify(view))} />;
}
