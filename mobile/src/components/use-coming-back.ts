// Coming back to the offers: the tab gets the focus, or the app returns from the
// background. Android keeps both alive for days.
import { useCallback, useEffect, useRef, useSyncExternalStore } from 'react';
import { AppState } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { makeToday } from './offers-age';

/** Runs the newest `back` each time the shopper comes back to this screen. */
export function useComingBack(back: () => void) {
  const newest = useRef(back);
  useEffect(() => {
    newest.current = back;
  });
  useFocusEffect(
    useCallback(() => {
      newest.current();
      const sub = AppState.addEventListener('change', (s) => {
        if (s === 'active') newest.current();
      });
      return () => sub.remove();
    }, []),
  );
}

const today = makeToday(() => Date.now());
const cards = new Set<() => void>();
// One listener for all the cards on screen.
AppState.addEventListener('change', (s) => {
  if (s === 'active') cards.forEach((l) => l());
});
const subscribe = (l: () => void) => {
  cards.add(l);
  return () => {
    cards.delete(l);
  };
};

/** A moment of today, for «Λήγει αύριο»: draws again only when the day has changed. */
export const useToday = (): number => useSyncExternalStore(subscribe, today, today);
