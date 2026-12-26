// The daily offers email (owner 2026-12-02: «an email 'newsletter' where they
// get an email daily with offers besides the in app notification thing»; then
// «same top offers for everyone, the one with their items should be a
// different email»). The same offers go to everyone; the «Ειδοποίησέ με»
// product alerts stay their own email (lib/watch-alerts).
//
// Pure: which offers, in which order, and the email body. The offers come from
// the app's home feed (actions/get-feed), so the email never claims more than
// the app shows: every rail there is defined by a fact about the offer. The
// cron route (app/api/cron/newsletter) does the I/O; lib/email adds the
// per-person footer and unsubscribe link.
//
// Strip-safe (no enums) and explicit extensions, like the other lib files.
import type { DealCard } from './api/deal-card.ts';
import { formatPrice, formatUnitPrice } from './format-price.ts';
import { SUPERMARKETS } from './constants.js';

// Rails of the home feed that make sense in a morning email, in email order.
// «Από τα καταστήματά σου» is per device and the department rails are browsing,
// not news.
export const NEWSLETTER_RAILS = ['drops', 'essentials', 'cheapest', 'new'] as const;
export const PER_SECTION = 4;
export const MAX_SECTIONS = 3;
export const PER_CHAIN = 3; // across the whole email
export const MIN_OFFERS = 6; // fewer than this is not worth an email

export type FeedSectionIn = { id: string; title: string; subtitle: string | null; rows: DealCard[] };
export type NewsletterSection = { id: string; title: string; subtitle: string | null; offers: DealCard[] };

export function pickNewsletter(sections: FeedSectionIn[]): NewsletterSection[] {
  const byId = new Map(sections.map((s) => [s.id, s]));
  const perChain = new Map<string, number>();
  const out: NewsletterSection[] = [];
  for (const id of NEWSLETTER_RAILS) {
    if (out.length >= MAX_SECTIONS) break;
    const s = byId.get(id);
    if (!s) continue;
    // A photo is what makes a line readable in an inbox: photo rows first,
    // the feed's own order kept within each group.
    const rows = s.rows
      .filter((d) => !d.points && !d.condition) // the regular price, or one not everyone pays
      .map((d, i) => ({ d, i }))
      .sort((a, b) => Number(!a.d.imageUrl) - Number(!b.d.imageUrl) || a.i - b.i)
      .map((x) => x.d);
    const offers: DealCard[] = [];
    for (const d of rows) {
      if (offers.length >= PER_SECTION) break;
      const chain = d.chain ?? '';
      const n = perChain.get(chain) ?? 0;
      if (n >= PER_CHAIN) continue;
      perChain.set(chain, n + 1);
      offers.push(d);
    }
    if (offers.length >= 2) out.push({ id: s.id, title: s.title, subtitle: s.subtitle, offers });
  }
  return out;
}

export const offerCount = (sections: NewsletterSection[]) => sections.reduce((n, s) => n + s.offers.length, 0);

const storeOf = (id: string | null) => SUPERMARKETS.find((s) => s.id === id) ?? { name: id ?? '', color: '#1c1e24' };

export function escapeHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

// What the line says under the price — the same facts the offer card prints.
export function savingLine(d: DealCard): string | null {
  if (d.originalPrice && d.originalPrice > d.price) {
    return `αντί ${formatPrice(d.originalPrice)}${d.percent ? ` (−${d.percent}%)` : ''}`;
  }
  if (d.baseline) return `συνήθως ${formatPrice(d.baseline.price)} (−${d.baseline.percent}%)`;
  if (d.isCheapest && d.compareChains >= 3) return `φθηνότερο από άλλα ${d.compareChains - 1} καταστήματα`;
  if (d.sticker) return d.sticker;
  // «Τα βασικά της εβδομάδας» are chosen by price per kilo/litre: say it.
  // (Not for a 1-litre pack: «0,83 € 0,83 €/λίτρο» says nothing.)
  return d.unit && Math.abs(d.unit.value - d.price) > 0.005 ? formatUnitPrice(d.unit.value, d.unit.per) : null;
}

const WEEKDAYS = ['Κυριακή', 'Δευτέρα', 'Τρίτη', 'Τετάρτη', 'Πέμπτη', 'Παρασκευή', 'Σάββατο'];

// «Τετάρτη 2/12» in Athens time.
export function athensDay(now: Date): string {
  const parts = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Athens', weekday: 'short', day: 'numeric', month: 'numeric' })
    .formatToParts(now);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? '';
  const wd = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(get('weekday'));
  return `${WEEKDAYS[wd]} ${Number(get('day'))}/${Number(get('month'))}`;
}

// 'YYYY-MM-DD' in Athens time — the once-a-day key.
export const athensDate = (now: Date) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Athens', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);

const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);

// «Έως −60% σε 12 προσφορές · Τετάρτη 2/12». Not one product's name: the
// biggest saving of the day is as often a baking tin as olive oil. The
// preheader (newsletterBody) names the first products.
export function subjectFor(sections: NewsletterSection[], now: Date): string {
  const all = sections.flatMap((s) => s.offers);
  const best = Math.max(0, ...all.map((d) => (d.originalPrice && d.originalPrice > d.price ? d.percent : null) ?? d.baseline?.percent ?? 0));
  const day = athensDay(now);
  return best > 0 ? `Έως −${best}% σε ${all.length} προσφορές · ${day}` : `${all.length} προσφορές της ημέρας · ${day}`;
}

const offerUrl = (site: string, d: DealCard) => `${site}/offer/${encodeURIComponent(d.id)}`;

function offerHtml(site: string, d: DealCard): string {
  const store = storeOf(d.chain);
  const url = offerUrl(site, d);
  const name = d.size ? `${d.title} ${d.size}` : d.name;
  const saving = savingLine(d);
  const img = d.imageUrl
    ? `<a href="${url}"><img src="${escapeHtml(d.imageUrl)}" width="72" alt="" style="display:block;width:auto;height:auto;max-width:72px;max-height:72px;margin:0 auto;border:0"></a>`
    : '';
  return `
      <tr>
        <td width="80" valign="middle" align="center" style="width:80px;padding:10px 12px 10px 0;border-bottom:1px solid #ececf0">${img}</td>
        <td valign="middle" style="padding:10px 0;border-bottom:1px solid #ececf0">
          <div style="font-size:12px;font-weight:800;color:${store.color};margin-bottom:2px">${escapeHtml(store.name)}</div>
          <a href="${url}" style="font-size:15px;font-weight:700;color:#1c1e24;text-decoration:none;line-height:1.35">${escapeHtml(name)}</a>
          <div style="margin-top:4px"><span style="font-size:18px;font-weight:900;color:#1c1e24">${formatPrice(d.price)}</span>${saving ? ` <span style="font-size:13px;color:#4b5563">${escapeHtml(saving)}</span>` : ''}</div>
        </td>
      </tr>`;
}

// The body every recipient gets (no per-person parts — lib/email adds those).
export function newsletterBody(sections: NewsletterSection[], opts: { site: string; total: number; now: Date }): { html: string; text: string; preheader: string } {
  const { site, total, now } = opts;
  const allUrl = `${site}/`;
  const html = `
    <p style="margin:0 0 4px;font-size:13px;color:#4b5563">${escapeHtml(athensDay(now))}</p>
    <p style="margin:0 0 18px;font-size:20px;font-weight:900;line-height:1.3">Οι καλύτερες προσφορές της ημέρας</p>
    ${sections.map((s) => `
    <p style="margin:22px 0 2px;font-size:16px;font-weight:900">${escapeHtml(s.title)}</p>
    ${s.subtitle ? `<p style="margin:0 0 4px;font-size:13px;color:#4b5563">${escapeHtml(s.subtitle)}</p>` : ''}
    <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%">${s.offers.map((d) => offerHtml(site, d)).join('')}
    </table>`).join('')}
    <p style="margin:28px 0 8px;text-align:center">
      <a href="${allUrl}" style="display:inline-block;padding:13px 28px;background:#009de0;color:#fff;text-decoration:none;border-radius:10px;font-weight:800;font-size:15px">
        Δες όλες τις προσφορές${total > 0 ? ` (${total.toLocaleString('el-GR')})` : ''}
      </a>
    </p>
    <p style="margin:12px 0 0;font-size:12px;color:#4b5563;text-align:center">Οι τιμές είναι αυτές που έδειχναν τα καταστήματα σήμερα το πρωί.</p>
  `;
  const text = [
    `Οι καλύτερες προσφορές της ημέρας — ${athensDay(now)}`,
    ...sections.flatMap((s) => [
      '',
      s.title.toLocaleUpperCase('el'),
      ...s.offers.map((d) => {
        const saving = savingLine(d);
        return `• ${storeOf(d.chain).name}: ${d.size ? `${d.title} ${d.size}` : d.name} — ${formatPrice(d.price)}${saving ? ` ${saving}` : ''}\n  ${offerUrl(site, d)}`;
      }),
    ]),
    '',
    `Όλες οι προσφορές: ${allUrl}`,
  ].join('\n');
  const preheader = sections.flatMap((s) => s.offers).slice(0, 3).map((d) => clip(d.title || d.name, 30)).join(' · ');
  return { html, text, preheader };
}
