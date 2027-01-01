import * as Sentry from "@sentry/nextjs";
import { cleanEvent } from "./src/lib/sentry-clean.js";

Sentry.init({
  dsn: process.env.NEXT_PUBLIC_SENTRY_DSN,
  beforeSend: cleanEvent,
  debug: false,
});
