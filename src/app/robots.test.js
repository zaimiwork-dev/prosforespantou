import { describe, expect, it } from 'vitest';
import robots from './robots';

const ruleFor = (name) => {
  const { rules } = robots();
  return rules.find((r) => [r.userAgent].flat().includes(name)) ?? rules.find((r) => r.userAgent === '*');
};

describe('robots.txt', () => {
  it('keeps the offer pages open to searches and to the previews of a shared link', () => {
    for (const name of ['Googlebot', 'bingbot', 'OAI-SearchBot', 'facebookexternalhit']) {
      expect(ruleFor(name).disallow).toEqual(['/api/', '/admin']);
    }
  });

  it('closes them to the robots that read for AI models, and repeats the private paths', () => {
    // A robot with its own block does not read the one for «*».
    for (const name of ['GPTBot', 'meta-webindexer', 'meta-externalagent']) {
      expect(ruleFor(name).disallow).toEqual(expect.arrayContaining(['/api/', '/admin', '/offer/', '/deals?']));
    }
  });
});
