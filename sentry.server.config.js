import * as Sentry from "@sentry/nextjs";
import { cleanEvent } from "./src/lib/sentry-clean.js";

Sentry.init({
  dsn: process.env.SENTRY_DSN,
  beforeSend: cleanEvent,
  debug: false,
  // requireAdmin() refusing somebody who is not the admin (lib/session): the
  // actions are open to the internet, and each try took one of the free plan's
  // error reports.
  ignoreErrors: [/^Unauthorized$/],
});
