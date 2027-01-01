// What a visitor who said yes tells us besides what they open: the kind of phone or
// computer, the browser, and where they came from. Pure; lib/visit-sync sends it.
// Everything here is listed on /cookies and /aporrito: change them together.

const major = (ua, re) => ua.match(re)?.[1] ?? null;
const named = (name, version) => (version ? `${name} ${version}` : name);

// In this order: most of them also call themselves Chrome or Safari.
const BROWSERS = [
  ['Instagram', /Instagram (\d+)/],
  ['Facebook', /FBAV\/(\d+)/],
  ['TikTok', /(?:musical_ly|BytedanceWebview)[^\d]*(\d+)?/],
  ['Edge', /Edg(?:A|iOS)?\/(\d+)/],
  ['Opera', /OPR\/(\d+)/],
  ['Samsung Internet', /SamsungBrowser\/(\d+)/],
  ['Firefox', /(?:Firefox|FxiOS)\/(\d+)/],
  ['Chrome', /(?:Chrome|CriOS)\/(\d+)/],
  ['Safari', /Version\/(\d+).*Safari/],
];

/**
 * hints: navigator.userAgentData.getHighEntropyValues(['model', 'platformVersion']), where it exists.
 * Chrome writes «Android 10» and macOS «10_15_7» for everyone, so without the hints
 * the version is left out instead of stored wrong.
 */
export function deviceOf(ua = '', hints = {}, touchPoints = 0) {
  const browser = BROWSERS.find(([, re]) => re.test(ua));
  const hinted = Number.parseInt(hints.platformVersion ?? '', 10) || null;
  // An iPad calls itself a Mac; a Mac has no touch screen.
  const ipad = /iPad/.test(ua) || (/Macintosh/.test(ua) && touchPoints > 1);
  let system = null;
  let kind = 'computer';
  if (/iPhone|iPod/.test(ua) || ipad) {
    system = named('iOS', major(ua, /Version\/(\d+)/) ?? major(ua, /OS (\d+)_/));
    kind = ipad ? 'tablet' : 'phone';
  } else if (/Android/.test(ua)) {
    const said = major(ua, /Android (\d+)/);
    system = named('Android', hinted ?? (/Android 10; K/.test(ua) ? null : said));
    kind = /Mobile/.test(ua) ? 'phone' : 'tablet';
  } else if (/Windows/.test(ua)) {
    system = named('Windows', hinted ? (hinted >= 13 ? '11' : '10') : null);
  } else if (/Macintosh/.test(ua)) {
    system = 'macOS';
  } else if (/CrOS/.test(ua)) {
    system = 'ChromeOS';
  } else if (/Linux/.test(ua)) {
    system = 'Linux';
  }
  return {
    kind,
    system,
    browser: browser ? named(browser[0], major(ua, browser[1])) : null,
    model: hints.model?.trim() || null,
  };
}

const clip = (v, n) => v?.trim().slice(0, n) || null;

/**
 * Where a visit came from: our own campaign label (utm_*) when the link has one,
 * otherwise the site that sent it. Only the site's name: the rest of its address
 * can hold what somebody searched for.
 */
export function sourceOf(referrer = '', search = '', ownHost = '') {
  const q = new URLSearchParams(search);
  const campaign = [q.get('utm_medium'), q.get('utm_campaign')].map((v) => clip(v, 80)).filter(Boolean).join(' / ') || null;
  const tagged = clip(q.get('utm_source'), 80);
  if (tagged) return { source: `utm:${tagged}`, campaign };
  let host = '';
  try { host = new URL(referrer).hostname.replace(/^www\./, ''); } catch { /* typed, bookmark or an app */ }
  // Our own page before this one: the same visit goes on.
  if (host && host === ownHost.replace(/^www\./, '')) return { source: null, campaign: null };
  return { source: clip(host, 80) ?? 'direct', campaign };
}

/** A page's address without ids, so that one offer does not become one line in the statistics. */
export const routeOf = (path) => path.replace(/[0-9a-f]{8}-[0-9a-f-]{27,}/gi, ':id').slice(0, 64);
