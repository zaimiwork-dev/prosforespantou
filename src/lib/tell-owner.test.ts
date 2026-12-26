import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Trouble } from './alarm';

const mails: { subject: string }[] = [];
let accepts = true;
vi.mock('./email.ts', () => ({
  sendOwnerMail: async (m: { subject: string }) => {
    if (accepts) mails.push(m);
    return accepts ? { ok: true } : { ok: false, error: 'OWNER_EMAIL is not set' };
  },
}));
const { tellOwner } = await import('./tell-owner');

const trouble: Trouble = { id: 'app:silent', title: 'The app does not answer', text: 'T', todo: 'D' };
const at = (h: number) => new Date(Date.parse('2026-12-24T11:00:00Z') + h * 3_600_000);
let saved: string | null;
let writes: number;
const db = {
  scraperState: {
    findUnique: async () => (saved === null ? null : { value: saved }),
    upsert: async (a: { update: { value: string } }) => { saved = a.update.value; writes++; },
  },
};

describe('tellOwner', () => {
  beforeEach(() => { mails.length = 0; accepts = true; saved = null; writes = 0; });

  it('writes once when it starts and once when it is over', async () => {
    await tellOwner(db, [trouble], ['app'], at(0));
    await tellOwner(db, [trouble], ['app'], at(6));
    await tellOwner(db, [], ['app'], at(24));
    await tellOwner(db, [], ['app'], at(30));
    expect(mails.map((m) => m.subject)).toEqual(['The app does not answer', 'Solved: The app does not answer']);
    expect(saved).toBe('{}');
    expect(writes).toBe(2);
  });

  it('a message that did not go out is an error, and goes out the next time', async () => {
    accepts = false;
    expect((await tellOwner(db, [trouble], ['app'], at(0))).error).toBe('OWNER_EMAIL is not set');
    accepts = true;
    expect(await tellOwner(db, [trouble], ['app'], at(6))).toMatchObject({ mail: { subject: 'The app does not answer' } });
    expect(mails).toHaveLength(1);
  });

  it('a dry run sends and remembers nothing', async () => {
    const { mail } = await tellOwner(db, [trouble], ['app'], at(0), true);
    expect(mail?.subject).toBe('The app does not answer');
    expect([mails.length, writes]).toEqual([0, 0]);
  });

  it('nothing to say, nothing written', async () => {
    expect(await tellOwner(db, [], ['app'], at(0))).toEqual({ mail: null });
    expect(writes).toBeLessThanOrEqual(1);
    expect(mails).toHaveLength(0);
  });
});
