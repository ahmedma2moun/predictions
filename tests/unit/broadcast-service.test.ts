import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ findUnique: vi.fn() }));
vi.mock('@/lib/repositories/match-repository', () => ({ MatchRepository: { findUnique: mocks.findUnique } }));
import { normalizeTeamName, fetchTvListings } from '@/lib/football/providers/thesportsdb-tv';
import { getMatchBroadcasts } from '@/lib/services/broadcast-service';

const tvEvents = {
  tvevents: [
    { idEvent: '1', strEvent: 'Arsenal vs Chelsea', strHomeTeam: 'Arsenal', strAwayTeam: 'Chelsea', strChannel: 'Sky Sports', strCountry: 'United Kingdom', strLogo: 'https://x/sky.png' },
    { idEvent: '1', strEvent: 'Arsenal vs Chelsea', strHomeTeam: 'Arsenal', strAwayTeam: 'Chelsea', strChannel: 'Sky Sports', strCountry: 'United Kingdom' },
    { idEvent: '1', strEvent: 'Arsenal vs Chelsea', strHomeTeam: 'Arsenal', strAwayTeam: 'Chelsea', strChannel: 'beIN Sports 1', strCountry: 'Egypt' },
    { idEvent: '2', strEvent: 'Spurs vs Everton', strChannel: 'Other', strCountry: 'Egypt' },
  ],
};

beforeEach(() => {
  vi.stubEnv('THESPORTSDB_API_KEY', 'test');
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, text: async () => JSON.stringify(tvEvents) }));
});
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); vi.resetAllMocks(); });

it('normalizes club suffixes, accents and punctuation', () => {
  expect(normalizeTeamName('Atlético Madrid FC')).toBe('atletico madrid');
  expect(normalizeTeamName('Manchester United')).toBe(normalizeTeamName('Manchester United FC'));
});

it('returns de-duplicated channels for the matching fixture only', async () => {
  const out = await fetchTvListings({ date: '2026-10-10', homeTeamName: 'Arsenal FC', awayTeamName: 'Chelsea FC' });
  expect(out).toEqual([
    { channel: 'Sky Sports', country: 'United Kingdom', logo: 'https://x/sky.png' },
    { channel: 'beIN Sports 1', country: 'Egypt', logo: null },
  ]);
});

it('service: unknown match → null; finished or custom match → empty without calling upstream', async () => {
  mocks.findUnique.mockResolvedValueOnce(null);
  expect(await getMatchBroadcasts(1)).toBeNull();
  mocks.findUnique.mockResolvedValueOnce({ externalId: null, kickoffTime: new Date(), homeTeamName: 'A', awayTeamName: 'B', status: 'scheduled' });
  expect(await getMatchBroadcasts(2)).toEqual({ channels: [] });
  mocks.findUnique.mockResolvedValueOnce({ externalId: 9, kickoffTime: new Date(), homeTeamName: 'A', awayTeamName: 'B', status: 'finished' });
  expect(await getMatchBroadcasts(3)).toEqual({ channels: [] });
  expect(fetch).not.toHaveBeenCalled();
});

it('service: upstream failure degrades to an empty list', async () => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 500, statusText: 'x', text: async () => '' }));
  mocks.findUnique.mockResolvedValueOnce({ externalId: 9, kickoffTime: new Date('2026-10-10T14:00:00Z'), homeTeamName: 'A', awayTeamName: 'B', status: 'scheduled' });
  expect(await getMatchBroadcasts(4)).toEqual({ channels: [] });
});
