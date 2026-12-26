import prisma from '@/lib/prisma';
import Link from 'next/link';
import { leaveNewsletter, unsubscribe } from '@/actions/subscribe';
import { mailToken } from '@/lib/mail-token';

const page = { padding: '64px 16px', maxWidth: 520, margin: '0 auto', textAlign: 'center' as const, fontFamily: 'sans-serif' };
const homeLink = { background: '#eee', color: '#1c1e24', padding: '12px 24px', borderRadius: 12, textDecoration: 'none', fontWeight: 700 };
const button = { background: '#e63946', color: '#fff', padding: '14px 28px', borderRadius: 12, border: 'none', fontWeight: 800, fontSize: 15, cursor: 'pointer' };

// list=newsletter: the link in the daily offers email — leaves that email only
// (product alerts keep coming). Without it: no email from us at all.
export default async function UnsubscribePage({ searchParams }: { searchParams: Promise<{ token?: string; done?: string; list?: string }> }) {
  const { token: given, done, list } = await searchParams;
  if (!given) return <div style={{ padding: 40, textAlign: 'center' }}>Λείπει το διακριτικό</div>;
  const newsletterOnly = list === 'newsletter';

  if (done === '1') {
    return (
      <div style={page}>
        <h1 style={{ fontSize: 28, marginBottom: 16 }}>Έγινε</h1>
        <p style={{ color: '#4b5563', marginBottom: 32, lineHeight: 1.5 }}>
          {newsletterOnly
            ? 'Δεν θα λαμβάνεις άλλο το ημερήσιο email με τις προσφορές. Οι ειδοποιήσεις για προϊόντα που παρακολουθείς συνεχίζουν κανονικά.'
            : 'Δεν θα λάβεις ξανά email από εμάς.'}
        </p>
        <Link href="/" style={homeLink}>Επιστροφή στην αρχική</Link>
      </div>
    );
  }

  const token = mailToken(given);
  const sub = token && await prisma.subscriber.findUnique({ where: { unsubToken: token } });
  if (!sub) return <div style={{ padding: 40, textAlign: 'center' }}>Μη έγκυρο διακριτικό</div>;

  return (
    <div style={page}>
      <h1 style={{ fontSize: 28, marginBottom: 16 }}>{newsletterOnly ? 'Διακοπή ημερήσιου email' : 'Διαγραφή από τη λίστα'}</h1>
      <p style={{ color: '#4b5563', marginBottom: 32, lineHeight: 1.5 }}>
        {newsletterOnly
          ? <>Να σταματήσει το ημερήσιο email με τις προσφορές στο <b>{sub.email}</b>;</>
          : <>Σίγουρα θέλεις να διαγραφεί το <b>{sub.email}</b>; Δεν θα λαμβάνεις κανένα email, ούτε ειδοποιήσεις για προϊόντα.</>}
      </p>
      <form action={newsletterOnly ? leaveNewsletter : unsubscribe}>
        <input type="hidden" name="token" value={token} />
        <button type="submit" style={button}>{newsletterOnly ? 'Ναι, να σταματήσει' : 'Ναι, διαγραφή'}</button>
      </form>
    </div>
  );
}
