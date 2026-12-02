// /item/<store>/<item code> — any catalogue item, on offer or not (owner
// 2026-12-02). Prices at each store, «Ειδοποίησέ με», price history. The data
// is lib/item-view — the same as the app's GET /api/v1/items/:chain/:code.
import { notFound } from 'next/navigation';
import { unstable_cache } from 'next/cache';
import prisma from '@/lib/prisma';
import { loadItemView } from '@/lib/item-view';
import { SUPERMARKETS } from '@/lib/constants';
import ItemClientContent from './ItemClientContent';

const VALID = /^[a-z]{2,20}$/;

const getView = (chain: string, code: string) => unstable_cache(
  () => loadItemView(prisma as never, chain, code),
  [`item:${chain}:${code}`],
  { tags: ['deals:default'], revalidate: 600 },
)();

type Props = { params: Promise<{ chain: string; code: string }> };

export async function generateMetadata({ params }: Props) {
  const { chain, code } = await params;
  if (!VALID.test(chain)) return { title: 'Προϊόν' };
  const view = await getView(chain, decodeURIComponent(code));
  if (!view) return { title: 'Προϊόν μη διαθέσιμο' };
  const store = SUPERMARKETS.find((s) => s.id === chain)?.name ?? chain;
  const title = view.item.name;
  const description = `${view.item.name}: τιμές σε ${view.prices.length || 1} ${view.prices.length === 1 ? 'κατάστημα' : 'καταστήματα'} (${store} κ.ά.). Ειδοποίηση όταν μπει σε προσφορά.`;
  return {
    title,
    description,
    alternates: { canonical: `/item/${chain}/${encodeURIComponent(code)}` },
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
