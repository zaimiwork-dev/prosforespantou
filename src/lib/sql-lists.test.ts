import { describe, it, expect } from 'vitest';
import { listsAsOne } from './sql-lists';

describe('listsAsOne: a list is one value, so its length does not make a new question', () => {
  it('the same text for any length', () => {
    const ask = (n: number) => listsAsOne(
      `SELECT "id" FROM "products" WHERE ("active" = $1 AND "id" IN (${Array.from({ length: n }, (_, i) => `$${i + 2}`).join(',')})) LIMIT $${n + 2} OFFSET $${n + 3}`,
      [true, ...Array.from({ length: n }, (_, i) => `p${i}`), 20, 0])!;
    expect(ask(3).text).toBe('SELECT "id" FROM "products" WHERE ("active" = $1 AND "id" = ANY($2)) LIMIT $3 OFFSET $4');
    expect(ask(3).values).toEqual([true, ['p0', 'p1', 'p2'], 20, 0]);
    expect(ask(500).text).toBe(ask(1).text);
  });
  it('NOT IN, and two lists in one question', () => {
    expect(listsAsOne('SELECT 1 FROM t WHERE a NOT IN ($1,$2) AND b IN ($3, $4) AND c > $5', ['x', null, 1, 2, 9])).toEqual({
      text: 'SELECT 1 FROM t WHERE a <> ALL($1) AND b = ANY($2) AND c > $3', values: [['x', null], [1, 2], 9],
    });
  });
  it('a value used twice stays one value', () => {
    expect(listsAsOne('SELECT date_trunc($1, d) FROM t WHERE id IN ($2,$3) GROUP BY date_trunc($1, d)', ['day', 'a', 'b'])).toEqual({
      text: 'SELECT date_trunc($1, d) FROM t WHERE id = ANY($2) GROUP BY date_trunc($1, d)', values: ['day', ['a', 'b']],
    });
  });
  it('leaves alone what is not a plain list', () => {
    expect(listsAsOne('SELECT 1 FROM t WHERE id = ANY($1)', [['a']])).toBeNull();
    expect(listsAsOne('SELECT 1 FROM t WHERE id IN (SELECT x FROM u WHERE y = $1)', ['a'])).toBeNull();
    expect(listsAsOne('SELECT 1 FROM t WHERE (a, b) IN (($1,$2),($3,$4))', [1, 2, 3, 4])).toBeNull();
    expect(listsAsOne('SELECT 1 FROM t WHERE id IN ($1, lower($2))', ['a', 'B'])).toBeNull();
    expect(listsAsOne("SELECT 'costs $1' FROM t WHERE id IN ($1,$2)", ['a', 'b'])).toBeNull();
    expect(listsAsOne('SELECT 1', [])).toBeNull();
  });
});
