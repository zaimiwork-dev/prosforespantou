import { describe, expect, it } from 'vitest';
import { readItsPage } from './lidl.mjs';

const page = (sku: string, price: number) => `<script type="application/ld+json">{"@type":"BreadcrumbList"}</script>
<script type="application/ld+json">{"@type":"Product","sku":"${sku}","offers":[{"@type":"Offer","price":${price}}]}</script>`;

describe('Lidl: the page of an item that left the lists', () => {
  it('keeps the offer only while it has our price: another one is the regular price, or a new offer we have not read', () => {
    expect(readItsPage(page('10009931', 1.99), { price: 1.99 })).toEqual({ code: '10009931', soldOut: false, item: { price: 1.99 } });
    expect(readItsPage(page('10009931', 2.67), { price: 1.99 })).toMatchObject({ item: null });
  });
  it('the home page, where a gone item leads, says nothing', () => {
    expect(readItsPage('<script type="application/ld+json">{"@type":"WebSite"}</script>', { price: 1.99 })).toBeNull();
  });
});
