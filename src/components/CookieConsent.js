'use client';
// The cookie message (opt-in): nothing that follows a visitor is recorded before a yes
// (lib/consent, lib/track). Owner, 2027-01-01: small, in the app's words, and only after
// somebody has seen an offer, not the moment they arrive.
//
// Always true, whatever it looks like:
//  - Yes and no stand side by side, the same size, one tap each. Regulators treat a «no» that is
//    harder to reach as no consent at all, and then everything built on the yes is lost.
//  - Λεπτομέρειες names every kind of thing a yes lets us take; /cookies and /aporrito say the
//    same in full. Change the three together.
//  - The footer's «Ρυθμίσεις cookies» opens it again ('open-consent'), to change one's mind.
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { usePathname } from 'next/navigation';
import { getConsent, setConsent, onConsentChange } from '@/lib/consent';
import { askWhen } from '@/lib/ask-moment';
import { ANON_ANALYTICS_ENABLED, VISIT_ID_ENABLED } from '@/lib/analytics-mode';
import { trackConsentChoice } from '@/lib/track';
import { forgetVisitId } from '@/lib/visit-id';

export const OPEN_CONSENT_EVENT = 'open-consent';

// The server answers `undefined`: the message is never in the first HTML, so somebody
// who has answered does not see it flash.
const subscribe = (cb) => onConsentChange(cb);

/** True once the visitor has seen an offer (lib/ask-moment). Kept in page memory only. */
function useMayAsk() {
  const pathname = usePathname();
  const [may, setMay] = useState(false);
  const seen = useRef({ pages: [], offer: false });
  useEffect(() => {
    const s = seen.current;
    if (s.pages.at(-1) !== pathname) s.pages.push(pathname);
    const wait = askWhen({ pathname, pages: s.pages.length, offerSeen: s.offer, inSheet: Boolean(window.history.state?.offerSheet) });
    if (wait.offer) s.offer = true;
    if (wait.ms === null) return;
    const t = setTimeout(() => setMay(true), wait.ms);
    return () => clearTimeout(t);
  }, [pathname]);
  return may;
}

export function CookieConsent() {
  const consent = useSyncExternalStore(subscribe, getConsent, () => undefined);
  const mayAsk = useMayAsk();
  const [reopened, setReopened] = useState(false);
  const [details, setDetails] = useState(false);

  useEffect(() => {
    const reopen = () => setReopened(true);
    window.addEventListener(OPEN_CONSENT_EVENT, reopen);
    return () => window.removeEventListener(OPEN_CONSENT_EVENT, reopen);
  }, []);

  const asking = consent === null && mayAsk;
  useEffect(() => {
    if (asking) trackConsentChoice('shown');
  }, [asking]);

  if (!asking && !reopened) return null;

  const choose = (value) => {
    setReopened(false);
    setDetails(false);
    // Before the choice lands, so it goes without any id: a count of answers, not who gave them.
    trackConsentChoice(value, reopened ? 'footer' : 'message');
    forgetVisitId();
    setConsent(value);
  };

  return (
    <div className="ck" role="dialog" aria-labelledby="ck-title">
      <div className="ck-title" id="ck-title">Βοήθησέ μας να γίνουμε καλύτεροι</div>
      <p className="ck-text">
        Με cookies βλέπουμε πώς χρησιμοποιείς τη σελίδα, για να βάζουμε πρώτες τις προσφορές που
        αρέσουν. Χωρίς όνομα ή email.{' '}
        {!details && (
          <button type="button" className="ck-link" onClick={() => setDetails(true)}>Λεπτομέρειες</button>
        )}
      </p>
      {details && (
        <div className="ck-details">
          <div className="ck-group"><span>Απαραίτητα</span><span>Πάντα</span></div>
          <p>Για να θυμάται ο browser τη λίστα, τις ρυθμίσεις και την απάντησή σου.</p>
          <div className="ck-group"><span>Στατιστικά</span><span>Μόνο με «Ναι»</span></div>
          <ul>
            <li>Τι ανοίγεις και τι ψάχνεις</li>
            <li>Η λίστα και τα αγαπημένα σου</li>
            <li>Καταστήματα και κατηγορίες που διάλεξες</li>
            <li>Συσκευή, οθόνη, browser, γλώσσα</li>
            <li>Η πόλη ή η περιοχή σου, περίπου</li>
            <li>Από ποια σελίδα ή διαφήμιση ήρθες</li>
          </ul>
          <p>Με έναν τυχαίο κωδικό στον browser σου. Δεν τα πουλάμε.</p>
          {ANON_ANALYTICS_ENABLED && (
            <p>
              Με «Όχι» μετράμε μόνο ανώνυμα τι ανοίγει, τι πατιέται και τι αναζητείται
              {VISIT_ID_ENABLED ? ', με έναν κωδικό που σβήνει μόλις κλείσεις την καρτέλα.' : '.'}
            </p>
          )}
          <p>Αλλάζεις γνώμη από το κάτω μέρος κάθε σελίδας. <a href="/cookies">Πολιτική cookies</a></p>
        </div>
      )}
      {reopened && consent && (
        <p className="ck-now">Έχεις απαντήσει: <strong>{consent === 'accepted' ? 'Ναι' : 'Όχι'}</strong></p>
      )}
      <div className="ck-answers">
        <button type="button" className="ck-no" onClick={() => choose('rejected')}>Όχι, ευχαριστώ</button>
        <button type="button" className="ck-yes" onClick={() => choose('accepted')}>Ναι, βοηθάω</button>
      </div>
    </div>
  );
}
