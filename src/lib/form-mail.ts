// How many emails our two open forms (the daily offers, «Ειδοποίησέ με») may send. Anybody can
// type any address there, and the daily email, the alerts and the owner's alarm leave from the
// same account: its day must not be used up by a form. Counted in the database, so that it holds
// whichever server answers: one row, the day's total and a mark per address, new every day.
import { createHash } from 'node:crypto';
import * as Sentry from '@sentry/nextjs';
import prisma from '@/lib/prisma';

export const FORM_MAILS_A_DAY = 60;
export const FORM_MAILS_TO_ONE = 3;
/** The same words whoever owns the address: the form must not tell who is on our list. */
export const NO_MORE_MAIL = 'Δεν στέλνουμε άλλο email σήμερα. Δες και στα ανεπιθύμητα, ή δοκίμασε αύριο.';

const KEY = 'mail.forms';
let told = '';

type Db = Pick<typeof prisma, '$queryRaw'>;

/** Takes one of today's emails to this address; false when there is none left. */
export async function formMailRoom(email: string, db: Db = prisma, key = KEY): Promise<boolean> {
  const day = new Date().toISOString().slice(0, 10);
  const who = createHash('sha256').update(`${day} ${email}`).digest('hex').slice(0, 16);
  // One statement: two requests at the same moment cannot both take the last one.
  const rows = await db.$queryRaw<{ total: number }[]>`
    INSERT INTO scraper_state AS s (key, value, updated_at)
    VALUES (${key}, jsonb_build_object('day', ${day}::text, 'total', 1, 'to', jsonb_build_object(${who}::text, 1))::text, now())
    ON CONFLICT (key) DO UPDATE SET updated_at = now(), value = CASE
      WHEN s.value::jsonb->>'day' IS DISTINCT FROM ${day}::text THEN EXCLUDED.value
      ELSE jsonb_build_object(
        'day', ${day}::text,
        'total', (s.value::jsonb->>'total')::int + 1,
        'to', (s.value::jsonb->'to') || jsonb_build_object(${who}::text, COALESCE((s.value::jsonb->'to'->>${who}::text)::int, 0) + 1)
      )::text END
    WHERE s.value::jsonb->>'day' IS DISTINCT FROM ${day}::text
       OR ((s.value::jsonb->>'total')::int < ${FORM_MAILS_A_DAY}::int
           AND COALESCE((s.value::jsonb->'to'->>${who}::text)::int, 0) < ${FORM_MAILS_TO_ONE}::int)
    RETURNING (value::jsonb->>'total')::int AS total`;
  if (rows[0]?.total === FORM_MAILS_A_DAY && told !== day) {
    told = day;
    Sentry.captureMessage(`forms: today's ${FORM_MAILS_A_DAY} emails are used up`, 'warning');
  }
  return rows.length > 0;
}
