import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ findUnique: vi.fn(), findMany: vi.fn(), replace: vi.fn(), matches: vi.fn() }));
vi.mock('@/lib/repositories/match-repository', () => ({ MatchRepository: { findUnique: mocks.findUnique, findMany: mocks.matches } }));
vi.mock('@/lib/repositories/match-channel-repository', () => ({
  MatchChannelRepository: { findMany: mocks.findMany, replaceForMatch: mocks.replace },
}));
vi.mock('@/lib/logger', () => ({ logger: { info: vi.fn(), error: vi.fn() } }));

import { channelSatellite, isWantedChannel } from '@/lib/match-channel-countries';
import { getMatchChannels, getTomorrowsExternalIds, groupChannels, refreshMatchChannels } from '@/lib/services/match-channel-service';

const match = {
  id: 5, status: 'scheduled', homeTeamName: 'Inter', awayTeamName: 'Lazio',
  kickoffTime: new Date(Date.now() + 3 * 60 * 60 * 1000),
};
const fetchMock = vi.fn();

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubGlobal('fetch', fetchMock);
  vi.stubEnv('CHANNELS_API_URL', 'https://channels.example.invalid/');
  vi.stubEnv('CHANNELS_API_SECRET', 's3cret');
  mocks.findUnique.mockResolvedValue(match);
  mocks.replace.mockResolvedValue(undefined);
  mocks.findMany.mockResolvedValue([]);
});
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

const reply = (body: unknown, ok = true, status = 200) =>
  fetchMock.mockResolvedValue({ ok, status, json: async () => body });

it('is off when the env vars are unset', async () => {
  vi.stubEnv('CHANNELS_API_URL', '');
  expect(await refreshMatchChannels(5)).toEqual({ outcome: 'disabled' });
  expect(fetchMock).not.toHaveBeenCalled();
});

it('replaces stored rows on ok, keeping only wanted channels', async () => {
  reply({ status: 'ok', channels: [
    { country: 'EG', name: ' beIN Sports MENA 1 ', source: 'whichchannel', sourceUrl: 'https://x/y' },
    { country: 'FR', name: 'DAZN', source: 'whichchannel' },
  ] });
  expect(await refreshMatchChannels(5)).toMatchObject({ outcome: 'replaced' });
  expect(mocks.replace).toHaveBeenCalledWith(5, [
    { matchId: 5, countryCode: 'EG', name: 'beIN Sports MENA 1', source: 'whichchannel', sourceUrl: 'https://x/y' },
  ]);
  const [url, init] = fetchMock.mock.calls[0];
  expect(url).toBe('https://channels.example.invalid/channels');
  expect(init.headers.Authorization).toBe('Bearer s3cret');
});

it.each([
  ['blocked', { status: 'blocked', channels: [] }, 'blocked'],
  ['not_found', { status: 'not_found', channels: [] }, 'no_channels'],
  ['ok but empty', { status: 'ok', channels: [] }, 'no_channels'],
  ['ok but only unwanted channels', { status: 'ok', channels: [{ country: 'FR', name: 'DAZN', source: 's' }] }, 'no_channels'],
])('keeps stored rows when the API says %s', async (_n, body, outcome) => {
  reply(body);
  expect(await refreshMatchChannels(5)).toEqual({ outcome });
  expect(mocks.replace).not.toHaveBeenCalled();
});

it('throws on API errors so QStash retries, without touching stored rows', async () => {
  reply({ status: 'error', channels: [] });
  await expect(refreshMatchChannels(5)).rejects.toThrow();
  reply({}, false, 502);
  await expect(refreshMatchChannels(5)).rejects.toThrow();
  expect(mocks.replace).not.toHaveBeenCalled();
});

it('skips matches that already kicked off, even if still marked scheduled', async () => {
  mocks.findUnique.mockResolvedValueOnce({ ...match, kickoffTime: new Date(Date.now() - 60_000) });
  expect(await refreshMatchChannels(5)).toEqual({ outcome: 'skipped_past' });
  expect(fetchMock).not.toHaveBeenCalled();
  expect(mocks.replace).not.toHaveBeenCalled();
});

it('keeps Saudi Arabia and Egypt channels', async () => {
  reply({ status: 'ok', channels: [
    { country: 'SA', name: 'beIN Sports MENA 2', source: 'wheretowatchsports' },
    { country: 'EG', name: 'Canal+ Sport Polska', source: 'wheretowatchsports' },
  ] });
  expect(await refreshMatchChannels(5)).toMatchObject({ outcome: 'replaced' });
  expect(mocks.replace.mock.calls[0][1].map((r: { countryCode: string }) => r.countryCode)).toEqual(['SA', 'EG']);
});

it('skips finished matches and unknown matches', async () => {
  mocks.findUnique.mockResolvedValueOnce({ ...match, status: 'finished' });
  expect(await refreshMatchChannels(5)).toEqual({ outcome: 'skipped_status' });
  mocks.findUnique.mockResolvedValueOnce(null);
  expect(await refreshMatchChannels(5)).toEqual({ outcome: 'match_not_found' });
  expect(fetchMock).not.toHaveBeenCalled();
});

it('groups by country name order with sorted, unique names', async () => {
  expect(groupChannels([
    { countryCode: 'PL', name: 'Polsat' }, { countryCode: 'AL', name: 'Tring' },
    { countryCode: 'AL', name: 'Arena' }, { countryCode: 'AL', name: 'Arena' },
  ])).toEqual([
    { countryCode: 'AL', names: ['Arena', 'Tring'], satellites: { Arena: 'Eutelsat 16', Tring: 'Eutelsat 16' } },
    { countryCode: 'PL', names: ['Polsat'], satellites: { Polsat: 'Hotbird' } },
  ]);
  mocks.findMany.mockResolvedValue([]);
  expect(await getMatchChannels(5)).toEqual([]);
});

it('passes a custom timeout to the channels API request', async () => {
  reply({ status: 'not_found', channels: [] });
  await refreshMatchChannels(5, { timeoutMs: 1234 });
  expect(fetchMock.mock.calls[0][1].signal).toBeInstanceOf(AbortSignal);
});

it.each([
  ['Arena Premium 1 BiH', true], ['Arenasport 2', true], ['Tring Sport 1', true], ['beIN Connect MENA', true], ['beIN MENA 4K UHD', true],
  ['beIN Sports MENA 1', true], ['beIN Sports MENA English 1', true],
  ['Canal+ Extra 1 Polska', true], ['Polsat Sport 1', true], ['SuperSport 2 Albania', true], ['Super Sport 1 Albania', true],
  ['SuperSport Premier League', false],
  ['CANAL+ Sport 2 Polska', true], ['Canal+ France', false], ['Canal+ Sport Cesko', false], ['Polska Canal', false],
  ['beIN Connect Türkiye', false], ['beIN Sports 1', false], ['Canale 5', false], ['MBC 1', false], ['DAZN', false],
])('wanted channel %s: %s', (name, wanted) => {
  expect(isWantedChannel(name)).toBe(wanted);
});

it("returns only the matches on tomorrow's Cairo date", async () => {
  mocks.matches.mockResolvedValue([
    { externalId: 1, kickoffTime: new Date('2026-12-26T17:30:00Z') }, // today
    { externalId: 2, kickoffTime: new Date('2026-12-26T22:30:00Z') }, // 00:30 on the 27th in Cairo
    { externalId: 3, kickoffTime: new Date('2026-12-27T19:00:00Z') },
    { externalId: 4, kickoffTime: new Date('2026-12-27T22:30:00Z') }, // the 28th in Cairo
  ]);
  expect(await getTomorrowsExternalIds(new Date('2026-12-26T06:00:00Z'))).toEqual([2, 3]);
});

it('reports only the channels that were not stored before', async () => {
  mocks.findMany.mockResolvedValue([{ countryCode: 'QA', name: 'beIN Sports MENA 1' }]);
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({ status: 'ok', channels: [
    { country: 'QA', name: 'beIN Sports MENA 1', source: 'wheretowatchsports' },
    { country: 'QA', name: 'beIN Sports MENA 2', source: 'wheretowatchsports' },
  ] }))));
  expect(await refreshMatchChannels(5)).toEqual({ outcome: 'replaced', added: ['beIN Sports MENA 2'] });
});

it.each([
  ['Arena Sport 1 Hrvatska', 'Eutelsat 16'], ['Tring Sport 1', 'Eutelsat 16'], ['SuperSport 2 Albania', 'Eutelsat 16'],
  ['Canal+ Extra 1 Polska', 'Hotbird'], ['Polsat Sport 1', 'Hotbird'], ['Eleven Sports 1 Polska', 'Hotbird'],
  ['beIN Sports MENA 1', 'Nilesat'], ['DAZN', null],
])('satellite of %s: %s', (name, satellite) => {
  expect(channelSatellite(name)).toBe(satellite);
});
