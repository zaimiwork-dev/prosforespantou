import { describe, expect, it } from 'vitest';
import { aisleTroubles, brokenCheck, checkLooked, checkWasDue, emptyStores, feedTroubles, findingTroubles, githubTroubles, jobTroubles, keyTroubles, ownerMail, silentApp, spaceTroubles, unreadStores, whatIsNew, type Known, type Trouble } from './alarm';
import type { FeedHealth, FeedSpec } from './pipeline-health';

const now = new Date('2026-12-24T11:30:00Z');
const hoursAgo = (h: number) => new Date(now.getTime() - h * 3_600_000);
const feed = (chain: string, source: FeedSpec['source'], lastOk: number | null, extra: { maxAgeHours?: number; referenceItems?: number; status?: FeedHealth['status'] } = {}): FeedHealth => ({
  spec: { chain, source, maxAgeHours: extra.maxAgeHours ?? 36, schedule: '' },
  status: extra.status ?? 'ok',
  lastRun: null,
  lastOkAt: lastOk === null ? null : hoursAgo(lastOk),
  volumeStatus: 'ok',
  lastOkItems: null,
  referenceItems: extra.referenceItems ?? null,
});
const ids = (list: Trouble[]) => list.map((t) => t.id);

describe('what is wrong', () => {
  it('one missed night is not a trouble, two are', () => {
    expect(feedTroubles([feed('lidl', 'leaflet', 37)], now)).toEqual([]);
    const [t] = feedTroubles([feed('lidl', 'leaflet', 61)], now);
    expect(t).toMatchObject({ id: 'offers:lidl:leaflet', title: 'Lidl: the offers are old' });
    expect(t.text).toContain('Tuesday 22 December');
    expect(t.todo).toContain('Open Claude');
  });

  it('a feed with a longer rhythm keeps it, one that never ran is a trouble, one still ahead is not', () => {
    expect(feedTroubles([feed('discountmarkt', 'leaflet', 100, { maxAgeHours: 144 })], now)).toEqual([]);
    expect(ids(feedTroubles([feed('lidl', 'catalog', null, { status: 'never' })], now))).toEqual(['prices:lidl:catalog']);
    expect(feedTroubles([feed('lidl', 'catalog', null, { status: 'pending' })], now)).toEqual([]);
  });

  it('says which offers when a store has two kinds, and what the owner can do about Σκλαβενίτης', () => {
    const both = feedTroubles([feed('masoutis', 'web', 10), feed('masoutis', 'leaflet', 80)], now);
    expect(both.map((t) => t.title)).toEqual(['Μασούτης: the leaflet offers are old']);
    expect(feedTroubles([feed('sklavenitis', 'web', 80)], now)[0].todo).toMatch(/plugged in.*VPN off/);
  });

  it('a store that has closed its own website leaves the owner nothing to do', () => {
    const warnings = ["The store's own website is closed: «… δεν λειτουργεί προσωρινά για τεχνικούς λόγους.»", 'Adapter returned 0 items'];
    const web = { ...feed('sklavenitis', 'web', 80), lastRun: { warnings } as FeedHealth['lastRun'] };
    const [offers, prices] = feedTroubles([web, feed('sklavenitis', 'catalog', 80, { maxAgeHours: 48 })], now);
    expect(offers.text).toContain("The store's own website is closed for now, so new offers are missing from the app.");
    expect(prices.text).toContain("The store's own website is closed for now, so new products are missing");
    expect([offers.todo, prices.todo]).toEqual(Array(2).fill('Nothing. The app reads the store again by itself when its website is back.'));
  });

  const read = (hours: number, scrapedItems: number) => ({ finishedAt: hoursAgo(hours), healthOk: false, scrapedItems, warnings: [] as string[] }) as FeedHealth['lastRun'];

  it('a store read every night but never to the end: it is what has ended that may still show', () => {
    const [offers, prices] = feedTroubles([{ ...feed('mymarket', 'web', 80), lastRun: read(11, 5900) }, { ...feed('ab', 'catalog', 80, { maxAgeHours: 48 }), lastRun: read(6, 9000) }], now);
    expect(offers).toMatchObject({ id: 'offers:mymarket:web', title: 'My Market: ended offers may still show' });
    expect(offers.text).toBe('The store is read, but not to the end of its list. The last full reading was on Monday 21 December. Offers that are over may still be in the app, and some new ones may be missing.');
    expect(prices).toMatchObject({ id: 'prices:ab:catalog', title: 'ΑΒ Βασιλόπουλος: some regular prices are old' });
    // Nothing came back, or that reading is days old itself: the offers really are old.
    for (const lastRun of [read(11, 0), read(40, 5900)]) {
      expect(feedTroubles([{ ...feed('mymarket', 'web', 80), lastRun }], now)[0].title).toBe('My Market: the offers are old');
    }
  });

  it('never bothers about Wolt', () => {
    expect(feedTroubles([feed('mymarket', 'wolt', 24 * 20, { maxAgeHours: 216 })], now)).toEqual([]);
  });

  it('a store that shows almost nothing', () => {
    const feeds = [feed('masoutis', 'web', 5, { referenceItems: 870 }), feed('masoutis', 'leaflet', 5, { referenceItems: 3000 }), feed('bazaar', 'web', 5, { referenceItems: 250 })];
    expect(ids(emptyStores({ masoutis: 900, bazaar: 249 }, feeds))).toEqual(['few:masoutis']);
    expect(ids(emptyStores({ masoutis: 3900 }, feeds))).toEqual(['few:bazaar']);
    expect(emptyStores({ masoutis: 3900, bazaar: 100 }, feeds)).toEqual([]);
  });

  it('but not the store that rightly has nothing between two leaflets', () => {
    expect(emptyStores({ discountmarkt: 0 }, [feed('discountmarkt', 'leaflet', 5, { maxAgeHours: 144, referenceItems: 240 })])).toEqual([]);
  });

  it('an aisle missing for a second night', () => {
    const missing = (since: string) => [{ chain: 'ab', missing: [{ aisle: 'Βρεφικά', items: 270, now: 3, since }] }];
    expect(aisleTroubles(missing('2026-12-24'), now)).toEqual([]);
    const [t] = aisleTroubles(missing('2026-12-23'), now);
    expect(t.title).toBe('ΑΒ Βασιλόπουλος: «Βρεφικά» is missing');
    expect(t.text).toContain('3 of about 270');
  });

  it('nightly work that has not gone through', () => {
    expect(jobTroubles({ comparisons: hoursAgo(49), backup: hoursAgo(79), ai: hoursAgo(119) }, now)).toEqual([]);
    expect(ids(jobTroubles({ comparisons: hoursAgo(51), backup: hoursAgo(81), ai: hoursAgo(121) }, now))).toEqual(['job:comparisons', 'job:backup', 'job:ai']);
  });

  it('the database, the key and the app', () => {
    expect(spaceTroubles(394)).toEqual([]);
    expect(spaceTroubles(452)[0].title).toBe('The database is 90% full');
    expect(keyTroubles(null, now)).toEqual([]);
    expect(keyTroubles(new Date('2027-03-01'), now)).toEqual([]);
    expect(keyTroubles(new Date('2027-01-02'), now)[0].text).toContain('Saturday 2 January');
    expect(silentApp(true)).toEqual([]);
    expect(silentApp(false)[0].todo).toContain('prosforespantou.gr');
  });

  it('findings of the data check wait for a second day, and only known kinds count', () => {
    const list = findingTroubles([{ kind: 'missing', store: 'lidl', text: 'We miss 76 of the 346 offers the store shows.' }, { kind: 'feed', text: 'x' }]);
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ id: 'check:missing:lidl', title: 'Lidl: offers are missing', wait: 20 });
    // The two feeds of one store are one trouble.
    const two = findingTroubles([{ kind: 'price', store: 'masoutis', text: 'A.' }, { kind: 'price', store: 'masoutis', text: 'B.' }]);
    expect(two.map((t) => t.text)).toEqual(['A. B.']);
    expect(brokenCheck(true)).toEqual([]);
    expect(brokenCheck(false)[0].wait).toBe(20);
  });

  it('a check cut off by its time limit did not finish either (GitHub calls that «cancelled»)', () => {
    expect(['failure', 'cancelled', 'success'].map(checkWasDue)).toEqual([true, true, true]);
    expect([undefined, '', 'skipped'].map(checkWasDue)).toEqual([false, false, false]);
  });

  it('GitHub, seen from Vercel', () => {
    expect(githubTroubles({ refused: null, lastLook: hoursAgo(18) }, now)).toEqual([]);
    expect(githubTroubles({}, now)).toEqual([]); // the alarm has never run yet
    expect(ids(githubTroubles({ refused: 'answer 401', lastLook: hoursAgo(41) }, now))).toEqual(['github:refused', 'github:silent']);
  });
});

describe('what of it is news', () => {
  const lidl: Trouble = { id: 'offers:lidl:leaflet', title: 'Lidl: the offers are old', text: 'T', todo: 'D' };
  const slow: Trouble = { id: 'check:missing:lidl', title: 'Lidl: offers are missing', text: 'T', todo: 'D', wait: 20 };
  const later = (h: number) => new Date(now.getTime() + h * 3_600_000);

  it('is told once, reminded after three days, and once more when it is over', () => {
    const first = whatIsNew({}, [lidl], ['offers'], now);
    expect(ids(first.fresh)).toEqual([lidl.id]);
    const evening = whatIsNew(first.known, [lidl], ['offers'], later(6));
    expect([evening.fresh, evening.still, evening.over]).toEqual([[], [], []]);
    const third = whatIsNew(evening.known, [lidl], ['offers'], later(72));
    expect(ids(third.still)).toEqual([lidl.id]);
    expect(whatIsNew(third.known, [lidl], ['offers'], later(96)).still).toEqual([]);
    const done = whatIsNew(third.known, [], ['offers'], later(100));
    expect(done.over).toEqual([lidl.title]);
    expect(done.known).toEqual({});
  });

  it('not looked at is not the same as over', () => {
    const { known } = whatIsNew({}, [lidl], ['offers'], now);
    const blind = whatIsNew(known, [], ['app'], later(24));
    expect(blind.over).toEqual([]);
    expect(blind.known).toEqual(known);
  });

  it('a store whose site could not be read today is not «solved»', () => {
    const told = (id: string) => ({ [id]: { since: now.toISOString(), title: id, told: now.toISOString() } });
    const before: Known = { ...told('check:price:lidl'), ...told('check:price:ab'), ...told('check:gone:lidl'), ...told('look:crashed') };
    const news = whatIsNew(before, [], checkLooked(['lidl']), later(24));
    expect(news.over.sort()).toEqual(['check:gone:lidl', 'check:price:ab', 'look:crashed']);
    expect(Object.keys(news.known)).toEqual(['check:price:lidl']);
    expect(whatIsNew(news.known, [], checkLooked([]), later(48)).over).toEqual(['check:price:lidl']);
  });

  it('a store is read when one of its feeds is, the one of Wolt never is', () => {
    expect(unreadStores(['ab-web', 'ab-wolt', 'lidl-leaflet', 'sklavenitis-web'], new Set(['ab-web', 'lidl-leaflet']))).toEqual(['sklavenitis']);
    expect(unreadStores(['ab-web', 'ab-wolt'], [])).toEqual(['ab']);
  });

  it('nor is an aisle of a store whose catalogue was not read to the end', () => {
    const before: Known = { 'aisles:ab:Βρεφικά': { since: now.toISOString(), title: 'Βρεφικά', told: now.toISOString() } };
    expect(whatIsNew(before, [], ['aisles:lidl', 'offers'], later(24)).over).toEqual([]);
    expect(whatIsNew(before, [], ['aisles:ab'], later(24)).over).toEqual(['Βρεφικά']);
  });

  it('a finding that is gone the next day is never told', () => {
    const today = whatIsNew({}, [slow], ['check'], now);
    expect(today.fresh).toEqual([]);
    expect(today.known[slow.id].since).toBe(now.toISOString());
    expect(whatIsNew(today.known, [], ['check'], later(24))).toMatchObject({ over: [], known: {} });
    expect(ids(whatIsNew(today.known, [slow], ['check'], later(24)).fresh)).toEqual([slow.id]);
  });

  it('a message that could not be sent is tried again', () => {
    const { untold } = whatIsNew({}, [lidl], ['offers'], now);
    expect(untold[lidl.id].told).toBeUndefined();
    expect(ids(whatIsNew(untold, [lidl], ['offers'], later(6)).fresh)).toEqual([lidl.id]);
    const told: Known = { [lidl.id]: { since: now.toISOString(), title: lidl.title, told: now.toISOString() } };
    const over = whatIsNew(told, [], ['offers'], later(6));
    expect(whatIsNew(over.untold, [], ['offers'], later(12)).over).toEqual([lidl.title]);
  });
});

describe('the message', () => {
  const t = (id: string, title: string): Trouble => ({ id, title, text: 'Since Tuesday.', todo: 'Ask.' });

  it('says nothing when there is nothing to say', () => {
    expect(ownerMail({ fresh: [], still: [], over: [] })).toBeNull();
  });

  it('puts the first trouble on the lock screen, and what to do under each', () => {
    const mail = ownerMail({ fresh: [t('app:silent', 'The app does not answer'), t('job:backup', 'No backup of the data')], still: [], over: ['Lidl: the offers are old'] })!;
    expect(mail.subject).toBe('The app does not answer (+1 more)');
    expect(mail.text).toContain('What to do: Ask.');
    expect(mail.text).toContain('Solved since the last message:\n- Lidl: the offers are old');
  });

  it('good news alone, and a reminder', () => {
    expect(ownerMail({ fresh: [], still: [], over: ['Lidl: the offers are old'] })!.subject).toBe('Solved: Lidl: the offers are old');
    expect(ownerMail({ fresh: [], still: [t('job:backup', 'No backup of the data')], over: [] })!.subject).toBe('Still: No backup of the data');
  });

  it('nine stores that were not read are one trouble', () => {
    const stores = ['ab', 'lidl', 'bazaar', 'marketin'].map((s) => t(`offers:${s}:web`, `${s}: the offers are old`));
    const mail = ownerMail({ fresh: stores, still: [], over: [] })!;
    expect(mail.subject).toBe('The offers of many stores are old');
    expect(mail.text.match(/What to do/g)).toHaveLength(1);
    expect(mail.text).toContain('ab, lidl, bazaar, marketin.\nSince Tuesday.');
  });

  it('many stores, some of them only read in part: each with its own words', () => {
    const stores = ['ab', 'lidl', 'bazaar', 'marketin'].map((s) => t(`offers:${s}:web`, `${s}: the offers are old`));
    const mail = ownerMail({ fresh: [{ ...stores[0], partly: true, title: 'ab: ended offers may still show' }, ...stores.slice(1)], still: [], over: [] })!;
    expect(mail.subject).toBe('Many stores are not read properly');
    expect(mail.text).toContain('- ab: ended offers may still show. Since Tuesday.\n- lidl: the offers are old.');
  });

  it('one answer to two troubles is written once', () => {
    const mail = ownerMail({ fresh: [t('offers:sklavenitis:web', 'Σκλαβενίτης: the offers are old'), t('prices:sklavenitis:catalog', 'Σκλαβενίτης: the regular prices are old')], still: [], over: [] })!;
    expect(mail.text.match(/What to do/g)).toHaveLength(1);
    expect(mail.text.indexOf('regular prices')).toBeLessThan(mail.text.indexOf('What to do'));
  });
});
