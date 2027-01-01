// Λίστα — the shopping list and the favourites, both stored on the device.
// The list is grouped by chain with a subtotal each (as on the website);
// an offer that has ended stays visible, greyed and marked «Έληξε», because a
// list silently losing items is worse than one that says so.
import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, Share, StyleSheet, Text, TextInput, View } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { router } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';
import { useChains } from '@/lib/chains';
import { formatPrice } from '@/lib/format';
import { removeFavourite, useFavourites } from '@/lib/favourites';
import {
  addNote,
  amountOf,
  buildShareText,
  changeQuantity,
  groupByChain,
  isByKilo,
  isExpired,
  withPriceNow,
  isNote,
  putBack,
  putBackAll,
  removeChecked,
  removeFromList,
  shelfRef,
  toggleChecked,
  useShoppingList,
  type ListItem,
} from '@/lib/shopping-list';
import { ListBasketCard } from '@/components/list-basket-card';
import { ProductPhoto } from '@/components/product-photo';
import { WatchesView } from '@/components/watches-view';
import { GearIcon } from '@/components/home/icons';
import { useWatches } from '@/lib/alerts';
import { useListPrices } from '@/lib/list-prices';
import { useNoteGuesses } from '@/lib/note-guesses';
import { useSettings } from '@/lib/settings';
import { PickProductSheet } from '@/components/list/pick-product-sheet';
import { showToast } from '@/components/ui/toast';
import { atChain, cheapestLine, cheaperElsewhere, compareBasket, type BasketItem, type CheaperElsewhere } from '@shared/list-basket';
import { Fonts, Radius, Space, useType, type TypeScale, type Palette, readableOn } from '@/constants/theme';

// One tap removes a line, so one tap brings it back (tester 2026-12-22).
const remove = (item: ListItem) =>
  void removeFromList(item.id).then((index) =>
    showToast({ message: `Αφαιρέθηκε: ${item.name}`, actionLabel: 'Αναίρεση', onAction: () => void putBack(item, index) }),
  );

// Two segments (owner 2026-12-03): «Αγαπημένα» = the followed products
// (heart = favourite + alerts, components/watches-view).
type Tab = 'list' | 'favourites';

export default function ListScreen() {
  const T = useType();
  const C = T.c;
  const styles = useMemo(() => makeStyles(T), [T]);
  const [tab, setTab] = useState<Tab>('list');
  const { items, loaded } = useShoppingList();
  const { favourites } = useFavourites();
  const { watches } = useWatches();
  const favCount = watches.length + favourites.length;

  return (
    <SafeAreaView style={styles.screen} edges={['top']}>
      {/* Settings from here too (persona test r2: a tester looked for the
          stores choice on the list, where the store totals are). */}
      <View style={styles.titleRow}>
        <Text style={[styles.h1, { flex: 1 }]} accessibilityRole="header">Λίστα</Text>
        <Pressable
          onPress={() => router.push('/settings')}
          accessibilityRole="button"
          accessibilityLabel="Ρυθμίσεις"
          style={({ pressed }) => [styles.gear, pressed && { opacity: 0.7 }]}>
          <GearIcon size={26} color={C.brandText} />
        </Pressable>
      </View>
      <View style={styles.segment} accessibilityRole="tablist">
        <SegmentButton label={`Λίστα${items.length ? ` (${items.length})` : ''}`} selected={tab === 'list'} onPress={() => setTab('list')} />
        <SegmentButton label={`Αγαπημένα${favCount ? ` (${favCount})` : ''}`} selected={tab === 'favourites'} onPress={() => setTab('favourites')} />
      </View>
      {!loaded ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color={C.brandText} />
        </View>
      ) : tab === 'list' ? (
        <ShoppingListView items={items} />
      ) : (
        <WatchesView legacy={<LegacyFavourites />} legacyCount={favourites.length} />
      )}
    </SafeAreaView>
  );
}

function SegmentButton({ label, selected, onPress }: { label: string; selected: boolean; onPress: () => void }) {
  const T = useType();
  const styles = useMemo(() => makeStyles(T), [T]);
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="tab"
      accessibilityState={{ selected }}
      style={[styles.segBtn, selected && styles.segBtnOn]}>
      {/* One line: on narrower phones the three labels wrapped (round 2). */}
      <Text style={[styles.segText, selected && styles.segTextOn]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>{label}</Text>
    </Pressable>
  );
}

function ShoppingListView({ items }: { items: ListItem[] }) {
  const T = useType();
  const C = T.c;
  const styles = useMemo(() => makeStyles(T), [T]);
  const chains = useChains();
  // null = nothing to say; 'copied' = the share sheet failed and the text was
  // copied instead; 'failed' = neither worked.
  const [shareNote, setShareNote] = useState<null | 'copied' | 'failed'>(null);
  // «Η λίστα αντιγράφηκε» stayed on screen for good (Σοφία, round 7).
  useEffect(() => {
    if (!shareNote) return;
    const t = setTimeout(() => setShareNote(null), 6000);
    return () => clearTimeout(t);
  }, [shareNote]);
  // Written lines («ψωμί») have no store and no price: never priced, compared or totalled.
  const notes = useMemo(() => items.filter(isNote), [items]);
  // Typed lines priced with their closest offer, for the one line at the top
  // (owner 12-13); priced in the same request as the offers.
  const guesses = useNoteGuesses(notes);
  const guessIds = useMemo(() => [...new Set(Object.values(guesses).flatMap((g) => (g ? [g.id] : [])))], [guesses]);
  const allPrices = useListPrices(items, guessIds);
  // Sums, tags and the shared text use the price of today, not of the day an offer was added.
  const current = useMemo(() => items.map((i) => withPriceNow(i, allPrices[i.id])), [items, allPrices]);
  const offers = useMemo(() => current.filter((i) => !isNote(i)), [current]);
  const { groups, total } = useMemo(() => groupByChain(offers), [offers]);
  // What is left to buy once some lines are ticked (round 4: a ticked item
  // still counted in the total and nothing said how much was left).
  const left = useMemo(() => groupByChain(offers.filter((i) => !i.checked)).total, [offers]);
  const anyChecked = offers.some((i) => i.checked);
  // «Μόνο τα καταστήματά μου»: hints and the store card compare only those
  // stores (round 2 — a tester saw «Πιο φθηνά στο …» for stores she never visits).
  const { myChains, onlyMine, textSize } = useSettings();
  const large = textSize === 'large';
  const prices = useMemo(() => {
    if (!onlyMine || myChains.length === 0) return allPrices;
    const keep = new Set(myChains);
    return Object.fromEntries(Object.entries(allPrices).map(([id, p]) => [id, { ...p, elsewhere: p.elsewhere.filter((e) => keep.has(e.chain)) }]));
  }, [allPrices, onlyMine, myChains]);
  // «Πιο φθηνά στο …» per item: the same prices as the store card above.
  const alternatives = useMemo(() => {
    const out: Record<string, CheaperElsewhere> = {};
    for (const i of offers) {
      const alt = cheaperElsewhere({ id: i.id, chain: i.chain, price: i.price, quantity: i.quantity }, prices[i.id]);
      if (alt) out[i.id] = alt;
    }
    return out;
  }, [offers, prices]);
  // The store card compares the offers only (typed lines stay out, as in the
  // total: «Χωρίς …»). The line at the top compares the WHOLE list: offers plus
  // each typed line's guess; a typed line with no guess (or an ended offer)
  // is left out, and then the line does not claim «όλη η λίστα».
  const basket = useMemo(() => {
    const own: BasketItem[] = offers.map((i) => ({ id: i.id, chain: i.chain, price: i.price, quantity: i.quantity }));
    const guessed: BasketItem[] = notes.flatMap((n) => {
      const g = guesses[n.id];
      return g ? [{ id: g.id, chain: g.chain, price: g.price, quantity: g.quantity }] : [];
    });
    const whole = compareBasket([...own, ...guessed], prices);
    return {
      offersOnly: compareBasket(own, prices),
      whole,
      approx: guessed.some((g) => prices[g.id]?.live),
      // Every line the whole comparison does not hold (typed, ended, not priced yet).
      left: own.length + notes.length - whole.items,
    };
  }, [offers, notes, guesses, prices]);
  const checkedCount = items.filter((i) => i.checked).length;
  const chainOf = (id: string | null) => chains.find((c) => c.id === id);

  // The same place in the tree as in the list below (second in the scroll view): the
  // box must stay the same one, or the keyboard closed after the first word (r10).
  if (items.length === 0) {
    return (
      <View style={styles.flex}>
        <ScrollView contentContainerStyle={styles.emptyContent} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets>
          <>
            <Text style={styles.emptyTitle}>Η λίστα σου είναι άδεια</Text>
            <Text style={styles.emptyText}>Γράψε τι θέλεις να πάρεις, ή πρόσθεσε προσφορές για να δεις πόσο θα κοστίσουν τα ψώνια σου και σε ποιο κατάστημα.</Text>
          </>
          <NoteInput />
          <Pressable style={styles.primary} onPress={() => router.navigate('/deals')} accessibilityRole="button">
            <Text style={styles.primaryText}>Δες προσφορές</Text>
          </Pressable>
        </ScrollView>
      </View>
    );
  }

  const share = async () => {
    const message = buildShareText(current, (id) => chainOf(id)?.name ?? 'Κατάστημα');
    if (!message) return;
    setShareNote(null);
    try {
      // Text only, no url: most share targets keep the url and drop the text.
      await Share.share({ title: 'Η λίστα με τις προσφορές μου', message });
    } catch {
      // No share sheet (some browsers, some phones): copy it instead, so it
      // can be pasted into a message (persona test 2026-12-02).
      try {
        await Clipboard.setStringAsync(message);
        setShareNote('copied');
      } catch {
        setShareNote('failed');
      }
    }
  };

  // At once, with «Αναίρεση» like every other removal here. It asked «Σίγουρα;» for five
  // seconds and then could not be undone (testers r10).
  const deleteChecked = () =>
    void removeChecked().then((gone) => {
      if (gone.length === 0) return;
      showToast({
        message: gone.length === 1 ? `Διαγράφηκε: ${gone[0].item.name}` : `Διαγράφηκαν ${gone.length} προϊόντα`,
        actionLabel: 'Αναίρεση',
        onAction: () => void putBackAll(gone),
      });
    });

  // In large text the pinned panel covered ~60 % of the screen (round 5): there
  // it keeps only the total and the buttons; these lines go under the list.
  const footNotes = (
    <>
          {anyChecked && left < total - 0.004 ? (
            <Text style={styles.totalNote}>Απομένουν {formatPrice(left)} · έχεις πάρει {formatPrice(total - left)}</Text>
          ) : null}
          {offers.length > 0 && notes.length > 0 ? (
            // Say what the total leaves out (persona test r3: «14,83 €» without
            // the milk and coffee she had written, and nothing said so).
            <Text style={styles.totalNote}>
              {/* Name them (round 4: «which 2?»). */}
              {/* Not «Χωρίς ζάχαρη άσπρη»: it read as sugar-free (2026-12-31). */}
              {`Δεν μετράνε στο σύνολο: ${notes.map((n) => n.name).slice(0, 4).join(', ')}${notes.length > 4 ? ` και ${notes.length - 4} ακόμα` : ''}. Πάτα «Διάλεξε προϊόν».`}
            </Text>
          ) : null}
          {offers.some((i) => isByKilo(i) && !isExpired(i)) ? (
            <Text style={styles.totalNote}>Όσα πάνε με το κιλό τα πληρώνεις όσο ζυγίσουν.</Text>
          ) : null}
          {/* No «έως X € φθηνότερη» line here: each item already says where it is
              cheaper and the store card sums it up (owner 2026-12-09: «I don't
              want the list to have too many things on it»). */}
    </>
  );

  return (
    <View style={styles.flex}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets>
        {(() => {
          // Of words alone («ψωμί») it compared one bread of one brand (persona test r10).
          const line = offers.length === 0 ? null : cheapestLine(basket.whole, basket.left, basket.approx, formatPrice, (id) => chainOf(id)?.name ?? id);
          const best = basket.whole.complete[0];
          if (!line || !best) return null;
          const chain = chainOf(best.chain);
          const name = chain?.name ?? best.chain;
          const at = line.indexOf(name);
          return (
            <View style={styles.cheapest} accessibilityRole="summary">
              <View style={[styles.groupDot, styles.cheapestDot, { backgroundColor: chain?.color ?? C.ink2 }]} />
              <Text style={styles.cheapestText}>
                {at < 0 ? line : line.slice(0, at)}
                {at < 0 ? null : <Text style={styles.cheapestChain}>{name}</Text>}
                {at < 0 ? null : line.slice(at + name.length)}
              </Text>
            </View>
          );
        })()}
        <NoteInput />
        {groups.map((g) => {
          const chain = chainOf(g.chain);
          return (
            <View key={g.chain ?? 'none'} style={styles.group}>
              <View style={styles.groupHead}>
                <View style={[styles.groupDot, { backgroundColor: chain?.color ?? C.ink2 }]} />
                <Text style={[styles.groupName, { color: readableOn(chain?.color, C.bg, C.ink) }]}>
                  {chain?.name ?? g.chain ?? 'Άλλο κατάστημα'}
                </Text>
                <Text style={styles.groupTotal}>{formatPrice(g.subtotal)}</Text>
              </View>
              <View style={[styles.groupCard, { borderTopColor: chain?.color ?? C.line }]}>
                {g.items.map((item, i) => (
                  <ItemRow key={item.id} item={item} first={i === 0} alt={alternatives[item.id]} />
                ))}
              </View>
            </View>
          );
        })}
        {notes.length > 0 ? (
          <View style={styles.group}>
            <View style={styles.groupHead}>
              {/* «Χωρίς τιμή» read like «free» to a 76-year-old tester (round 4). */}
              <Text style={[styles.groupName, { color: C.ink }]}>Τα έγραψες εσύ</Text>
            </View>
            <View style={[styles.groupCard, { borderTopColor: C.line }]}>
              {notes.map((item, i) => (
                <NoteRow key={item.id} item={item} first={i === 0} />
              ))}
            </View>
          </View>
        ) : null}
        {/* Under the list, not above it: the store card pushed a 76-year-old
            tester's own lines (ψωμί, αυγά) off the screen (round 5). */}
        {offers.length > 0 ? <ListBasketCard comparison={basket.offersOnly} items={offers} unpriced={notes.length} /> : null}
        {large ? <View style={{ gap: 4 }}>{footNotes}</View> : null}
      </ScrollView>

      <View style={styles.footer}>
        {offers.length > 0 ? (
          <View style={styles.totalRow}>
            <Text style={styles.totalLabel}>Συνολικό κόστος</Text>
            <Text style={styles.totalValue}>{formatPrice(total)}</Text>
          </View>
        ) : null}
        {large ? null : footNotes}
        {shareNote === 'copied' ? <Text style={styles.footInfo}>Η λίστα αντιγράφηκε. Επικόλλησέ την σε ένα μήνυμα.</Text> : null}
        {shareNote === 'failed' ? <Text style={styles.footNote}>Δεν άνοιξε η κοινοποίηση. Δοκίμασε ξανά.</Text> : null}
        <View style={styles.footActions}>
          <Pressable style={[styles.footBtn, styles.footBtnPrimary]} onPress={share} accessibilityRole="button">
            <Text style={styles.footBtnPrimaryText}>Κοινοποίηση</Text>
          </Pressable>
          {checkedCount > 0 ? (
            <Pressable
              style={styles.footBtn}
              onPress={deleteChecked}
              accessibilityRole="button">
              <Text style={styles.footBtnText}>Διαγραφή επιλεγμένων</Text>
            </Pressable>
          ) : null}
        </View>
      </View>
    </View>
  );
}

// «Γράψε κάτι, π.χ. ψωμί» — a line without a store or price.
function NoteInput() {
  const T = useType();
  const C = T.c;
  const styles = useMemo(() => makeStyles(T), [T]);
  const [text, setText] = useState('');
  const add = () => {
    const line = text.trim();
    if (!line) return;
    void addNote(line).then((added) => showToast({ message: added ? `Μπήκε στη λίστα: ${line}` : `Υπάρχει ήδη στη λίστα: ${line}`, durationMs: 2500 }));
    setText('');
  };
  return (
    <View style={styles.noteInputRow}>
      <TextInput
        value={text}
        onChangeText={setText}
        onSubmitEditing={add}
        placeholder={T.body > 16 ? 'π.χ. ψωμί' : 'Γράψε κάτι, π.χ. ψωμί'}
        placeholderTextColor={C.ink3Text}
        returnKeyType="done"
        blurOnSubmit={false}
        style={styles.noteInput}
        accessibilityLabel="Γράψε κάτι για τη λίστα"
      />
      <Pressable onPress={add} style={styles.noteAdd} accessibilityRole="button" accessibilityLabel="Προσθήκη στη λίστα">
        <Text style={styles.noteAddText}>Προσθήκη</Text>
      </Pressable>
    </View>
  );
}

function NoteRow({ item, first }: { item: ListItem; first: boolean }) {
  const T = useType();
  const styles = useMemo(() => makeStyles(T), [T]);
  // «Διάλεξε προϊόν»: turn «γάλα» into a priced offer (owner 2026-12-09).
  const [picking, setPicking] = useState(false);
  return (
    <View style={[styles.item, first && styles.itemFirst]}>
      <Pressable
        onPress={() => toggleChecked(item.id)}
        accessibilityRole="checkbox"
        accessibilityState={{ checked: item.checked }}
        accessibilityLabel={`Το πήρα: ${item.name}`}
        style={styles.tapBox}>
        <View style={[styles.box, item.checked && styles.boxOn]}>
          {item.checked ? (
            <Svg width={18} height={18} viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth={3} strokeLinecap="round" strokeLinejoin="round">
              <Path d="M5 12.5l4.5 4.5L19 7.5" />
            </Svg>
          ) : null}
        </View>
      </Pressable>
      <View style={styles.itemBody}>
        <Text style={[styles.itemName, item.checked && styles.done]} numberOfLines={3}>{item.name}</Text>
        <View style={styles.priceRow}>
          <Pressable
            onPress={() => setPicking(true)}
            accessibilityRole="button"
            accessibilityLabel={`Διάλεξε προϊόν για «${item.name}»`}
            style={styles.remove}>
            <Text style={styles.noteSearch}>Διάλεξε προϊόν</Text>
          </Pressable>
          <Pressable
            onPress={() => remove(item)}
            accessibilityRole="button"
            accessibilityLabel={`Αφαίρεση: ${item.name}`}
            style={styles.remove}>
            <Text style={styles.removeText}>Αφαίρεση</Text>
          </Pressable>
        </View>
      </View>
      {picking ? <PickProductSheet noteId={item.id} text={item.name} onClose={() => setPicking(false)} /> : null}
    </View>
  );
}

function ItemRow({ item, first, alt }: { item: ListItem; first: boolean; alt?: CheaperElsewhere }) {
  const T = useType();
  const styles = useMemo(() => makeStyles(T), [T]);
  const chains = useChains();
  const altChain = alt ? chains.find((c) => c.id === alt.chain) : undefined;
  const expired = isExpired(item);
  const byKilo = isByKilo(item);
  const shelf = shelfRef(item.id);
  const open = () => {
    if (shelf) router.push({ pathname: '/item/[chain]/[code]', params: shelf });
    else router.push({ pathname: '/offer/[id]', params: { id: item.id } });
  };
  return (
    <View style={[styles.item, first && styles.itemFirst, expired && styles.itemExpired]}>
      <Pressable
        onPress={() => toggleChecked(item.id)}
        accessibilityRole="checkbox"
        accessibilityState={{ checked: item.checked }}
        accessibilityLabel={`Το πήρα: ${item.name}`}
        style={styles.tapBox}>
        <View style={[styles.box, item.checked && styles.boxOn]}>
          {item.checked ? (
            <Svg width={18} height={18} viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth={3} strokeLinecap="round" strokeLinejoin="round">
              <Path d="M5 12.5l4.5 4.5L19 7.5" />
            </Svg>
          ) : null}
        </View>
      </Pressable>

      {/* The photo and the name open the product, as on every other screen (r10). */}
      <Pressable onPress={open} accessible={false}>
        <ProductPhoto uri={item.imageUrl} style={styles.thumb} emptyStyle={styles.noThumb} />
      </Pressable>

      <View style={styles.itemBody}>
        {/* The size stands last («… Οικογενειακή 425g»): with large letters three lines cut it. */}
        <Pressable onPress={open} accessibilityRole="link" accessibilityLabel={`Άνοιξε: ${item.name}`}>
          <Text style={[styles.itemName, item.checked && styles.done]} numberOfLines={5}>
            {item.name}
          </Text>
        </Pressable>
        <View style={styles.priceRow}>
          {expired ? (
            <Text style={styles.expired}>Έληξε</Text>
          ) : (
            <View>
              <Text style={[styles.itemPrice, item.checked && styles.done]}>{formatPrice(item.price * item.quantity)}</Text>
              {/* «3 × 3,98 €»: the line total alone did not say what one costs (round 2). */}
              {byKilo ? (
                <Text style={styles.each}>{item.quantity > 1 ? `${amountOf(item.quantity, true)} × ${formatPrice(item.price)}` : 'για 1 κιλό'}</Text>
              ) : item.quantity > 1 ? <Text style={styles.each}>{item.quantity} × {formatPrice(item.price)}</Text> : null}
            </View>
          )}
          <Pressable
            onPress={() => remove(item)}
            accessibilityRole="button"
            accessibilityLabel={`Αφαίρεση: ${item.name}`}
            style={styles.remove}>
            <Text style={styles.removeText}>Αφαίρεση</Text>
          </Pressable>
        </View>
        {alt && !expired ? (
          // An offer there opens that offer; a regular shelf price opens this
          // item's own page, whose comparison shows it as «Κανονική τιμή».
          <Pressable
            onPress={() => {
              if (alt.kind === 'offer' && alt.offerId) router.push(`/offer/${alt.offerId}`);
              else open();
            }}
            accessibilityRole="link"
            accessibilityLabel={`Πιο φθηνά ${atChain(alt.chain, altChain?.name ?? alt.chain)}: ${formatPrice(alt.price)}, ${formatPrice(alt.savings)} λιγότερα`}
            style={styles.cheaper}>
            <Text style={styles.cheaperText}>
              {/* The full store name: «στο BZ» was cryptic (round 5). */}
              Πιο φθηνά {atChain(alt.chain, altChain?.name ?? alt.chain)}: −{formatPrice(alt.savings)}
            </Text>
          </Pressable>
        ) : null}
        <View style={styles.stepRow}>
          <View style={styles.stepper}>
            {/* The last one goes like «Αφαίρεση»: with a way back. */}
            <StepButton label={`Ένα λιγότερο: ${item.name}`} onPress={() => (item.quantity > 1 ? void changeQuantity(item.id, -1) : remove(item))} minus />
            <Text style={styles.qty} accessibilityLabel={`Ποσότητα: ${amountOf(item.quantity, byKilo)}`}>
              {item.quantity}
            </Text>
            <StepButton label={`Ένα ακόμα: ${item.name}`} onPress={() => void changeQuantity(item.id, 1)} />
          </View>
        </View>
      </View>
    </View>
  );
}

function StepButton({ label, onPress, minus = false }: { label: string; onPress: () => void; minus?: boolean }) {
  const T = useType();
  const C = T.c;
  const styles = useMemo(() => makeStyles(T), [T]);
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label} style={styles.step}>
      <Svg width={18} height={18} viewBox="0 0 24 24" fill="none" stroke={C.ink} strokeWidth={2.5} strokeLinecap="round">
        <Path d={minus ? 'M5 12h14' : 'M5 12h14M12 5v14'} />
      </Svg>
    </Pressable>
  );
}

// Hearts saved on the phone before 2026-12-03 (no alert behind them): kept
// under the followed products until removed.
function LegacyFavourites() {
  const T = useType();
  const C = T.c;
  const styles = useMemo(() => makeStyles(T), [T]);
  const { favourites } = useFavourites();
  const chains = useChains();

  if (favourites.length === 0) return null;

  return (
    <View>
      <Text style={styles.multi}>Παλιότερα αγαπημένα. Άνοιξέ τα και πάτησε την καρδιά για να σε ειδοποιούμε.</Text>
      {favourites.map((f) => (
        <View key={f.key} style={styles.favRow}>
          {/* Opens a search, not the saved offer: the offer seen when saving may
              have ended, the search shows what is on offer today in every chain. */}
          <Pressable
            style={styles.favMain}
            onPress={() => router.navigate({ pathname: '/search', params: { q: f.name, t: String(Date.now()) } })}
            accessibilityRole="button"
            accessibilityLabel={`Αναζήτηση: ${f.name}`}>
            <Text style={styles.itemName} numberOfLines={3}>
              {f.name}
            </Text>
            {f.chain ? <Text style={styles.favChain}>{chains.find((c) => c.id === f.chain)?.name ?? f.chain}</Text> : null}
          </Pressable>
          <Pressable
            onPress={() => removeFavourite(f.key)}
            accessibilityRole="button"
            accessibilityLabel={`Αφαίρεση από τα αγαπημένα: ${f.name}`}
            style={styles.favRemove}>
            <Svg width={26} height={26} viewBox="0 0 24 24" fill={C.accent} stroke={C.accent} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
              <Path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1-1.1a5.5 5.5 0 0 0-7.8 7.8l1 1.1L12 21.2l7.8-7.7 1-1.1a5.5 5.5 0 0 0 0-7.8z" />
            </Svg>
          </Pressable>
        </View>
      ))}
    </View>
  );
}

const makeStyles = (T: TypeScale, C: Palette = T.c) =>
  StyleSheet.create({
    emptyContent: { flexGrow: 1, justifyContent: 'center', padding: Space[6], gap: Space[3] },
    cheapest: { flexDirection: 'row', alignItems: 'flex-start', gap: Space[2], marginBottom: Space[3] },
    cheapestText: { ...T.text.body, color: C.ink, flex: 1 },
    // Centred on the FIRST line of text (the line wraps at large text sizes).
    cheapestDot: { marginTop: Math.max(0, ((T.text.body.lineHeight ?? 22) - 12) / 2) },
    cheapestChain: { fontFamily: Fonts.sans900 },
    noteInputRow: { flexDirection: 'row', gap: Space[2], marginBottom: Space[4] },
    noteInput: {
      flex: 1, minWidth: 0, minHeight: 52, paddingHorizontal: Space[3], ...T.text.body, color: C.ink,
      borderWidth: 2, borderColor: C.line2, borderRadius: Radius.md, backgroundColor: C.surface,
    },
    noteAdd: { minHeight: 52, paddingHorizontal: Space[4], justifyContent: 'center', borderRadius: Radius.md, backgroundColor: C.brand },
    noteAddText: { ...T.text.button, color: '#fff' },
    noteSearch: { ...T.text.bodyStrong, color: C.brandText },
    screen: { flex: 1, backgroundColor: C.bg },
    flex: { flex: 1 },
    h1: { ...T.text.hero, color: C.ink, paddingHorizontal: Space[4], paddingTop: Space[4], marginBottom: Space[3] },
    titleRow: { flexDirection: 'row', alignItems: 'flex-start', paddingRight: Space[2] },
    gear: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center', marginTop: Space[3] },
    segment: {
      flexDirection: 'row',
      marginHorizontal: Space[4],
      marginBottom: Space[3],
      backgroundColor: C.bgSoft,
      borderRadius: Radius.pill,
      padding: 4,
    },
    segBtn: { flex: 1, minHeight: 48, alignItems: 'center', justifyContent: 'center', borderRadius: Radius.pill, paddingHorizontal: Space[2] },
    segBtnOn: { backgroundColor: C.surface, borderWidth: 1, borderColor: C.line },
    segText: { ...T.text.chip, fontFamily: Fonts.sans600, color: C.ink2, textAlign: 'center' },
    segTextOn: { fontFamily: Fonts.sans700, color: C.brandText },
    content: { padding: Space[4], paddingBottom: Space[6] },
    center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: Space[6] },
    emptyTitle: { ...T.text.h2, color: C.ink, textAlign: 'center' },
    emptyText: { ...T.text.body, color: C.ink2, textAlign: 'center', marginTop: Space[2] },
    primary: { marginTop: Space[5], minHeight: 52, justifyContent: 'center', alignItems: 'center', backgroundColor: C.brand, borderRadius: Radius.pill, paddingHorizontal: Space[6] },
    primaryText: { ...T.text.button, color: '#fff' },
    multi: { ...T.text.secondary, color: C.ink3Text, marginBottom: Space[3] },
    group: { marginBottom: Space[4] },
    groupHead: { flexDirection: 'row', alignItems: 'center', gap: Space[2], paddingHorizontal: Space[1], paddingBottom: Space[2] },
    groupDot: { width: 12, height: 12, borderRadius: 6 },
    groupName: { ...T.text.title, fontFamily: Fonts.sans900, flex: 1 },
    groupTotal: { ...T.text.title, fontFamily: Fonts.sans900, color: C.ink, letterSpacing: -0.5, fontVariant: ['tabular-nums'] },
    groupCard: { backgroundColor: C.surface, borderRadius: Radius.md, borderWidth: 1, borderColor: C.line, borderTopWidth: 3, overflow: 'hidden' },
    item: { flexDirection: 'row', alignItems: 'flex-start', padding: Space[3], gap: Space[2], borderTopWidth: 1, borderTopColor: C.line },
    itemFirst: { borderTopWidth: 0 },
    itemExpired: { opacity: 0.5 },
    tapBox: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
    box: { width: 28, height: 28, borderRadius: 14, borderWidth: 2, borderColor: C.line2, alignItems: 'center', justifyContent: 'center', backgroundColor: C.surface },
    boxOn: { backgroundColor: C.brand, borderColor: C.brand },
    thumb: { width: 64, height: 64, marginTop: 2, borderRadius: Radius.sm, backgroundColor: C.imageBg },
    noThumb: { backgroundColor: C.bgSoft },
    itemBody: { flex: 1, minWidth: 0 },
    itemName: { ...T.text.title, color: C.ink },
    done: { textDecorationLine: 'line-through', color: C.ink3Text },
    itemPrice: { ...T.text.bodyStrong, fontFamily: Fonts.sans900, color: C.ink, letterSpacing: -0.5, fontVariant: ['tabular-nums'] },
    each: { ...T.text.caption, color: C.ink3Text, fontVariant: ['tabular-nums'] },
    expired: { ...T.text.bodyStrong, fontFamily: Fonts.sans900, color: C.accentText },
    // Wraps: in large text «Αφαίρεση» ran off the screen (tester 2026-12-22).
    priceRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', marginTop: 2 },
    stepRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', marginTop: Space[1] },
    stepper: { flexDirection: 'row', alignItems: 'center', height: 48, borderRadius: 24, backgroundColor: C.bgSoft, borderWidth: 1, borderColor: C.line },
    step: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
    qty: { ...T.text.bodyStrong, fontFamily: Fonts.sans900, minWidth: 28, textAlign: 'center', color: C.ink },
    remove: { minHeight: 48, justifyContent: 'center', paddingLeft: Space[2] },
    removeText: { ...T.text.bodyStrong, color: C.accentText },
    footer: { backgroundColor: C.surface, borderTopWidth: 1, borderTopColor: C.line, padding: Space[4] },
    totalRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
    totalLabel: { ...T.text.body, color: C.ink2 },
    totalNote: { ...T.text.secondary, color: C.ink3Text, marginTop: 2 },
    totalValue: { ...T.text.price, color: C.ink, letterSpacing: -0.5, fontVariant: ['tabular-nums'] },
    footNote: { ...T.text.body, color: C.accentText, marginTop: Space[2] },
    // Good news, not an error: same size as footNote, ink colour.
    footInfo: { ...T.text.body, color: C.ink2, marginTop: Space[2] },
    // A text link, not a pill: the column beside the photo is ~200 dp wide and
    // a bordered pill wrapped mid-phrase there.
    cheaper: { alignSelf: 'flex-start', minHeight: 44, justifyContent: 'center' },
    cheaperText: { ...T.text.secondary, fontFamily: Fonts.sans700, color: C.brandText, textDecorationLine: 'underline' },
    footActions: { flexDirection: 'row', gap: Space[3], marginTop: Space[3] },
    footBtn: { flex: 1, minHeight: 52, alignItems: 'center', justifyContent: 'center', borderRadius: Radius.pill, borderWidth: 2, borderColor: C.brandText, backgroundColor: C.surface, paddingHorizontal: Space[3] },
    footBtnPrimary: { backgroundColor: C.brand, borderColor: C.brand },
    footBtnPrimaryText: { ...T.text.button, color: '#fff', textAlign: 'center' },
    footBtnText: { ...T.text.button, color: C.brandText, textAlign: 'center' },
    favRow: { flexDirection: 'row', alignItems: 'center', backgroundColor: C.surface, borderRadius: Radius.md, borderWidth: 1, borderColor: C.line, marginBottom: Space[3] },
    favMain: { flex: 1, minHeight: 56, justifyContent: 'center', padding: Space[3] },
    favChain: { ...T.text.secondary, color: C.ink3Text, marginTop: 2 },
    favRemove: { width: 56, height: 56, alignItems: 'center', justifyContent: 'center' },
  });
