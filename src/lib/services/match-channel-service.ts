import { MatchRepository } from '@/lib/repositories/match-repository';
import { MatchChannelRepository } from '@/lib/repositories/match-channel-repository';
import { countryName, isWantedChannel, type GroupedChannels } from '@/lib/match-channel-countries';
import { logger } from '@/lib/logger';

const REQUEST_TIMEOUT_MS = 90_000; // Render free-tier cold starts can take a minute.

interface ChannelsApiChannel { country: string; name: string; source: string; sourceUrl?: string | null }
interface ChannelsApiResponse { status: 'ok' | 'not_found' | 'blocked' | 'error'; channels: ChannelsApiChannel[] }

export type RefreshOutcome =
  | 'disabled' | 'match_not_found' | 'skipped_status' | 'skipped_past' | 'replaced' | 'no_channels' | 'blocked' | 'error';

/** The feature is off unless both env vars are set. */
export function isChannelsFeatureEnabled(): boolean {
  return !!process.env.CHANNELS_API_URL && !!process.env.CHANNELS_API_SECRET;
}

/** Groups stored rows by country, ordered by country name, names sorted. */
export function groupChannels(rows: { countryCode: string; name: string }[]): GroupedChannels[] {
  const byCountry = new Map<string, string[]>();
  for (const r of rows) byCountry.set(r.countryCode, [...(byCountry.get(r.countryCode) ?? []), r.name]);
  return [...byCountry.keys()].sort((a, b) => countryName(a).localeCompare(countryName(b))).map(c => ({
    countryCode: c,
    names: [...new Set(byCountry.get(c)!)].sort((a, b) => a.localeCompare(b)),
  }));
}

/** Read-only: what user-facing routes use. Never calls the channels API. */
export async function getMatchChannels(matchId: number): Promise<GroupedChannels[]> {
  const rows = await MatchChannelRepository.findMany({
    where: { matchId },
    select: { countryCode: true, name: true },
  });
  return groupChannels(rows);
}

/**
 * Asks the channels API for a match's channels and replaces the stored rows.
 * A blocked/failed/empty answer deletes nothing.
 */
export async function refreshMatchChannels(
  matchId: number,
  opts: { timeoutMs?: number } = {},
): Promise<{ outcome: RefreshOutcome }> {
  if (!isChannelsFeatureEnabled()) return { outcome: 'disabled' };

  const match = await MatchRepository.findUnique({ where: { id: matchId } });
  if (!match) return { outcome: 'match_not_found' };
  if (match.status === 'finished' || match.status === 'cancelled') return { outcome: 'skipped_status' };
  // Only upcoming matches: never look up (or overwrite channels for) a match that has already kicked off.
  if (match.kickoffTime.getTime() <= Date.now()) return { outcome: 'skipped_past' };

  let body: ChannelsApiResponse;
  try {
    const res = await fetch(`${process.env.CHANNELS_API_URL!.replace(/\/$/, '')}/channels`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${process.env.CHANNELS_API_SECRET}`,
      },
      body: JSON.stringify({
        home: match.homeTeamName,
        away: match.awayTeamName,
        competition: null,
        kickoffUtc: match.kickoffTime.toISOString(),
      }),
      signal: AbortSignal.timeout(opts.timeoutMs ?? REQUEST_TIMEOUT_MS),
    });
    if (!res.ok) throw new Error(`channels API responded ${res.status}`);
    body = (await res.json()) as ChannelsApiResponse;
  } catch (e) {
    logger.error('[match-channels] channels API request failed:', {
      matchId, error: e instanceof Error ? e.message : String(e),
    });
    throw e; // let QStash retry
  }

  if (body.status === 'blocked') return { outcome: 'blocked' };
  if (body.status === 'error') throw new Error('channels API reported an error');

  const rows = (body.channels ?? [])
    .map(c => ({ ...c, country: c.country.toUpperCase(), name: c.name.trim() }))
    .filter(c => isWantedChannel(c.name))
    .map(c => ({
      matchId,
      countryCode: c.country,
      name: c.name,
      source: c.source,
      sourceUrl: c.sourceUrl ?? null,
    }));

  if (body.status !== 'ok' || rows.length === 0) return { outcome: 'no_channels' };

  await MatchChannelRepository.replaceForMatch(matchId, rows);
  return { outcome: 'replaced' };
}

/** Webhook entry point: QStash jobs carry the provider fixture id, as the reminder jobs do. */
export async function refreshMatchChannelsByExternalId(
  externalId: number,
  opts: { timeoutMs?: number } = {},
): Promise<{ outcome: RefreshOutcome }> {
  const match = await MatchRepository.findUnique({ where: { externalId }, select: { id: true } });
  if (!match) return { outcome: 'match_not_found' };
  return refreshMatchChannels(match.id, opts);
}

/**
 * Refreshes channels for several matches, one at a time (the channels API fetches one page at a time).
 * Stops starting new lookups once `budgetMs` is spent; never throws. Returns outcome counts.
 */
export async function refreshChannelsForExternalIds(
  externalIds: number[],
  opts: { budgetMs: number; callTimeoutMs?: number },
): Promise<{ attempted: number; counts: Record<string, number> }> {
  const deadline = Date.now() + opts.budgetMs;
  const counts: Record<string, number> = {};
  let attempted = 0;
  for (const externalId of externalIds) {
    const remaining = deadline - Date.now();
    if (remaining < 2_000) break;
    attempted++;
    try {
      const { outcome } = await refreshMatchChannelsByExternalId(externalId, {
        timeoutMs: Math.min(opts.callTimeoutMs ?? REQUEST_TIMEOUT_MS, remaining),
      });
      counts[outcome] = (counts[outcome] ?? 0) + 1;
    } catch (e) {
      counts.failed = (counts.failed ?? 0) + 1;
      logger.error('[match-channels] Batch refresh failed for fixture:', {
        externalId, error: e instanceof Error ? e.message : String(e),
      });
    }
  }
  return { attempted, counts };
}

const cairoDay = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo' });

/**
 * externalIds of today's (Cairo date) matches that have not kicked off, including those that
 * already have channels, so that a refresh adds any that are missing.
 */
export async function getTodaysExternalIds(now = new Date()): Promise<number[]> {
  const rows = await MatchRepository.findMany({
    where: {
      status: 'scheduled',
      externalId: { not: null },
      // Wider than a day; the Cairo date check below narrows it.
      kickoffTime: { gt: now, lte: new Date(now.getTime() + 36 * 60 * 60 * 1000) },
    },
    select: { externalId: true, kickoffTime: true },
    orderBy: { kickoffTime: 'asc' },
  });
  const today = cairoDay.format(now);
  return rows
    .filter(r => cairoDay.format(r.kickoffTime) === today)
    .map(r => r.externalId)
    .filter((id): id is number => id !== null);
}
