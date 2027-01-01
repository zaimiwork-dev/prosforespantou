// Root: a stack with the four tabs at the bottom of it, so screens such as
// the product page open OVER the tabs with a back arrow (and the Android
// back gesture) instead of replacing a tab.
import { useEffect, useMemo } from 'react';
import { DarkTheme, DefaultTheme, Stack, ThemeProvider } from 'expo-router';
import * as SystemUI from 'expo-system-ui';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useFonts } from 'expo-font';
import { Commissioner_400Regular, Commissioner_500Medium, Commissioner_600SemiBold, Commissioner_700Bold, Commissioner_900Black } from '@expo-google-fonts/commissioner';
import { useType } from '@/constants/theme';
import { ToastHost } from '@/components/ui/toast';
import { NotificationRouter } from '@/components/notification-router';
import { AnalyticsRoot } from '@/components/analytics-root';
import { useSettings, useSettingsLoaded } from '@/lib/settings';

SplashScreen.preventAutoHideAsync();


export default function RootLayout() {
  const settingsLoaded = useSettingsLoaded();
  // Family keys must match Fonts in constants/theme.ts.
  const [fontsLoaded, fontError] = useFonts({
    Commissioner_400Regular, Commissioner_500Medium, Commissioner_600SemiBold, Commissioner_700Bold, Commissioner_900Black,
  });
  // A font failure must not leave the shopper on a splash forever: fall back to system text.
  const loaded = settingsLoaded && (fontsLoaded || !!fontError);
  const { onboarded } = useSettings();
  // Light or dark (the phone's setting, or the shopper's choice in Ρυθμίσεις).
  const T = useType();
  const C = T.c;
  const theme = useMemo(() => {
    const base = T.dark ? DarkTheme : DefaultTheme;
    return { ...base, colors: { ...base.colors, primary: C.brandText, background: C.bg, card: C.surface, text: C.ink, border: C.line } };
  }, [T, C]);
  // The window behind the screens: without this Android shows a white flash
  // between screens in dark mode.
  useEffect(() => {
    SystemUI.setBackgroundColorAsync(C.bg).catch(() => {});
  }, [C]);
  // Keep the splash up until storage is read, so a returning shopper never
  // sees the onboarding flash by.
  useEffect(() => {
    if (loaded) SplashScreen.hideAsync();
  }, [loaded]);
  if (!loaded) return null;
  return (
    <ThemeProvider value={theme}>
      <StatusBar style={T.dark ? 'light' : 'dark'} />
      {/* Screen titles follow «Μεγάλα γράμματα» too (round 4: «Ρυθμίσεις» stayed small). */}
      <Stack screenOptions={{ headerTintColor: C.brandText, headerBackButtonDisplayMode: 'minimal', headerBackTitle: 'Πίσω', headerTitleStyle: { fontFamily: T.text.title.fontFamily, fontSize: T.text.title.fontSize } }}>
        {/* First launch: only the onboarding is reachable; finishing it flips
            the guards and the router lands on the tabs. */}
        <Stack.Protected guard={!onboarded}>
          <Stack.Screen name="onboarding" options={{ headerShown: false, gestureEnabled: false }} />
        </Stack.Protected>
        <Stack.Protected guard={onboarded}>
          <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
          <Stack.Screen name="offer/[id]" options={{ title: 'Προσφορά' }} />
          <Stack.Screen name="item/[chain]/[code]" options={{ title: 'Προϊόν' }} />
          <Stack.Screen name="products" options={{ title: 'Όλα τα προϊόντα' }} />
          <Stack.Screen name="browse" options={{ title: 'Όλα τα προϊόντα' }} />
          <Stack.Screen name="aisle" options={{ title: 'Προσφορές' }} />
          <Stack.Screen name="essentials" options={{ title: 'Τα βασικά της εβδομάδας' }} />
          <Stack.Screen name="popular" options={{ title: 'Τα πιο δημοφιλή' }} />
          <Stack.Screen name="for-you" options={{ title: 'Για σένα' }} />
          <Stack.Screen name="scan" options={{ title: 'Σκανάρισμα', headerShown: false }} />
          <Stack.Screen name="settings" options={{ title: 'Ρυθμίσεις' }} />
          <Stack.Screen name="my-stores" options={{ title: 'Τα καταστήματά μου' }} />
        </Stack.Protected>
      </Stack>
      {/* Tapping a «Ειδοποίησέ με» notification opens its offer. */}
      {onboarded ? <NotificationRouter /> : null}
      {/* Screen views, the anonymous-statistics switch, the install profile. */}
      <AnalyticsRoot />
      {/* Last child: draws above every screen and the tab bar. */}
      <ToastHost />
    </ThemeProvider>
  );
}
