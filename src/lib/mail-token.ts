import { z } from 'zod';

/** The secret of a link in our emails. Anything else (a link cut in half by the
 *  mail program, a token given twice) is null, instead of an error from the
 *  uuid column. */
export function mailToken(value: unknown): string | null {
  const parsed = z.string().trim().uuid().safeParse(value);
  return parsed.success ? parsed.data : null;
}
