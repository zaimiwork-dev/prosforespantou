'use client';

import { useEffect } from 'react';

// The phone's Back button closes an open panel (the shopping list) instead of
// changing the page underneath it (site test 2026-12-22). Opening adds one
// history entry for the same address; Back removes it and closes the panel,
// closing by hand removes it too. The component must stay mounted while closed
// (see ProductSheet for why).
export function useBackToClose(isOpen, onClose, key) {
  useEffect(() => {
    if (!isOpen) return undefined;
    // Next keeps its own fields in history.state, and an offer sheet under the
    // panel keeps its mark: both travel along.
    window.history.pushState({ ...window.history.state, panel: key }, '');
    const onPop = () => { if (window.history.state?.panel !== key) onClose(); };
    window.addEventListener('popstate', onPop);
    return () => {
      window.removeEventListener('popstate', onPop);
      if (window.history.state?.panel === key) window.history.back();
    };
  }, [isOpen]); // eslint-disable-line react-hooks/exhaustive-deps
}

/** Before a link inside the panel leaves the page: keep the entry, drop the mark. */
export function leavePanel() {
  window.history.replaceState({ ...window.history.state, panel: undefined }, '');
}
