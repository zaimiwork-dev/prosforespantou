import { describe, expect, it } from 'vitest';
import { deviceOf, routeOf, sourceOf } from './visit-facts';

const ANDROID = 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Mobile Safari/537.36';
const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.1 Mobile/15E148 Safari/604.1';
const MAC = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.1 Safari/605.1.15';
const EDGE = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36 Edg/143.0.0.0';

describe('deviceOf', () => {
  it('believes the browser’s own answer over the fixed «Android 10»', () => {
    expect(deviceOf(ANDROID, { model: 'SM-A546B', platformVersion: '16.0.0' })).toEqual({ kind: 'phone', system: 'Android 16', browser: 'Chrome 143', model: 'SM-A546B' });
    expect(deviceOf(ANDROID).system).toBe('Android');
    expect(deviceOf(ANDROID.replace('10; K', '14; SM-X200').replace(' Mobile', ''))).toMatchObject({ kind: 'tablet', system: 'Android 14' });
  });
  it('tells an iPad from a Mac', () => {
    expect(deviceOf(IPHONE)).toEqual({ kind: 'phone', system: 'iOS 26', browser: 'Safari 26', model: null });
    expect(deviceOf(MAC, {}, 5)).toMatchObject({ kind: 'tablet', system: 'iOS 26' });
    expect(deviceOf(MAC, {}, 0)).toMatchObject({ kind: 'computer', system: 'macOS' });
  });
  it('names the browser itself, not the one it is built on', () => {
    expect(deviceOf(EDGE, { platformVersion: '15.0.0' })).toMatchObject({ kind: 'computer', system: 'Windows 11', browser: 'Edge 143' });
    expect(deviceOf(EDGE, { platformVersion: '10.0.0' }).system).toBe('Windows 10');
    expect(deviceOf(EDGE).system).toBe('Windows');
    expect(deviceOf(ANDROID.replace('Chrome/', 'SamsungBrowser/29.0 Chrome/')).browser).toBe('Samsung Internet 29');
    expect(deviceOf(`${IPHONE} Instagram 410.0.0`).browser).toBe('Instagram 410');
  });
  it('says nothing about what it does not know', () => {
    expect(deviceOf('')).toEqual({ kind: 'computer', system: null, browser: null, model: null });
  });
});

describe('sourceOf', () => {
  const us = 'prosforespantou.gr';
  it('keeps the site’s name, never what was searched there', () => {
    expect(sourceOf('https://www.google.com/search?q=γάλα', '', us)).toEqual({ source: 'google.com', campaign: null });
  });
  it('prefers our own campaign label', () => {
    expect(sourceOf('https://l.facebook.com/', '?utm_source=facebook&utm_medium=post&utm_campaign=launch', us)).toEqual({ source: 'utm:facebook', campaign: 'post / launch' });
  });
  it('is not a new visit from one of our own pages', () => {
    expect(sourceOf(`https://www.${us}/deals`, '', us).source).toBeNull();
  });
  it('calls everything else direct', () => {
    expect(sourceOf('', '', us)).toEqual({ source: 'direct', campaign: null });
  });
});

it('one line in the statistics for all offers', () => {
  expect(routeOf('/offer/3f2b8c1e-1111-4222-8333-444455556666')).toBe('/offer/:id');
});
