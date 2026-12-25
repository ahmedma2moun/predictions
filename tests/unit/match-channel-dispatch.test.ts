import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ refresh: vi.fn(), after: vi.fn(), findUnique: vi.fn(), findMany: vi.fn() }));
vi.mock('@/lib/repositories/match-repository', () => ({ MatchRepository: { findUnique: mocks.findUnique, findMany: mocks.findMany } }));
vi.mock('@/lib/repositories/match-channel-repository', () => ({ MatchChannelRepository: {} }));
vi.mock('@/lib/logger', () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }));
vi.mock('@/lib/logging/with-api-logging', () => ({ withApiLogging: (_n: string, h: unknown) => h }));
vi.mock('next/server', async () => ({
  ...(await vi.importActual<object>('next/server')),
  after: (fn: () => Promise<void>) => mocks.after(fn),
}));

import { dispatchMatchChannelFetch } from '@/lib/match-channel-dispatch';
import { refreshChannelsForExternalIds } from '@/lib/services/match-channel-service';
import { POST } from '@/app/api/cron/match-channels/route';
import { NextRequest } from 'next/server';

const fetchMock = vi.fn();
beforeEach(() => {
  vi.resetAllMocks();
  vi.stubGlobal('fetch', fetchMock);
  vi.stubEnv('CHANNELS_API_URL', 'https://channels.example.invalid');
  vi.stubEnv('CHANNELS_API_SECRET', 'c');
  vi.stubEnv('NEXTAUTH_URL', 'https://app.example.invalid/');
  vi.stubEnv('CRON_SECRET', 'cron-secret');
});
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

it('dispatch posts the ids with the cron bearer and does not throw on timeout', async () => {
  fetchMock.mockRejectedValue(new Error('aborted'));
  await expect(dispatchMatchChannelFetch([1, 2], 'x')).resolves.toBeUndefined();
  const [url, init] = fetchMock.mock.calls[0];
  expect(url).toBe('https://app.example.invalid/api/cron/match-channels');
  expect(init.headers.Authorization).toBe('Bearer cron-secret');
  expect(JSON.parse(init.body)).toEqual({ externalIds: [1, 2] });
});

it('dispatch does nothing when the feature is off or there is nothing to send', async () => {
  await dispatchMatchChannelFetch([], 'x');
  vi.stubEnv('CHANNELS_API_URL', '');
  await dispatchMatchChannelFetch([1], 'x');
  expect(fetchMock).not.toHaveBeenCalled();
});

const req = (auth: string | null, body: unknown) => new NextRequest('https://app.example.invalid/api/cron/match-channels', {
  method: 'POST',
  headers: auth ? { authorization: auth } : {},
  body: JSON.stringify(body),
});

it('route rejects a missing or wrong secret', async () => {
  expect((await POST(req(null, { externalIds: [1] }))).status).toBe(401);
  expect((await POST(req('Bearer nope', { externalIds: [1] }))).status).toBe(401);
  expect(mocks.after).not.toHaveBeenCalled();
});

it('route validates the body', async () => {
  expect((await POST(req('Bearer cron-secret', { externalIds: ['a'] }))).status).toBe(400);
  expect((await POST(req('Bearer cron-secret', {}))).status).toBe(400);
});

it('route answers 202 immediately and defers the work to after()', async () => {
  const res = await POST(req('Bearer cron-secret', { externalIds: [1, 2] }));
  expect(res.status).toBe(202);
  expect(await res.json()).toEqual({ accepted: 2 });
  expect(mocks.after).toHaveBeenCalledTimes(1);
  expect(fetchMock).not.toHaveBeenCalled(); // nothing fetched before the response is sent
});

it('batch refresh keeps going after a failed match and counts outcomes', async () => {
  mocks.findUnique
    .mockResolvedValueOnce(null)                 // fixture 1: id lookup finds nothing
    .mockResolvedValueOnce({ id: 9 })            // fixture 2: id lookup
    .mockResolvedValueOnce({ id: 9, status: 'scheduled', homeTeamName: 'A', awayTeamName: 'B', kickoffTime: new Date(Date.now() + 3_600_000) });
  fetchMock.mockRejectedValue(new Error('down'));
  const r = await refreshChannelsForExternalIds([1, 2], { budgetMs: 60_000 });
  expect(r).toMatchObject({ attempted: 2, counts: { match_not_found: 1, failed: 1 } });
});

// ---- daily fetch-channels cron ----
it('fetch-channels cron rejects unauthenticated calls', async () => {
  const { GET } = await import('@/app/api/cron/fetch-channels/route');
  const res = await GET(new NextRequest('https://app.example.invalid/api/cron/fetch-channels'));
  expect(res.status).toBe(401);
});

it("fetch-channels cron dispatches tomorrow's matches and any upcoming one without channels", async () => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-12-26T06:00:00Z'));
  const { GET } = await import('@/app/api/cron/fetch-channels/route');
  mocks.findMany.mockResolvedValueOnce([
    { externalId: 11, kickoffTime: new Date('2026-12-27T12:30:00Z') },
    { externalId: 12, kickoffTime: new Date('2026-12-27T17:30:00Z') },
    { externalId: 13, kickoffTime: new Date('2026-12-26T14:00:00Z') },
  ]).mockResolvedValueOnce([{ externalId: 12 }, { externalId: 14 }]); // those without channels
  fetchMock.mockResolvedValue({ ok: true, status: 202 });
  const res = await GET(new NextRequest('https://app.example.invalid/api/cron/fetch-channels', {
    headers: { authorization: 'Bearer cron-secret' },
  }));
  vi.useRealTimers();
  expect((await res.json()).dispatched).toBe(3);
  const [tomorrows, missing] = mocks.findMany.mock.calls.map(c => c[0].where);
  expect(tomorrows.channels).toBeUndefined();
  expect(missing).toMatchObject({ status: 'scheduled', channels: { none: {} } });
  expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({ externalIds: [11, 12, 14] });
});

it('fetch-channels cron also accepts POST (QStash console default)', async () => {
  const { POST: postHandler } = await import('@/app/api/cron/fetch-channels/route');
  mocks.findMany.mockResolvedValue([]);
  const res = await postHandler(new NextRequest('https://app.example.invalid/api/cron/fetch-channels', {
    method: 'POST', headers: { authorization: 'Bearer cron-secret' },
  }));
  expect(res.status).toBe(200);
});

it('batch refresh names each looked-up match in its report', async () => {
  const kickoffTime = new Date('2026-12-26T17:30:00Z');
  mocks.findUnique.mockResolvedValue(null);
  mocks.findMany.mockResolvedValue([{ externalId: 1, homeTeamName: 'Hull City', awayTeamName: 'Liverpool', kickoffTime }]);
  const r = await refreshChannelsForExternalIds([1], { budgetMs: 60_000 });
  expect(r.matches).toEqual([{ homeTeamName: 'Hull City', awayTeamName: 'Liverpool', kickoffTime, outcome: 'match_not_found', added: [] }]);
});
