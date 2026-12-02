// «Στείλε σε φίλο» on the offer page's header (persona test 2026-12-02: a
// student wanted to send a deal to her flatmates and found no way). The text
// carries the price, the store and the link; when the phone has no share sheet
// the text is copied instead.
import { Pressable, Share } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import Svg, { Path } from 'react-native-svg';
import { atChain } from '@shared/list-basket';
import { formatPrice } from '@/lib/format';
import { tap } from '@/lib/haptics';
import { showToast } from '@/components/ui/toast';
import { useType } from '@/constants/theme';

const SITE_ORIGIN = 'https://prosforespantou.gr';

export function ShareOfferButton({ id, name, price, chain, chainName }: { id: string; name: string; price: number; chain: string | null; chainName?: string }) {
  const T = useType();
  const share = async () => {
    tap();
    const where = chain ? ` ${atChain(chain, chainName ?? chain)}` : '';
    const message = `${name}: ${formatPrice(price)}${where}\n${SITE_ORIGIN}/offer/${id}`;
    try {
      await Share.share({ message });
    } catch {
      try {
        await Clipboard.setStringAsync(message);
        showToast({ message: 'Αντιγράφηκε. Επικόλλησέ το σε ένα μήνυμα.' });
      } catch {
        showToast({ message: 'Δεν άνοιξε η κοινοποίηση.' });
      }
    }
  };
  return (
    <Pressable onPress={share} hitSlop={10} accessibilityRole="button" accessibilityLabel="Στείλε την προσφορά σε φίλο" style={{ padding: 6 }}>
      <Svg width={24} height={24} viewBox="0 0 24 24" fill="none" stroke={T.c.brandText} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
        <Path d="M4 12v7a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-7" />
        <Path d="M16 6l-4-4-4 4" />
        <Path d="M12 2v13" />
      </Svg>
    </Pressable>
  );
}
