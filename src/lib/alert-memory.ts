// «Να με θυμάστε» for the website's alerts: who clicked the link of our email in this browser owns
// the address, so the next «Ειδοποίησέ με» here needs neither the address nor another email.
// Only the browser of the click, never the one that typed the address: anybody can type any address.
// Kept only after a yes (/subscribe/confirm), for half a year, and declared in /cookies.
import { cookies } from 'next/headers';
import prisma from '@/lib/prisma';
import { ADDRESS_COOKIE, PROOF_COOKIE, shortAddress } from '@/lib/alert-address';
import { mailToken } from '@/lib/mail-token';

const HALF_A_YEAR = 182 * 86_400;

export async function rememberForAlerts(person: { email: string; confirmToken: string }): Promise<void> {
  const jar = await cookies();
  const how = { path: '/', maxAge: HALF_A_YEAR, sameSite: 'lax' as const, secure: process.env.NODE_ENV === 'production' };
  jar.set(PROOF_COOKIE, person.confirmToken, { ...how, httpOnly: true });
  jar.set(ADDRESS_COOKIE, shortAddress(person.email), how);
}

export async function forgetForAlerts(): Promise<void> {
  const jar = await cookies();
  for (const name of [PROOF_COOKIE, ADDRESS_COOKIE]) if (jar.has(name)) jar.delete(name);
}

/** The person this browser remembers; null also when they have left our emails since. */
export async function rememberedPerson(): Promise<{ id: string } | null> {
  const token = mailToken((await cookies()).get(PROOF_COOKIE)?.value);
  if (!token) return null;
  const person = await prisma.subscriber.findUnique({
    where: { confirmToken: token }, select: { id: true, confirmedAt: true, unsubscribedAt: true },
  });
  return person?.confirmedAt && !person.unsubscribedAt ? { id: person.id } : null;
}
