// Invisible: how long a product page was really looked at, taught to the «Για
// σένα» taste profile when the shopper leaves it (lib/taste: under 3 s is a
// mis-tap and counts for nothing). The clock stops while the app is in the
// background, so a phone put in a pocket does not read as interest.
import { useCallback, useEffect, useRef } from 'react';
import { AppState } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { noteDwell, type TasteTarget } from '@/lib/taste';

export function TasteDwell({ target }: { target: TasteTarget }) {
  const latest = useRef(target);
  useEffect(() => {
    latest.current = target;
  });
  useFocusEffect(
    useCallback(() => {
      let started: number | null = Date.now();
      let total = 0;
      const stop = () => {
        if (started != null) total += Date.now() - started;
        started = null;
      };
      const sub = AppState.addEventListener('change', (state) => {
        if (state === 'active') started ??= Date.now();
        else stop();
      });
      return () => {
        sub.remove();
        stop();
        noteDwell(latest.current, total);
      };
    }, []),
  );
  return null;
}
