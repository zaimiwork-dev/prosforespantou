import { expect, it } from 'vitest';
import { wrapTab } from './use-dialog-focus';

it('Tab goes round inside an open panel', () => {
  const [close, add, link] = ['close', 'add', 'link'];
  const items = [close, add, link];
  expect(wrapTab(items, link, false)).toBe(close);
  expect(wrapTab(items, close, true)).toBe(link);
  // The panel itself has the focus right after it opens.
  expect(wrapTab(items, 'panel', true)).toBe(link);
  expect(wrapTab(items, 'panel', false)).toBeNull();
  expect(wrapTab(items, add, false)).toBeNull();
  expect(wrapTab([], 'panel', false)).toBeNull();
});
