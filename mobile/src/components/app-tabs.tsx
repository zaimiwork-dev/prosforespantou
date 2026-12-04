// The four tabs (owner decision 2026-10-20): Αρχική / Προσφορές / Αναζήτηση /
// Λίστα. Native tab bar on both platforms; icons are the systems' own line
// glyphs (Material Symbols / SF Symbols) — no emoji in the product UI.
import { NativeTabs } from 'expo-router/native-tabs';
import { Fonts, useColors } from '@/constants/theme';
import { useShoppingList } from '@/lib/shopping-list';
import { useSettings } from '@/lib/settings';

export default function AppTabs() {
  const C = useColors();
  const count = useShoppingList().items.length;
  const large = useSettings().textSize === 'large';
  return (
    <NativeTabs
      backgroundColor={C.surface}
      tintColor={C.brandText}
      // bgSoft pill behind the active icon, red count badge on Λίστα (DESIGN.md «Tab bar»).
      indicatorColor={C.bgSoft}
      // Android shows only the selected tab's label once there are four tabs
      // ('auto'); our shoppers should not have to guess what an icon means.
      labelVisibilityMode="labeled"
      // The phone's Back goes to the tab you were on before, not straight out of
      // the app (persona test r2, owner list 12-03).
      backBehavior="history"
      badgeBackgroundColor={C.accent}
      badgeTextColor="#fff"
      // Tab labels follow «Μεγάλα γράμματα» (round 4: they stayed at 13).
      labelStyle={{ color: C.ink2, fontFamily: Fonts.sans600, fontSize: large ? 15 : 13 }}>
      <NativeTabs.Trigger name="index">
        <NativeTabs.Trigger.Label>Αρχική</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf={{ default: 'house', selected: 'house.fill' }} md="home" />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="deals">
        <NativeTabs.Trigger.Label>Προσφορές</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf={{ default: 'tag', selected: 'tag.fill' }} md="local_offer" />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="search">
        <NativeTabs.Trigger.Label>Αναζήτηση</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf="magnifyingglass" md="search" />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="list">
        <NativeTabs.Trigger.Label>Λίστα</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf={{ default: 'checklist', selected: 'checklist' }} md="checklist" />
        {/* No element at all for an empty list: a Badge with text is drawn even
            when `hidden` is set (the text wins), so Android showed a red «0». */}
        {count > 0 ? <NativeTabs.Trigger.Badge>{count > 99 ? '99+' : String(count)}</NativeTabs.Trigger.Badge> : null}
      </NativeTabs.Trigger>
    </NativeTabs>
  );
}
