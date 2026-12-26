'use client';

import { useEffect, useRef } from 'react';

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/** Where Tab goes at the edge of a panel: round to its other end; null = the browser decides. */
export function wrapTab(items, active, back) {
  if (items.length === 0) return null;
  const at = items.indexOf(active);
  if (back) return at <= 0 ? items[items.length - 1] : null;
  return at === items.length - 1 ? items[0] : null;
}

// An open panel takes the keyboard and the screen reader with it, keeps Tab
// inside, and gives the place back when it closes: focus stayed on the card
// under it, and Tab walked through a page nobody could see. Put the ref on the
// panel, with tabIndex={-1}.
export function useDialogFocus(isOpen) {
  const ref = useRef(null);
  useEffect(() => {
    if (!isOpen) return undefined;
    const before = document.activeElement;
    if (!ref.current?.contains(before)) ref.current?.focus({ preventScroll: true });
    const onKey = (e) => {
      const panel = ref.current;
      // With one panel over another, only the one that holds the focus answers.
      if (e.key !== 'Tab' || !panel?.contains(document.activeElement)) return;
      const next = wrapTab([...panel.querySelectorAll(FOCUSABLE)], document.activeElement, e.shiftKey);
      if (next) { e.preventDefault(); next.focus(); }
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      if (before?.isConnected) before.focus({ preventScroll: true });
    };
  }, [isOpen]);
  return ref;
}
