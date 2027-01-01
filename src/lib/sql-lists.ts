// «WHERE id IN ($1, $2, … $500)» → «WHERE id = ANY($1)», the list as one value.
//
// Prisma writes a list as one placeholder per item, so a list of 41 and one of 42
// are two different questions to the database. Postgres keeps every question it was
// ever asked in a record book (pg_stat_statements): on 2027-01-01 it held 4,827
// entries and 21,6 MB of text, one of them 184 KB long. Supabase's own monitor reads
// the whole book again and again. On a rested database that takes half a second; once
// its small allowance of processor time is used up it takes 10 to 30 s, and every
// question of a NEW length waits in line for it: searches needed 10 s and more.
//
// The two forms mean the same, NULLs included, and Postgres plans them the same way
// (14 real questions asked both ways on 2027-01-01: the same answers).
// Only lists made of placeholders alone are touched; everything else stays as it was.
import pg from 'pg';

const LIST = /(\bNOT\s+)?\bIN\s*\((\s*\$\d+(?:\s*,\s*\$\d+)*\s*)\)/gi;
const PLACE = /\$(\d+)/g;
// A «$1» inside a quoted text is not a placeholder: such a statement is left alone.
const QUOTED_PLACE = /'[^']*\$\d[^']*'|\$\$/;

export function listsAsOne(text: string, values: readonly unknown[]): { text: string; values: unknown[] } | null {
  if (values.length === 0 || !/\bIN\s*\(\s*\$/i.test(text) || QUOTED_PLACE.test(text)) return null;
  const out: unknown[] = [];
  // A value asked for in two places stays one value: «GROUP BY $3» must still be the «$3» of the SELECT.
  const moved = new Map<number, number>();
  const single = (piece: string) => piece.replace(PLACE, (_, n) => {
    const from = Number(n);
    if (!moved.has(from)) moved.set(from, out.push(values[from - 1]));
    return `$${moved.get(from)}`;
  });
  let done = '', at = 0;
  for (const m of text.matchAll(LIST)) {
    done += single(text.slice(at, m.index));
    const items = [...m[2].matchAll(PLACE)].map((p) => values[Number(p[1]) - 1]);
    done += `${m[1] ? '<> ALL' : '= ANY'}($${out.push(items)})`;
    at = m.index + m[0].length;
  }
  return at === 0 ? null : { text: done + single(text.slice(at)), values: out };
}

/** The connection every Prisma client of ours uses (lib/prisma.ts). */
export class ListClient extends pg.Client {
  // pg's own `query` has many forms; only the one Prisma uses ({ text, values }) is read here.
  query(config: any, ...rest: any[]): any {
    if (config && typeof config === 'object' && typeof config.text === 'string' && Array.isArray(config.values) && typeof config.submit !== 'function') {
      const one = listsAsOne(config.text, config.values);
      if (one) return (super.query as any)({ ...config, ...one }, ...rest);
    }
    return (super.query as any)(config, ...rest);
  }
}
