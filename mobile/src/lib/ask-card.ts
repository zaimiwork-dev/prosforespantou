// When Αρχική shows the one-time «help us» card (owner decision 2026-12-13):
// the shopper has not accepted, has had the app for at least 3 days, and the
// card was never answered — or was declined at least 180 days ago. Answering
// «Ναι» sets consent (so the card is gone for good); answering «Όχι» stores
// declinedAt. Declining the onboarding switch does NOT count as an answer to
// this card (that is how most shoppers will arrive here).
import type { Consent } from './settings';

const DAY = 24 * 60 * 60 * 1000;
export const ASK_AFTER_DAYS = 3;
export const ASK_AGAIN_DAYS = 180;

export type AskState = {
  consent: Consent;
  firstSeenAt: number | null;
  askedAt: number | null;
  declinedAt: number | null;
};

export function shouldShowAskCard(s: AskState, now: number): boolean {
  if (s.consent === 'accepted') return false;
  if (s.firstSeenAt == null || now - s.firstSeenAt < ASK_AFTER_DAYS * DAY) return false;
  if (s.askedAt == null) return true;
  return s.declinedAt != null && now - s.declinedAt >= ASK_AGAIN_DAYS * DAY;
}

// The plain statement of what accepting means, shared by the onboarding
// switch, the card and Ρυθμίσεις so the three never drift apart. What is
// collected and why must match /aporrito (the lead writes that text).
export const STATS_TITLE = 'Βοήθησέ μας να γίνουμε καλύτεροι';
export const STATS_BENEFIT =
  'Μετράμε ποια κουμπιά πατιούνται, ποιες σελίδες ανοίγουν και τι συσκευή χρησιμοποιείς, για να βελτιώνουμε την εφαρμογή και τη σειρά των προσφορών. Χωρίς όνομα, email ή τοποθεσία.';
