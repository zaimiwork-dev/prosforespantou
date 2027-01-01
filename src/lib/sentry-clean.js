// What our error log (Sentry) may be told: the error, not the person. No body, cookie, header
// or IP address, nothing after the «?» of an address, no phone's code and no email inside the
// error's words. All three sentry.*.config.js send through this, and none sends traces.
const PHONE = /\/devices\/[0-9a-f-]{36}/gi;
const EMAIL = /[\w.+-]+@[\w-]+(\.[\w-]+)+/g;
const words = (text) => (typeof text === 'string' ? text.replace(EMAIL, '[email]').replace(PHONE, '/devices/[id]') : text);
const address = (text) => (typeof text === 'string' ? text.replace(PHONE, '/devices/[id]').replace(/\?.*$/s, '') : text);

export function cleanEvent(event) {
  const { request } = event;
  if (request) {
    const agent = request.headers?.['User-Agent'] ?? request.headers?.['user-agent'];
    event.request = { method: request.method, url: address(request.url), ...(agent ? { headers: { 'User-Agent': agent } } : {}) };
  }
  delete event.user;
  if (event.message) event.message = words(event.message);
  for (const e of event.exception?.values ?? []) e.value = words(e.value);
  if (event.transaction) event.transaction = address(event.transaction);
  for (const { data } of event.breadcrumbs ?? []) {
    if (!data) continue;
    for (const k of ['url', 'from', 'to']) if (data[k]) data[k] = address(data[k]);
    delete data['http.query'];
  }
  return event;
}
