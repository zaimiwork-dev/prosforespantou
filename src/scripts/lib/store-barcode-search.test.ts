import { describe, expect, it } from 'vitest';
import { abItems, decideLookup, masoutisItems, myMarketItems } from './store-barcode-search.mjs';

describe('masoutisItems', () => {
  it('keeps result rows with an item code and skips suggestion rows', () => {
    const json = [
      { Id: 1, Itemcode: null, ItemDescr: '5201360528561 ' },
      { Id: 9, Itemcode: '3864121', ItemDescr: 'Molto Κρουασάν Πραλίνα Φουντουκιού 98γρ.' },
      { Id: 10, Itemcode: '3864121', ItemDescr: 'Molto Κρουασάν Πραλίνα Φουντουκιού 98γρ.' },
    ];
    expect(masoutisItems(json)).toEqual([{ code: '3864121', name: 'Molto Κρουασάν Πραλίνα Φουντουκιού 98γρ.' }]);
    expect(masoutisItems(null)).toEqual([]);
  });
});

describe('myMarketItems', () => {
  it('reads the variant code and name from each product card', () => {
    const html = `<article data-id="28685" data-google-analytics-item-value='{"id":"303280","name":"My Gusto Κριτσίνια Με Σουσάμι 110gr"}'>
      <form><input data-add-to-cart-variant-value="28685"></form></article>
      <div>Σάρωσε τον κωδικό και αναζήτησε</div>`;
    expect(myMarketItems(html)).toEqual([{ code: '28685', name: 'My Gusto Κριτσίνια Με Σουσάμι 110gr' }]);
    expect(myMarketItems('<html><body>no cards</body></html>')).toEqual([]);
  });
});

describe('abItems', () => {
  it('reads AB search products and puts the brand in front', () => {
    const json = { data: { productSearch: { products: [
      { code: '7089793', name: 'Κουλούρια Καρότο 230g', manufacturerName: 'ΤΣΑΝΑΚΙΑ' },
      { code: '7554140', name: 'NATURA Αντισηπτικό Gel 400ml', manufacturerName: 'Natura' },
    ] } } };
    expect(abItems(json)).toEqual([
      { code: '7089793', name: 'ΤΣΑΝΑΚΙΑ Κουλούρια Καρότο 230g' },
      { code: '7554140', name: 'NATURA Αντισηπτικό Gel 400ml' },
    ]);
    expect(abItems({ data: {} })).toEqual([]);
  });
});

describe('decideLookup', () => {
  it('a nameless placeholder item («.») is not a hit', () => {
    expect(decideLookup([{ code: '7847032', name: '.' }], ['Freelact Stracciatella 2x150g']).results).toBe(0);
  });
  const molto = { code: '3864121', name: 'Molto Κρουασάν Πραλίνα Φουντουκιού 98γρ.' };
  it('one item is a hit', () => {
    expect(decideLookup([molto], ['MOLTO Κρουασάν Πραλίνα Φουντουκιού 98g'])).toEqual({ results: 1, ...molto });
    expect(decideLookup([molto], [])).toEqual({ results: 1, ...molto });
  });
  it('nothing, or several items, is not a hit', () => {
    expect(decideLookup([], ['x']).results).toBe(0);
    expect(decideLookup([molto, { code: '4121166', name: 'Molto 150γρ.' }], []).results).toBe(2);
  });
  it('one item whose size disagrees with every name we know is held back', () => {
    const got = decideLookup([molto], ['MOLTO Κρουασάν Πραλίνα 150g', 'Molto Κρουασάν 150 γρ']);
    expect(got.results).toBe(-1);
  });
});
