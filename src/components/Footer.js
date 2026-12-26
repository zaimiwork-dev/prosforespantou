'use client';
import { useState } from 'react';
import { subscribe } from '@/actions/subscribe';
import { Icon } from './Icons';

export function Footer() {
  const [email, setEmail] = useState('');
  const [website, setWebsite] = useState('');
  const [status, setStatus] = useState('');

  const handleSubmit = async (e) => {
    e.preventDefault();
    setStatus('sending');
    // No signal: the button must not stay on «...».
    const res = await subscribe({ email, source: 'homepage_footer', website }).catch(() => ({ success: false }));
    if (res.success) {
      setStatus(res.alreadyConfirmed ? 'already' : 'success');
      setEmail('');
    } else if (res.rateLimited) {
      setStatus('rate_limited');
    } else {
      setStatus('error');
    }
  };

  return (
    <footer style={{ background: '#fff', borderTop: '1px solid #eee', padding: '48px 20px', marginTop: 40 }}>
      <div style={{ maxWidth: 1200, margin: '0 auto', display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center' }}>
        <h3 style={{ margin: '0 0 8px', fontSize: 20, fontWeight: 900 }}>Μην χάνεις καμία προσφορά</h3>
        <p style={{ color: '#666', marginBottom: 24, fontSize: 14, maxWidth: 400 }}>
          Κάθε πρωί, οι καλύτερες προσφορές της ημέρας στο email σου. Διακοπή οποτεδήποτε.
        </p>

        <form onSubmit={handleSubmit} style={{ display: 'flex', gap: 10, width: '100%', maxWidth: 400 }}>
          {/* Honeypot: hidden from humans, harvested by bots. */}
          <input
            type="text"
            name="website"
            tabIndex={-1}
            autoComplete="off"
            value={website}
            onChange={(e) => setWebsite(e.target.value)}
            aria-hidden="true"
            style={{ position: 'absolute', left: '-10000px', width: 1, height: 1, opacity: 0, pointerEvents: 'none' }}
          />
          <input
            type="email"
            aria-label="Το email σου"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="Το email σου..."
            required
            style={{
              flex: 1, padding: '12px 16px', borderRadius: 12, border: '1px solid #ddd',
              outline: 'none', fontSize: 14
            }}
          />
          <button
            type="submit"
            disabled={status === 'sending'}
            style={{
              background: '#009de0', color: '#fff', border: 'none', padding: '12px 24px',
              borderRadius: 12, fontWeight: 700, cursor: 'pointer'
            }}
          >
            {status === 'sending' ? '...' : 'Εγγραφή'}
          </button>
        </form>

        {status === 'success' && (
          <p style={{ color: '#2d6a4f', fontSize: 12, marginTop: 12, fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            <Icon.Check size={14} /> Σου στείλαμε email. Πάτησε τον σύνδεσμο μέσα για να ξεκινήσει.
          </p>
        )}
        {status === 'already' && (
          <p style={{ color: '#2d6a4f', fontSize: 12, marginTop: 12, fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            <Icon.Check size={14} /> Είσαι ήδη στη λίστα.
          </p>
        )}
        {status === 'rate_limited' && <p style={{ color: '#e63946', fontSize: 12, marginTop: 12, fontWeight: 700 }}>Πολλές προσπάθειες. Δοκίμασε σε λίγο.</p>}
        {status === 'error' && <p style={{ color: '#e63946', fontSize: 12, marginTop: 12, fontWeight: 700 }}>Κάτι πήγε στραβά. Δοκίμασε ξανά.</p>}

        <nav style={{ marginTop: 40, display: 'flex', gap: 18, flexWrap: 'wrap', justifyContent: 'center', fontSize: 13 }}>
          <a href="/aporrito" style={{ color: '#666', textDecoration: 'none' }}>Απόρρητο</a>
          <a href="/cookies" style={{ color: '#666', textDecoration: 'none' }}>Cookies</a>
          <a href="/oroi-chrisis" style={{ color: '#666', textDecoration: 'none' }}>Όροι Χρήσης</a>
          <a href="/oroi-chrisis#epikoinonia" style={{ color: '#666', textDecoration: 'none' }}>Επικοινωνία</a>
          <button
            type="button"
            onClick={() => window.dispatchEvent(new Event('open-consent'))}
            style={{ background: 'none', border: 'none', padding: 0, color: '#666', font: 'inherit', fontSize: 13, cursor: 'pointer', textDecoration: 'underline' }}
          >
            Ρυθμίσεις cookies
          </button>
        </nav>

        <div style={{ marginTop: 24, fontSize: 12, color: '#999' }}>
          © {new Date().getFullYear()} Προσφορές Παντού. Με επιφύλαξη παντός δικαιώματος.
        </div>
      </div>
    </footer>
  );
}
