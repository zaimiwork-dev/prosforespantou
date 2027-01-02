import prisma from '@/lib/prisma';
import Link from 'next/link';
import { confirmSubscription } from '@/actions/subscribe';
import { mailToken } from '@/lib/mail-token';
import { loadItemPrices } from '@/lib/list-prices';
import { readWatch, watchFields, watchWords } from '@/lib/watch-link';

const page = { padding: '64px 16px', maxWidth: 520, margin: '0 auto', textAlign: 'center' as const };

const choice = { display: 'block', width: '100%', maxWidth: 340, margin: '0 auto 12px', padding: '14px 16px', borderRadius: 12, border: '2px solid #0F5132', fontWeight: 700, fontSize: 16, cursor: 'pointer' };

// list=newsletter: the click is the yes to the daily offers email; without it,
// to product alerts only — see actions/subscribe. A product alert's link names the
// product (lib/watch-link), and the click starts that alert. Two buttons of one size: the
// browser remembers the address (lib/alert-memory) only for who chooses it.
export default async function ConfirmPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const params = await searchParams;
  const { token: given, done, list, problem } = params;
  if (!given) return <div style={{ padding: 40, textAlign: 'center' }}>Λείπει το διακριτικό</div>;

  const token = mailToken(given);
  const sub = token && await prisma.subscriber.findUnique({ where: { confirmToken: token } });
  if (!sub) return <div style={{ padding: 40, textAlign: 'center' }}>Μη έγκυρο ή ληγμένο διακριτικό</div>;

  const watch = readWatch((field) => params[field]);
  if (watch) {
    const item = (await loadItemPrices(prisma as never, [watch]))[`${watch.chain}#${watch.code}`];
    const name = item?.name ?? 'το προϊόν';
    const home = <Link href="/" style={{ background: '#0F5132', color: '#fff', padding: '12px 24px', borderRadius: 12, textDecoration: 'none', fontWeight: 700 }}>Επιστροφή στην αρχική</Link>;
    if (done === '1' || problem) {
      return (
        <div style={page}>
          <h1 style={{ fontSize: 28, marginBottom: 16 }}>{problem ? 'Η ειδοποίηση δεν ξεκίνησε' : 'Έγινε'}</h1>
          <p style={{ color: '#4b5563', marginBottom: 32, lineHeight: 1.5 }}>
            {problem === 'full' ? 'Έχεις φτάσει το όριο των ειδοποιήσεων. Αφαίρεσε κάποια και δοκίμασε ξανά.'
              : problem ? 'Κάτι πήγε στραβά. Άνοιξε ξανά τον σύνδεσμο από το email.'
                : <>Θα σε ειδοποιούμε στο <b>{sub.email}</b> για: <b>{name}</b>.</>}
          </p>
          {home}
        </div>
      );
    }
    return (
      <div style={page}>
        <h1 style={{ fontSize: 28, marginBottom: 16 }}>Ειδοποίησέ με</h1>
        <p style={{ color: '#4b5563', marginBottom: 32, lineHeight: 1.5 }}>
          <b>{name}</b><br />{watchWords(watch)}<br />στο <b>{sub.email}</b>
        </p>
        <form action={confirmSubscription}>
          <input type="hidden" name="token" value={token} />
          {Object.entries(watchFields(watch)).map(([field, value]) => <input key={field} type="hidden" name={field} value={value} />)}
          <button type="submit" name="remember" value="1" style={{ ...choice, background: '#0F5132', color: '#fff' }}>
            Ενεργοποίηση και να με θυμάστε
          </button>
          <button type="submit" name="remember" value="0" style={{ ...choice, background: '#fff', color: '#0F5132' }}>
            Μόνο ενεργοποίηση
          </button>
        </form>
        <p style={{ color: '#4b5563', fontSize: 15, lineHeight: 1.5 }}>
          Αν σε θυμόμαστε, δεν θα ξαναγράψεις το email σου σε αυτή τη συσκευή για 6 μήνες. Γίνεται με{' '}
          <Link href="/cookies" style={{ color: '#0F5132', textDecoration: 'underline' }}>cookies</Link>.
        </p>
      </div>
    );
  }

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
