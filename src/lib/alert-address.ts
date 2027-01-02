// What the page itself may know about a remembered email («Ειδοποίησέ με»): a shortened address,
// enough for its owner to recognise, not enough to read on somebody else's computer. The proof
// sits in a second cookie that no script can read (lib/alert-memory).
export const PROOF_COOKIE = 'pp-alerts';
export const ADDRESS_COOKIE = 'pp-alerts-to';

/** maria.p@example.gr → mar…@example.gr */
export function shortAddress(email: string): string {
  const at = email.lastIndexOf('@');
  return `${email.slice(0, Math.max(1, Math.min(3, Math.floor(at / 2))))}…${email.slice(at)}`;
}

/** From document.cookie; null when this browser remembers nobody. */
export function rememberedAddress(cookieText: string): string | null {
  const found = cookieText.split('; ').find((c) => c.startsWith(`${ADDRESS_COOKIE}=`));
  try {
    return found ? decodeURIComponent(found.slice(ADDRESS_COOKIE.length + 1)) || null : null;
  } catch {
    return null;
  }
}
