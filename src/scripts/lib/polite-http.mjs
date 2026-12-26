// Small safety helpers for autonomous scrapers.
//
// Goals:
// - never hang forever on a chain/CDN request;
// - honor Retry-After on throttles;
// - retry transient 429/5xx responses gently;
// - do NOT retry hard blocks such as 403, which only risks making a block worse.

import { SITE_CLOSED } from '../../lib/pipeline-health.ts';

export function envInt(name, fallback) {
  const n = parseInt(process.env[name] || '', 10);
  return Number.isFinite(n) ? n : fallback;
}

export function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function pace(baseMs, jitterMs = Math.floor(baseMs * 0.4)) {
  if (!baseMs || baseMs <= 0) return;
  const jitter = jitterMs > 0 ? Math.floor(Math.random() * jitterMs) : 0;
  await sleep(baseMs + jitter);
}

// «Come back tomorrow» (Retry-After: 86400): sleeping it out would only hold the job
// until GitHub cuts it off. The refusal goes back to the caller instead.
const LONGEST_WAIT_MS = 10 * 60_000;

function retryAfterMs(res) {
  const raw = res.headers.get('retry-after');
  if (!raw) return null;
  const seconds = Number(raw);
  if (Number.isFinite(seconds)) return Math.max(0, seconds * 1000);
  const dateMs = Date.parse(raw);
  return Number.isFinite(dateMs) ? Math.max(0, dateMs - Date.now()) : null;
}

// A server may answer 200 with a page that asks «are you a robot» (LiteSpeed's, at
// Bazaar, 2026-12-24, after a long reading from one address). We do not get around
// it, and asking again only makes it last longer: the reading ends there.
export const asksIfHuman = (html) => /<title>\s*Bot Verification\b/i.test(html);

const CLOSED_RE = /δεν λειτουργεί προσωρινά|προσωρινά (?:εκτός λειτουργίας|μη διαθέσιμ)|εργασίες συντήρησης|under maintenance/i;

/**
 * The shop's notice that its website is closed, sent as an ordinary page
 * (Σκλαβενίτης, Christmas 2026: «… δεν λειτουργεί προσωρινά για τεχνικούς λόγους»).
 * Its pages did not change and nothing here is broken. Null for any other page.
 */
export function closedNotice(html) {
  const lines = html.replace(/<(script|style|svg)\b[\s\S]*?<\/\1>/gi, ' ').split(/<[^>]+>/).map((s) => s.replace(/\s+/g, ' ').trim()).filter(Boolean);
  const text = lines.join(' ');
  // A shop that is open shows a menu, or at least a price.
  const said = text.length < 1000 && !text.includes('€') && lines.find((s) => CLOSED_RE.test(s));
  return said ? `${SITE_CLOSED}: «${said}»` : null;
}

export class SiteClosed extends Error {}

/** The page, unless it is that notice. */
export function openPage(html) {
  const notice = closedNotice(html);
  if (notice) throw new SiteClosed(notice);
  return html;
}

// The answer with its page already read. A connection may break in the middle of
// one («terminated»): the caller then gave up on the page, and My Market lost half
// an aisle of its catalogue (2026-12-25).
async function whole(res) {
  const body = await res.arrayBuffer();
  const copy = new Response(body.byteLength ? body : null, { status: res.status, statusText: res.statusText, headers: res.headers });
  Object.defineProperty(copy, 'url', { value: res.url });
  return copy;
}

export async function fetchWithBackoff(url, options = {}, {
  label = url,
  retries = envInt('FETCH_RETRIES', 2),
  timeoutMs = envInt('FETCH_TIMEOUT_MS', 30000),
  baseDelayMs = envInt('FETCH_BACKOFF_MS', 2000),
  maxDelayMs = envInt('FETCH_MAX_BACKOFF_MS', 60000),
  retryStatuses = [429, 500, 502, 503, 504],
} = {}) {
  const retryable = new Set(retryStatuses);
  let lastError = null;

  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const signal = timeoutMs > 0 ? AbortSignal.timeout(timeoutMs) : options.signal;
      const res = await fetch(url, { ...options, signal });

      // 403/401/404 are returned as-is. Callers decide what to do, but we do
      // not retry a likely block or a genuine missing resource.
      if (!retryable.has(res.status) || attempt >= retries) return await whole(res);

      const asked = retryAfterMs(res);
      if (asked > LONGEST_WAIT_MS) return await whole(res);
      const wait = asked ??
        Math.min(maxDelayMs, baseDelayMs * 2 ** attempt) + Math.floor(Math.random() * 750);
      console.log(`   ${label} HTTP ${res.status}; backing off ${Math.round(wait / 1000)}s`);
      await sleep(wait);
    } catch (e) {
      lastError = e;
      if (attempt >= retries) throw e;
      const wait = Math.min(maxDelayMs, baseDelayMs * 2 ** attempt) + Math.floor(Math.random() * 750);
      console.log(`   ${label} failed (${e.message}); retry ${attempt + 1}/${retries} in ${Math.round(wait / 1000)}s`);
      await sleep(wait);
    }
  }

  throw lastError || new Error(`${label} failed`);
}
