import { describe, expect, it } from 'vitest';
import { findEvent, nearMisses, normalizeTeam } from '../src/match.js';

const events = [
  { home: 'Inter Milan', away: 'Lazio', kickoffUtc: '2026-12-22T20:00:00.000Z', path: '/a/' },
  { home: 'Sporting Lisbon', away: 'Estoril', kickoffUtc: '2026-12-22T20:45:00.000Z', path: '/b/' },
];

describe('normalizeTeam', () => {
  it('lowercases, strips accents, punctuation and club-type tokens', () => {
    expect(normalizeTeam('Atlético  Madrid')).toBe('atl madrid');
    expect(normalizeTeam('FC Porto')).toBe('porto');
  });
  it('applies aliases', () => {
    expect(normalizeTeam('FC Internazionale Milano')).toBe('inter');
    expect(normalizeTeam('Inter Milan')).toBe('inter');
  });
});

describe('findEvent', () => {
  it('matches the provider names to the site names', () => {
    expect(findEvent(events, { home: 'FC Internazionale Milano', away: 'Lazio', kickoffUtc: '2026-12-22T20:00:00Z' })?.path).toBe('/a/');
    expect(findEvent(events, { home: 'Sporting CP', away: 'Estoril', kickoffUtc: '2026-12-22T20:45:00Z' })?.path).toBe('/b/');
  });
  it('matches by aliased names and exact kickoff', () => {
    expect(findEvent(events, { home: 'FC Internazionale Milano', away: 'SS Lazio'.replace('SS ', ''), kickoffUtc: '2026-12-22T20:00:00Z' })?.path).toBe('/a/');
  });
  it('accepts a 15-minute drift but not more', () => {
    expect(findEvent(events, { home: 'Inter', away: 'Lazio', kickoffUtc: '2026-12-22T20:15:00Z' })).not.toBeNull();
    expect(findEvent(events, { home: 'Inter', away: 'Lazio', kickoffUtc: '2026-12-22T20:16:00Z' })).toBeNull();
  });
  it('requires both teams, in order', () => {
    expect(findEvent(events, { home: 'Lazio', away: 'Inter', kickoffUtc: '2026-12-22T20:00:00Z' })).toBeNull();
    expect(findEvent(events, { home: 'Inter', away: 'Roma', kickoffUtc: '2026-12-22T20:00:00Z' })).toBeNull();
  });
  it('returns null for an invalid kickoff', () => {
    expect(findEvent(events, { home: 'Inter', away: 'Lazio', kickoffUtc: 'nope' })).toBeNull();
  });
});

describe('nearMisses', () => {
  it('lists fixtures sharing a team first, then same kick-off', () => {
    const req = { home: 'Estoril', away: 'Nobody', kickoffUtc: '2026-12-22T20:00:00Z' };
    expect(nearMisses(events, req).map(e => e.path)).toEqual(['/b/', '/a/']);
  });
});
