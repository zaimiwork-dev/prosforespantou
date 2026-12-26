import prisma from '@/lib/prisma';
import Link from 'next/link';
import { confirmSubscription } from '@/actions/subscribe';
import { mailToken } from '@/lib/mail-token';

const page = { padding: '64px 16px', maxWidth: 520, margin: '0 auto', textAlign: 'center' as const, fontFamily: 'sans-serif' };

// list=newsletter: the click is the yes to the daily offers email; without it,
// to product alerts only — see actions/subscribe.
export default async function ConfirmPage({ searchParams }: { searchParams: Promise<{ token?: string; done?: string; list?: string }> }) {
  const { token: given, done, list } = await searchParams;
  if (!given) return <div style={{ padding: 40, textAlign: 'center' }}>Λείπει το διακριτικό</div>;

  const token = mailToken(given);
  const sub = token && await prisma.subscriber.findUnique({ where: { confirmToken: token } });
  if (!sub) return <div style={{ padding: 40, textAlign: 'center' }}>Μη έγκυρο ή ληγμένο διακριτικό</div>;

  if (done === '1') {
    return (
      <div style={page}>
        <h1 style={{ fontSize: 28, marginBottom: 16 }}>Ευχαριστούμε!</h1>
        <p style={{ color: '#4b5563', marginBottom: 32, lineHeight: 1.5 }}>
          {sub.newsletter
            ? 'Το email σου επιβεβαιώθηκε. Κάθε πρωί θα λαμβάνεις τις καλύτερες προσφορές της ημέρας.'
            : 'Το email σου επιβεβαιώθηκε. Θα σου γράψουμε μόλις το προϊόν που παρακολουθείς μπει σε προσφορά.'}
        </p>
        <Link href="/" style={{ background: '#009de0', color: '#fff', padding: '12px 24px', borderRadius: 12, textDecoration: 'none', fontWeight: 700 }}>Επιστροφή στην αρχική</Link>
      </div>
    );
  }

  return (
    <div style={page}>
      <h1 style={{ fontSize: 28, marginBottom: 16 }}>Επιβεβαίωση εγγραφής</h1>
      <p style={{ color: '#4b5563', marginBottom: 32, lineHeight: 1.5 }}>
        Πάτησε το κουμπί για να επιβεβαιώσεις το <b>{sub.email}</b>{list === 'newsletter' ? ' για τις ημερήσιες προσφορές' : ''}.
      </p>
      <form action={confirmSubscription}>
        <input type="hidden" name="token" value={token} />
        {list === 'newsletter' && <input type="hidden" name="list" value="newsletter" />}
        <button type="submit" style={{ background: '#009de0', color: '#fff', padding: '14px 28px', borderRadius: 12, border: 'none', fontWeight: 800, fontSize: 15, cursor: 'pointer' }}>
          Επιβεβαίωση
        </button>
      </form>
    </div>
  );
}
