// Email sender — wraps Resend.
//
// All app emails go through here. When RESEND_API_KEY is unset (local dev,
// preview deploys, CI), we fall back to console.log so subscribe/alert flows
// still work end-to-end without crashing — the URL just gets logged.
//
// Required env: RESEND_API_KEY  (sk_live_... — get one at https://resend.com)
// Optional env:
//   EMAIL_FROM   — sender address. Default 'Prosfores Pantou <onboarding@resend.dev>'.
//                  Resend's `onboarding@resend.dev` works without domain verification
//                  but only delivers to the Resend account holder's email — use a
//                  verified domain like 'alerts@prosforespantou.gr' for real users.
//   EMAIL_REPLY_TO — defaults unset.
//   OWNER_EMAIL  — who hears when something is really broken (sendOwnerMail).
//
// All templates render simple HTML + plain text fallback. No marketing tracking
// pixels, no third-party loaders — keep the email lightweight and private.

import { createHash } from 'node:crypto';
import { Resend } from 'resend';
import * as Sentry from '@sentry/nextjs';
import { formatPrice } from './format-price.ts';
import { watchFields, watchWords, type AskedWatch } from './watch-link.ts';

const FROM = process.env.EMAIL_FROM || 'Prosfores Pantou <onboarding@resend.dev>';
const REPLY_TO = process.env.EMAIL_REPLY_TO;
const BASE_URL = process.env.NEXT_PUBLIC_BASE_URL || 'https://prosforespantou.gr';

let _resend: Resend | null = null;
function client(): Resend | null {
  if (_resend) return _resend;
  const key = process.env.RESEND_API_KEY;
  if (!key) return null;
  _resend = new Resend(key);
  return _resend;
}

interface SendArgs {
  to: string;
  subject: string;
  html: string;
  text: string;
  /** Resend sends one email per key in 24 hours, whichever server asks. */
  idempotencyKey?: string;
}

async function send({ to, subject, html, text, idempotencyKey }: SendArgs): Promise<{ ok: boolean; id?: string; error?: string }> {
  const c = client();
  if (!c) {
    // Dev fallback — keep the flow working without the SDK.
    console.log(`[EMAIL fallback — RESEND_API_KEY not set] To: ${to}\nSubject: ${subject}\n${text}\n`);
    return { ok: false, error: 'no-api-key' };
  }
  try {
    const r = await c.emails.send({
      from: FROM,
      to,
      subject,
      html,
      text,
      ...(REPLY_TO ? { replyTo: REPLY_TO } : {}),
    }, idempotencyKey ? { idempotencyKey } : undefined);
    if (r.error) {
      Sentry.captureMessage(`Resend error: ${r.error.message}`, 'warning');
      return { ok: false, error: r.error.message };
    }
    return { ok: true, id: r.data?.id };
  } catch (error: any) {
    Sentry.captureException(error);
    return { ok: false, error: error?.message || 'unknown' };
  }
}

// Shared HTML chrome — light header, light footer, light branding.
// `preheader` is the grey line inboxes show after the subject; hidden in the body.
function wrap(bodyHtml: string, footerHtml: string, preheader?: string): string {
  return `<!doctype html>
<html lang="el"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width">
<title>Προσφορές Παντού</title></head>
<body style="margin:0;padding:0;background:#f3f5f8;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#1c1e24">
  ${preheader ? `<div style="display:none;max-height:0;overflow:hidden;opacity:0">${escapeHtml(preheader)}</div>` : ''}
  <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="background:#f3f5f8">
    <tr><td align="center" style="padding:24px 12px">
      <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="max-width:560px;background:#fff;border-radius:14px;overflow:hidden;box-shadow:0 4px 20px rgba(0,0,0,0.04)">
        <tr><td style="padding:24px 28px;border-bottom:1px solid #ececf0">
          <div style="font-size:18px;font-weight:900;letter-spacing:-0.4px;color:#009de0">Προσφορές Παντού</div>
        </td></tr>
        <tr><td style="padding:24px 28px;font-size:15px;line-height:1.55">
          ${bodyHtml}
        </td></tr>
        <tr><td style="padding:14px 28px;background:#f9fafc;border-top:1px solid #ececf0;font-size:11px;color:#6c757d;line-height:1.5">
          ${footerHtml}
        </td></tr>
      </table>
    </td></tr>
  </table>
</body></html>`;
}

// ── Templates ────────────────────────────────────────────────────────────────

// `newsletter`: asked for in the daily offers form — the click on the link adds
// the address to that list (actions/subscribe).
export async function sendConfirmationEmail(to: string, confirmToken: string, unsubToken: string, opts: { newsletter?: boolean } = {}) {
  const confirmUrl = `${BASE_URL}/subscribe/confirm?token=${encodeURIComponent(confirmToken)}${opts.newsletter ? '&list=newsletter' : ''}`;
  const unsubUrl = `${BASE_URL}/subscribe/unsubscribe?token=${encodeURIComponent(unsubToken)}`;

  const text = `Καλώς ήρθες στο Prosfores Pantou!

Πάτησε τον παρακάτω σύνδεσμο για να επιβεβαιώσεις την εγγραφή σου:

${confirmUrl}

Αν δεν έκανες εσύ την εγγραφή, αγνόησε αυτό το email.

Για αποεγγραφή: ${unsubUrl}`;

  const body = `
    <p style="margin:0 0 16px">Καλώς ήρθες.</p>
    <p style="margin:0 0 20px">Πάτησε το παρακάτω κουμπί για να επιβεβαιώσεις την εγγραφή σου στις ενημερώσεις προσφορών.</p>
    <p style="margin:0 0 24px;text-align:center">
      <a href="${confirmUrl}" style="display:inline-block;padding:13px 28px;background:#009de0;color:#fff;text-decoration:none;border-radius:10px;font-weight:800;font-size:15px">
        Επιβεβαίωση εγγραφής
      </a>
    </p>
    <p style="margin:0;font-size:13px;color:#6c757d">Αν το κουμπί δεν λειτουργεί, αντίγραψε αυτόν τον σύνδεσμο στον browser σου:<br><a href="${confirmUrl}" style="color:#009de0;word-break:break-all">${confirmUrl}</a></p>
  `;
  const footer = `Αν δεν έκανες εσύ την εγγραφή, αγνόησε αυτό το email. Δεν θα ξανασταλεί.<br>
    <a href="${unsubUrl}" style="color:#6c757d">Αποεγγραφή</a>`;

  return await send({
    to,
    subject: 'Επιβεβαίωσε την εγγραφή σου στο Προσφορές Παντού',
    html: wrap(body, footer),
    text,
    // Anybody can type a stranger's address into our forms again and again: that
    // stranger gets this once a day, not once per try.
    idempotencyKey: `confirm${opts.newsletter ? '-newsletter' : ''}-${confirmToken}`,
  });
}

/** The daily offers form, typed with an address that is on the list: the form says the same to everybody, the answer is in the inbox. */
export async function sendAlreadyOnListEmail(to: string, unsubToken: string) {
  const unsubUrl = newsletterUnsubUrl(unsubToken);
  return await send({
    to,
    subject: 'Είσαι ήδη στη λίστα μας',
    html: wrap(
      '<p style="margin:0">Παίρνεις ήδη κάθε πρωί τις προσφορές της ημέρας. Δεν χρειάζεται να κάνεις κάτι.</p>',
      `<a href="${unsubUrl}" style="color:#6c757d">Δεν θέλω άλλο αυτό το email</a>`,
    ),
    text: `Παίρνεις ήδη κάθε πρωί τις προσφορές της ημέρας. Δεν χρειάζεται να κάνεις κάτι.\n\nΔεν θέλω άλλο αυτό το email: ${unsubUrl}`,
    idempotencyKey: `on-list-${unsubToken}`,
  });
}

// «Ειδοποίησέ με» with an email: anybody can type any address, so nothing is kept until its
// owner clicks here, also when the address is one we know (actions/watch-product).
export async function sendWatchConfirmEmail(m: { to: string; confirmToken: string; unsubToken: string; productName: string; watch: AskedWatch }) {
  const url = `${BASE_URL}/subscribe/confirm?${new URLSearchParams({ token: m.confirmToken, ...watchFields(m.watch) })}`;
  const unsubUrl = `${BASE_URL}/subscribe/unsubscribe?token=${encodeURIComponent(m.unsubToken)}`;
  const words = watchWords(m.watch);
  const body = `
    <p style="margin:0 0 6px;font-size:13px;color:#6c757d">Να σε ειδοποιούμε για:</p>
    <p style="margin:0 0 6px;font-size:18px;font-weight:800">${escapeHtml(m.productName)}</p>
    <p style="margin:0 0 24px">${escapeHtml(words)}</p>
    <p style="margin:0;text-align:center">
      <a href="${escapeHtml(url)}" style="display:inline-block;padding:12px 26px;background:#0F5132;color:#fff;text-decoration:none;border-radius:10px;font-weight:800;font-size:14px">
        Ενεργοποίηση
      </a>
    </p>
  `;
  const footer = `Αν δεν το ζήτησες εσύ, αγνόησε αυτό το email: δεν θα γίνει τίποτα.<br>
    <a href="${unsubUrl}" style="color:#6c757d">Κανένα email από εμάς</a>`;
  return await send({
    to: m.to,
    subject: `Επιβεβαίωσε την ειδοποίηση: ${m.productName}`,
    html: wrap(body, footer),
    text: `Να σε ειδοποιούμε για: ${m.productName}\n${words}\n\nΕνεργοποίηση: ${url}\n\nΑν δεν το ζήτησες εσύ, αγνόησε αυτό το email: δεν θα γίνει τίποτα.\n\nΚανένα email από εμάς: ${unsubUrl}`,
    // The same question asked again the same day is the same email.
    idempotencyKey: `watch-${createHash('sha256').update(`${url} ${m.productName}`).digest('hex').slice(0, 40)}`,
  });
}

interface AlertMatch {
  email: string;
  unsubToken: string;
  keyword: string;
  productName: string;
  supermarketName: string;
  discountedPrice: number;
  originalPrice: number | null;
  discountPercent: number | null;
  offerUrl: string;
}

export async function sendAlertEmail(m: AlertMatch) {
  const priceLine = m.originalPrice && m.originalPrice > m.discountedPrice
    ? `${formatPrice(m.discountedPrice)} (από ${formatPrice(m.originalPrice)}${m.discountPercent ? `, -${m.discountPercent}%` : ''})`
    : `${formatPrice(m.discountedPrice)}`;

  const text = `Βρέθηκε προσφορά για "${m.keyword}":

${m.productName}
${m.supermarketName} — ${priceLine}

Δες την προσφορά: ${m.offerUrl}

Για διαχείριση ή απενεργοποίηση ειδοποιήσεων: ${BASE_URL}/alerts?token=${encodeURIComponent(m.unsubToken)}`;

  const body = `
    <p style="margin:0 0 6px;font-size:13px;color:#6c757d">Βρέθηκε προσφορά για:</p>
    <p style="margin:0 0 18px;font-size:18px;font-weight:800">${escapeHtml(m.keyword)}</p>
    <div style="border:1px solid #ececf0;border-radius:12px;padding:16px;margin:0 0 20px">
      <div style="font-size:11px;font-weight:800;color:#009de0;letter-spacing:1px;text-transform:uppercase;margin-bottom:6px">${escapeHtml(m.supermarketName)}</div>
      <div style="font-size:15px;font-weight:700;margin-bottom:10px">${escapeHtml(m.productName)}</div>
      <div style="font-size:24px;font-weight:900;color:#1c1e24">${formatPrice(m.discountedPrice)}</div>
      ${m.originalPrice && m.originalPrice > m.discountedPrice ? `
        <div style="font-size:13px;color:#8b929c"><span style="text-decoration:line-through">${formatPrice(m.originalPrice)}</span>${m.discountPercent ? ` <strong style="color:#ff3b30">−${m.discountPercent}%</strong>` : ''}</div>
      ` : ''}
    </div>
    <p style="margin:0 0 20px;text-align:center">
      <a href="${m.offerUrl}" style="display:inline-block;padding:12px 26px;background:#009de0;color:#fff;text-decoration:none;border-radius:10px;font-weight:800;font-size:14px">
        Δες την προσφορά
      </a>
    </p>
  `;
  const footer = `Έλαβες αυτή την ειδοποίηση γιατί παρακολουθείς τη λέξη «${escapeHtml(m.keyword)}».<br>
    <a href="${BASE_URL}/alerts?token=${encodeURIComponent(m.unsubToken)}" style="color:#6c757d">Διαχείριση ειδοποιήσεων</a>`;

  return await send({
    to: m.email,
    subject: `Νέα προσφορά: ${m.productName}`,
    html: wrap(body, footer),
    text,
  });
}

// «Ειδοποίησέ με» on a product (lib/watch-alerts): it went on offer, got
// cheaper, or reached the person's price. title/body from alertText().
export async function sendWatchAlertEmail(m: {
  email: string;
  unsubToken: string;
  title: string;
  body: string;
  productName: string;
  url: string;
}) {
  const text = `${m.title}

${m.body}

Δες την τιμή: ${m.url}

Για διαχείριση ή απενεργοποίηση ειδοποιήσεων: ${BASE_URL}/alerts?token=${encodeURIComponent(m.unsubToken)}`;
  const html = `
    <p style="margin:0 0 6px;font-size:13px;color:#6c757d">Προϊόν που παρακολουθείς:</p>
    <p style="margin:0 0 14px;font-size:18px;font-weight:800">${escapeHtml(m.productName)}</p>
    <p style="margin:0 0 20px;font-size:16px">${escapeHtml(m.body)}</p>
    <p style="margin:0 0 20px;text-align:center">
      <a href="${m.url}" style="display:inline-block;padding:12px 26px;background:#0F5132;color:#fff;text-decoration:none;border-radius:10px;font-weight:800;font-size:14px">
        Δες την τιμή
      </a>
    </p>
  `;
  const footer = `Έλαβες αυτή την ειδοποίηση γιατί πάτησες «Ειδοποίησέ με» σε αυτό το προϊόν.<br>
    <a href="${BASE_URL}/alerts?token=${encodeURIComponent(m.unsubToken)}" style="color:#6c757d">Διαχείριση ειδοποιήσεων</a>`;
  return await send({ to: m.email, subject: m.title, html: wrap(html, footer), text });
}

// ── Daily offers email (lib/newsletter) ─────────────────────────────────────

export type NewsletterContent = { subject: string; preheader: string; html: string; text: string };

// Leaving the daily email is its own link: it keeps the person's product
// alerts (Subscriber.newsletter, not unsubscribedAt). The same URL answers the
// inbox's one-click «Unsubscribe» button (RFC 8058, app/api/unsubscribe).
export const newsletterUnsubUrl = (unsubToken: string) =>
  `${BASE_URL}/subscribe/unsubscribe?token=${encodeURIComponent(unsubToken)}&list=newsletter`;
const oneClickUrl = (unsubToken: string) =>
  `${BASE_URL}/api/unsubscribe?token=${encodeURIComponent(unsubToken)}&list=newsletter`;

export function newsletterEmail(c: NewsletterContent, unsubToken: string) {
  const unsubUrl = newsletterUnsubUrl(unsubToken);
  const footer = `Λαμβάνεις αυτό το email γιατί γράφτηκες στις ημερήσιες προσφορές του prosforespantou.gr.<br>
    <a href="${unsubUrl}" style="color:#6c757d">Δεν θέλω άλλο αυτό το email</a>`;
  return {
    subject: c.subject,
    html: wrap(c.html, footer, c.preheader),
    text: `${c.text}\n\nΓια να μη λαμβάνεις άλλο αυτό το email: ${unsubUrl}`,
    headers: {
      'List-Unsubscribe': `<${oneClickUrl(unsubToken)}>`,
      'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
    },
  };
}

// Resend's batch endpoint: up to 100 emails a call. `idempotencyKey` (per day
// and chunk) makes a repeated cron call a no-op at Resend for 24 h.
export async function sendNewsletter(
  recipients: { email: string; unsubToken: string }[],
  c: NewsletterContent,
  idempotencyKey: string,
): Promise<{ sent: number; failed: number; errors: string[] }> {
  const r = client();
  if (!r) {
    console.log(`[EMAIL fallback — RESEND_API_KEY not set] newsletter to ${recipients.length}: ${c.subject}`);
    return { sent: 0, failed: recipients.length, errors: ['no-api-key'] };
  }
  let sent = 0;
  let failed = 0;
  const errors: string[] = [];
  for (let i = 0; i < recipients.length; i += 100) {
    const chunk = recipients.slice(i, i + 100);
    try {
      const res = await r.batch.send(
        chunk.map((p) => ({
          from: FROM,
          to: p.email,
          ...newsletterEmail(c, p.unsubToken),
          ...(REPLY_TO ? { replyTo: REPLY_TO } : {}),
        })),
        { idempotencyKey: `${idempotencyKey}-${i / 100}` },
      );
      if (res.error) {
        failed += chunk.length;
        errors.push(res.error.message);
        Sentry.captureMessage(`Resend newsletter batch error: ${res.error.message}`, 'error');
      } else {
        sent += res.data?.data?.length ?? chunk.length;
      }
    } catch (error: any) {
      failed += chunk.length;
      errors.push(error?.message || 'unknown');
      Sentry.captureException(error);
    }
  }
  return { sent, failed, errors };
}

// ── To the owner, when something is really broken (lib/alarm) ────────────────

/** OWNER_EMAIL is a setting of Vercel and GitHub, never written in this public repository. */
export async function sendOwnerMail(m: { subject: string; text: string }): Promise<{ ok: boolean; error?: string }> {
  const to = process.env.OWNER_EMAIL;
  if (!to) return { ok: false, error: 'OWNER_EMAIL is not set' };
  const html = m.text.split('\n\n').map((part) => {
    const [first, ...rest] = escapeHtml(part).split('\n');
    return `<p style="margin:0 0 18px">${rest.length ? `<strong>${first}</strong><br>${rest.join('<br>')}` : first}</p>`;
  }).join('');
  return await send({ to, subject: m.subject, html: wrap(html, 'Sent by the app itself.'), text: m.text });
}

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}
