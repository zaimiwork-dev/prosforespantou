import { LegalLayout, H2 } from '@/components/LegalLayout';
import { CONTACT_MAIL } from '@/lib/contact';

export const metadata = {
  title: 'Πολιτική Cookies',
  description: 'Ποια cookies και τοπικά δεδομένα χρησιμοποιεί η εφαρμογή Προσφορές Παντού και πώς να αλλάξεις τις επιλογές σου.',
};

// NOTE for the owner: the inventory below is ACCURATE to the current codebase
// (localStorage keys + the analytics events). Keep it in sync if you add trackers.
// The prose can be polished, but do NOT remove an item that's actually in use.
// NEXT_PUBLIC_PROFILE_SYNC=1 switches on the anonymous server profile (W4a).
// The preferences wording below follows the same flag so the page never
// describes a data flow that is not running, or hides one that is.
const PROFILE_SYNC = process.env.NEXT_PUBLIC_PROFILE_SYNC === '1';
// NEXT_PUBLIC_ANON_ANALYTICS=1 switches on the anonymous, storage-free event
// layer (lib/analytics-mode). The section below follows the same flag: with it
// off the page must keep saying nothing at all is recorded before consent,
// because that is then the truth.
const ANON_ANALYTICS = process.env.NEXT_PUBLIC_ANON_ANALYTICS === '1';
// NEXT_PUBLIC_VISIT_ID=1 adds a tab-scoped visit id for non-consenting
// visitors (lib/visit-id). It IS storage on the device, so it must appear in
// the inventory below whenever it is on — an undisclosed key is exactly what
// this page exists to prevent.
const VISIT_ID = process.env.NEXT_PUBLIC_VISIT_ID === '1';

export default function CookiesPage() {
  const cell = { border: '1px solid #eee', padding: '8px 10px', textAlign: 'left', verticalAlign: 'top', fontSize: 13.5 };
  return (
    <LegalLayout title="Πολιτική Cookies" updated="2026-06-15">
      <p>
        Η εφαρμογή <strong>Προσφορές Παντού</strong> χρησιμοποιεί έναν μικρό αριθμό
        cookies και τεχνολογιών τοπικής αποθήκευσης (localStorage) στη συσκευή σου.
        Χωρίζονται σε <strong>απολύτως απαραίτητα</strong> (λειτουργούν πάντα) και
        <strong> στατιστικά/προτιμήσεων</strong> (ενεργοποιούνται μόνο αν δώσεις τη
        συγκατάθεσή σου στο σχετικό banner).
      </p>

      {ANON_ANALYTICS ? (
        <>
          <H2>
            {VISIT_ID
              ? 'Χωρίς συγκατάθεση: ανώνυμη μέτρηση χρήσης'
              : 'Χωρίς συγκατάθεση: ανώνυμη μέτρηση που δεν αγγίζει τη συσκευή σου'}
          </H2>
          <p>
            Για να ξέρουμε ποιες προσφορές είναι χρήσιμες, μετράμε{' '}
            <strong>ποια καρτέλα εμφανίστηκε και ποια πατήθηκε</strong> — σε ποια θέση της
            λίστας, σε ποια κατηγορία και από ποια αλυσίδα.{' '}
            {VISIT_ID ? (
              <>
                Για να δούμε τη διαδρομή μιας επίσκεψης κρατάμε έναν{' '}
                <strong>προσωρινό κωδικό επίσκεψης</strong> (<code>pp-visit</code>) που{' '}
                <strong>σβήνει μόλις κλείσεις την καρτέλα</strong>: δεν σε αναγνωρίζει σε
                επόμενη επίσκεψη, σε άλλη συσκευή ή σε άλλον ιστότοπο. Τίποτε άλλο δεν
                αποθηκεύεται και δεν διαβάζεται στη συσκευή σου.
              </>
            ) : (
              <>
                Αυτή η μέτρηση{' '}
                <strong>δεν αποθηκεύει και δεν διαβάζει τίποτα στη συσκευή σου</strong>:
                κανένα cookie, κανένα αναγνωριστικό, τίποτα στο localStorage ή στο
                sessionStorage.
              </>
            )}{' '}
            Στον διακομιστή δεν κρατάμε ούτε τη διεύθυνση IP σου ούτε τον τύπο της συσκευής ή
            του browser σου.{' '}
            {VISIT_ID
              ? 'Δεν δημιουργείται προφίλ που να σε ακολουθεί από επίσκεψη σε επίσκεψη.'
              : 'Δεν υπάρχει επομένως τρόπος να συνδεθούν δύο ενέργειες με το ίδιο πρόσωπο — είναι απλή, ανώνυμη στατιστική.'}
          </p>
          <p>
            <strong>Αν πατήσεις «Αποδοχή»</strong>, προσθέτουμε ένα ανώνυμο αναγνωριστικό
            συνεδρίας (<code>sid</code>) ώστε να βλέπουμε τη διαδρομή μιας επίσκεψης από την
            αναζήτηση μέχρι το πάτημα. <strong>Αν πατήσεις «Απόρριψη»</strong>, δεν
            δημιουργείται κανένα αναγνωριστικό και διαγράφουμε όποιο υπάρχει· η παραπάνω
            ανώνυμη μέτρηση συνεχίζει, γιατί δεν αφορά δεδομένα της συσκευής σου. Μπορείς να
            αλλάξεις γνώμη όποτε θες από τον σύνδεσμο «Ρυθμίσεις cookies» στο υποσέλιδο.
          </p>
        </>
      ) : (
        <>
          <H2>Δεν τρέχει κανένα στατιστικό χωρίς τη συγκατάθεσή σου</H2>
          <p>
            Μέχρι να πατήσεις «Αποδοχή», δεν καταγράφουμε καμία ενέργειά σου και δεν
            δημιουργούμε αναγνωριστικό συνεδρίας. Αν πατήσεις «Απόρριψη», τα στατιστικά
            παραμένουν ανενεργά και διαγράφουμε το τυχόν αναγνωριστικό. Μπορείς να αλλάξεις
            γνώμη όποτε θες από τον σύνδεσμο «Ρυθμίσεις cookies» στο υποσέλιδο.
          </p>
        </>
      )}

      <H2>Τι αποθηκεύεται στη συσκευή σου</H2>
      <table style={{ borderCollapse: 'collapse', width: '100%', margin: '8px 0 4px' }}>
        <thead>
          <tr style={{ background: '#fafafa' }}>
            <th style={cell}>Όνομα</th><th style={cell}>Σκοπός</th><th style={cell}>Κατηγορία</th>
          </tr>
        </thead>
        <tbody>
          <tr><td style={cell}><code>cookie-consent</code></td><td style={cell}>Θυμάται την επιλογή σου (αποδοχή/απόρριψη).</td><td style={cell}>Απαραίτητο</td></tr>
          <tr><td style={cell}><code>sid</code></td><td style={cell}>Ανώνυμο αναγνωριστικό συνεδρίας για στατιστικά χρήσης. Δημιουργείται μόνο μετά την αποδοχή.</td><td style={cell}>Στατιστικά</td></tr>
          {VISIT_ID && (
            <tr>
              <td style={cell}><code>pp-visit</code></td>
              <td style={cell}>
                Προσωρινός κωδικός επίσκεψης, ώστε να βλέπουμε τη διαδρομή μιας επίσκεψης
                (π.χ. αναζήτηση → προβολή → πάτημα) και να καταλαβαίνουμε τι δεν βρίσκεις.{' '}
                <strong>Σβήνει μόλις κλείσεις την καρτέλα</strong> — δεν σε αναγνωρίζει σε
                επόμενη επίσκεψη, σε άλλη συσκευή ή σε άλλον ιστότοπο, και δεν συνδέεται με
                το προφίλ ή το email σου. Διαγράφεται αμέσως αν πατήσεις «Απόρριψη».
              </td>
              <td style={cell}>Στατιστικά</td>
            </tr>
          )}
          <tr><td style={cell}>Προτιμήσεις (αγαπημένα, καταστήματα, ενδιαφέροντα, onboarding)</td><td style={cell}>Θυμάται τις επιλογές σου ώστε να βλέπεις πιο σχετικές προσφορές.{PROFILE_SYNC ? '' : ' Μένουν στη συσκευή σου.'}</td><td style={cell}>Προτιμήσεων</td></tr>
          {PROFILE_SYNC && (
            <tr><td style={cell}><code>pp-profile-id</code></td><td style={cell}>Ανώνυμο αναγνωριστικό για το αντίγραφο των προτιμήσεών σου στον διακομιστή μας. Δημιουργείται μόνο μετά την αποδοχή· διαγράφεται μαζί με το αντίγραφο αν την ανακαλέσεις.</td><td style={cell}>Στατιστικά / εξατομίκευση</td></tr>
          )}
        </tbody>
      </table>
      {PROFILE_SYNC ? (
        <p style={{ fontSize: 13, color: '#777' }}>
          Οι προτιμήσεις αποθηκεύονται στη συσκευή σου. <em>Αν αποδεχτείς</em>, κρατάμε και ένα
          αντίγραφό τους στον διακομιστή μας (καταστήματα, κατηγορίες, αγαπημένα, τη λίστα σου,
          τα ενδιαφέροντα που προκύπτουν από τη χρήση και το μέγεθος γραμμάτων), συνδεδεμένο μόνο
          με το ανώνυμο <code>pp-profile-id</code> — όχι με όνομα ή email — ώστε να σου δείχνουμε
          πιο σχετικές προσφορές. Αν πατήσεις «Απόρριψη» ή ανακαλέσεις τη συγκατάθεση, το
          αντίγραφο διαγράφεται.
        </p>
      ) : (
        <p style={{ fontSize: 13, color: '#777' }}>
          Οι προτιμήσεις (αγαπημένα κ.λπ.) αποθηκεύονται <em>τοπικά στη συσκευή σου</em> και
          δεν αποστέλλονται σε εμάς — εκτός αν στο μέλλον συνδεθείς με λογαριασμό (προαιρετικό).
        </p>
      )}

      <H2>Στατιστικά χρήσης (μετά από συγκατάθεση)</H2>
      <p>
        Όταν αποδεχτείς, καταγράφουμε ανώνυμα ποιες προσφορές, αναζητήσεις και σελίδες
        βλέπεις, ώστε να καταλάβουμε τι σε ενδιαφέρει και να βελτιώνουμε την εφαρμογή. Η
        καταγραφή συνδέεται με το ανώνυμο <code>sid</code> — όχι με το όνομα ή το email σου.
        Λεπτομέρειες για τα δεδομένα και τα δικαιώματά σου στην{' '}
        <a href="/aporrito" style={{ color: '#009de0' }}>Πολιτική Απορρήτου</a>.
      </p>

      <H2>Ανώνυμη μέτρηση επισκεψιμότητας (χωρίς cookies)</H2>
      <p>
        Ανεξάρτητα από την παραπάνω επιλογή σου, μετράμε συγκεντρωτικά{' '}
        <strong>πόσες φορές ανοίγει κάθε σελίδα</strong>, μέσω του{' '}
        <strong>Vercel Web Analytics</strong>. Αυτή η μέτρηση{' '}
        <strong>δεν χρησιμοποιεί cookies και δεν αποθηκεύει τίποτα στη συσκευή σου</strong>:
        ο επισκέπτης αναγνωρίζεται από ένα ανώνυμο άθροισμα ελέγχου (hash) που παράγεται
        από το ίδιο το αίτημα και διαγράφεται μέσα σε 24 ώρες. Δεν δημιουργείται αναγνωριστικό
        που να σε ακολουθεί σε άλλους ιστότοπους και δεν συνδέεται με το <code>sid</code>,
        το προφίλ ή το email σου.
      </p>
      <p>
        Καταγράφονται μόνο: η <strong>διαδρομή της σελίδας</strong> (χωρίς παραμέτρους —
        αφαιρούμε π.χ. τον όρο αναζήτησής σου πριν σταλεί), η ώρα, η προέλευση (referrer),
        η χώρα/περιοχή και ο τύπος συσκευής και browser. Επειδή δεν αποθηκεύουμε ούτε
        διαβάζουμε δεδομένα στη συσκευή σου και τα στοιχεία είναι μόνο συγκεντρωτικά, η
        μέτρηση αυτή δεν απαιτεί συγκατάθεση — σε αντίθεση με την παραπάνω καταγραφή
        συμπεριφοράς, που παραμένει αυστηρά προαιρετική.
      </p>

      <H2>Υπηρεσίες τρίτων</H2>
      <p>
        Για να λειτουργεί η εφαρμογή χρησιμοποιούμε παρόχους που ενδέχεται να θέτουν
        τεχνικά cookies ή να επεξεργάζονται τεχνικά δεδομένα (π.χ. διεύθυνση IP για
        ασφάλεια/φιλοξενία): <strong>Vercel</strong> (φιλοξενία), <strong>Supabase</strong>{' '}
        (βάση δεδομένων &amp; εικόνες), <strong>Sentry</strong> (καταγραφή σφαλμάτων) και,
        για τα ενημερωτικά email, <strong>Resend</strong>. Δες την Πολιτική Απορρήτου για τη
        πλήρη λίστα.
      </p>

      <H2>Πώς να ελέγξεις τα cookies</H2>
      <p>
        Μπορείς να ανακαλέσεις τη συγκατάθεση από τις «Ρυθμίσεις cookies» στο υποσέλιδο, ή
        να διαγράψεις τα τοπικά δεδομένα από τις ρυθμίσεις του browser σου.
      </p>

      <p style={{ marginTop: 24, fontSize: 13, color: '#777' }}>
        Υπεύθυνος επεξεργασίας: δες την <a href="/aporrito" style={{ color: '#009de0' }}>Πολιτική Απορρήτου</a>. Επικοινωνία:{' '}
        <a href={`mailto:${CONTACT_MAIL}`} style={{ color: '#009de0' }}>{CONTACT_MAIL}</a>.
      </p>
    </LegalLayout>
  );
}
