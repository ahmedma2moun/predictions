import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { UnexpectedPageError, looksLikeChallenge, parseListingPage, parseMatchPage } from '../src/parse.js';

const fixture = (n: string) => readFileSync(new URL(`./fixtures/${n}`, import.meta.url), 'utf8');

describe('parseListingPage', () => {
  const { events, tabs } = parseListingPage(fixture('listing-page.html'));
  const byPath = (frag: string) => events.find(e => e.path.includes(frag))!;

  it('reads the day tabs', () => {
    expect(tabs).toEqual(['/football/', '/football/tomorrow/', '/football/thursday/']);
  });

  it('returns only two-team fixtures with a valid UTC kickoff', () => {
    expect(events.map(e => `${e.home} v ${e.away}`)).toEqual([
      'Mansfield Town v Leyton Orient', 'Inter Milan v Lazio', 'Sporting Lisbon v Estoril',
    ]);
    expect(byPath('inter-milan').kickoffUtc).toBe('2026-12-22T20:00:00.000Z');
    expect(byPath('inter-milan').path).toBe('/football/italian-super-cup-supercoppa/inter-milan-vs-lazio/');
  });

  it('takes the channel name from the tag text only and keeps the country code', () => {
    expect(byPath('inter-milan').channels).toEqual([
      { country: 'BA', name: 'Arena Premium 2 BiH' },
      { country: 'HR', name: 'Arena Sport 1 Hrvatska' },
      { country: 'PL', name: 'Polsat Sport 1' },
      { country: 'SA', name: 'MBC Action' },
      { country: 'RS', name: 'Arena Premium 2 Srbija' },
    ]);
  });

  it('drops radio, highlights, status notes and duplicates', () => {
    expect(byPath('mansfield').channels).toEqual([{ country: 'GB', name: 'Sky Sports+ [via APP]' }]);
    expect(byPath('sporting').channels).toEqual([{ country: 'RS', name: 'Arena Sport 2 Srbija' }]);
  });

  it('throws on an unknown layout', () => {
    expect(() => parseListingPage('<html><body>hi</body></html>')).toThrow(UnexpectedPageError);
  });
});

describe('parseMatchPage', () => {
  it('reads TV channels with their country and drops radio and highlights', () => {
    expect(parseMatchPage(fixture('match-page.html'))).toEqual([
      { country: 'BA', name: 'Arena Premium 1 BiH' },
      { country: 'QA', name: 'beIN Sports MENA 1' },
      { country: 'AL', name: 'SuperSport 2 Albania' },
    ]);
  });

  it('throws on an unknown layout', () => {
    expect(() => parseMatchPage('<html><body>hi</body></html>')).toThrow(UnexpectedPageError);
  });
});

describe('looksLikeChallenge', () => {
  it('detects bot-check pages', () => {
    expect(looksLikeChallenge('<title>Just a moment...</title>')).toBe(true);
    expect(looksLikeChallenge(fixture('listing-page.html'))).toBe(false);
  });
});
