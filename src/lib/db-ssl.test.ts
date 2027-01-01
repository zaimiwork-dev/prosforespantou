import { X509Certificate } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { dbSsl, SUPABASE_ROOT } from './db-ssl';

describe('dbSsl', () => {
  it('Supabase must prove who it is; a database on this PC needs no certificate', () => {
    for (const url of ['postgresql://u:p@aws-0-eu-west-1.pooler.supabase.com:6543/postgres?pgbouncer=true', 'postgresql://u:p@db.abc.supabase.co:5432/postgres']) {
      expect(dbSsl(url)).toEqual({ ca: SUPABASE_ROOT, rejectUnauthorized: true });
    }
    expect(dbSsl('postgresql://u:p@localhost:5432/postgres')).toBeUndefined();
    expect(dbSsl('')).toBeUndefined();
  });

  it('the certificate is a root of Supabase with more than a year to go', () => {
    const c = new X509Certificate(SUPABASE_ROOT);
    expect(c.subject).toContain('CN=Supabase Root 2021 CA');
    expect(c.ca && c.verify(c.publicKey)).toBe(true);
    expect(new Date(c.validTo).getTime() - Date.now()).toBeGreaterThan(365 * 86_400_000);
  });

  it('every script that opens the database itself uses it', () => {
    const dir = 'src/scripts';
    const own = readdirSync(dir).filter((f) => f.endsWith('.mjs')).map((f) => [f, readFileSync(`${dir}/${f}`, 'utf8')])
      .filter(([, text]) => /new pg\.(Client|Pool)\(/.test(text));
    expect(own.length).toBeGreaterThan(10);
    expect(own.filter(([, text]) => !text.includes('ssl: dbSsl()')).map(([f]) => f)).toEqual([]);
  });
});
