import { expect, it } from 'vitest';
import { mailToken } from './mail-token';

const TOKEN = '3f0c1f6e-8a4e-4f0e-9d53-1c1f8a5f2b11';

it('takes a whole token and nothing else', () => {
  expect(mailToken(TOKEN)).toBe(TOKEN);
  for (const bad of [TOKEN.slice(0, -1), '', null, undefined, [TOKEN, TOKEN], 'undefined']) expect(mailToken(bad)).toBeNull();
});
