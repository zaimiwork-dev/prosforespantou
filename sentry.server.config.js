import * as Sentry from "@sentry/nextjs";

Sentry.init({
  dsn: process.env.SENTRY_DSN,
  tracesSampleRate: 1.0,
  debug: false,
  // requireAdmin() refusing somebody who is not the admin (lib/session): the
  // actions are open to the internet, and each try took one of the free plan's
  // error reports.
  ignoreErrors: [/^Unauthorized$/],
});
