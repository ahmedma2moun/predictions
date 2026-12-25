import { MatchRepository } from '@/lib/repositories/match-repository';
import { MatchChannelRepository } from '@/lib/repositories/match-channel-repository';
import { countryName, isWantedChannel, type GroupedChannels } from '@/lib/match-channel-countries';
import { logger } from '@/lib/logger';

const REQUEST_TIMEOUT_MS = 90_000; // Render free-tier cold starts can take a minute.

interface ChannelsApiChannel { country: string; name: string; source: string; sourceUrl?: string | null }
interface ChannelsApiResponse { status: 'ok' | 'not_found' | 'blocked' | 'error'; channels: ChannelsApiChannel[] }

export type RefreshOutcome =
  | 'disabled' | 'match_not_found' | 'skipped_status' | 'skipped_past' | 'replaced' | 'no_channels' | 'blocked' | 'error';

/** What one lookup did to a match, for the cron emails. */
export interface MatchChannelReport {
  homeTeamName: string;
  awayTeamName: string;
  kickoffTime: Date;
  outcome: RefreshOutcome | 'failed';
  /** Channel names that were not stored before this lookup. */
  added: string[];
}

interface RefreshResult { outcome: RefreshOutcome; added?: string[] }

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
  // Filtered here too, so rows stored under an earlier, looser rule are not shown.
  return groupChannels(rows.filter(r => isWantedChannel(r.name)));
}

/**
 * Asks the channels API for a match's channels and replaces the stored rows.
 * A blocked/failed/empty answer deletes nothing.
 */
export async function refreshMatchChannels(
  matchId: number,
  opts: { timeoutMs?: number } = {},
): Promise<RefreshResult> {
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

  const stored = await MatchChannelRepository.findMany({ where: { matchId }, select: { countryCode: true, name: true } });
  const known = new Set(stored.map(r => `${r.countryCode}|${r.name}`));
  await MatchChannelRepository.replaceForMatch(matchId, rows);
  const added = [...new Set(rows.filter(r => !known.has(`${r.countryCode}|${r.name}`)).map(r => r.name))]
    .sort((a, b) => a.localeCompare(b));
  return { outcome: 'replaced', added };
}

/** Webhook entry point: QStash jobs carry the provider fixture id, as the reminder jobs do. */
export async function refreshMatchChannelsByExternalId(
  externalId: number,
  opts: { timeoutMs?: number } = {},
): Promise<RefreshResult> {
  const match = await MatchRepository.findUnique({ where: { externalId }, select: { id: true } });
  if (!match) return { outcome: 'match_not_found' };
  return refreshMatchChannels(match.id, opts);
}

/** Names the looked-up fixtures for the emails; fixtures no longer in the database are left out. Never throws. */
async function buildReports(results: Map<number, Pick<MatchChannelReport, 'outcome' | 'added'>>): Promise<MatchChannelReport[]> {
  if (results.size === 0) return [];
  try {
    const rows = await MatchRepository.findMany({
      where: { externalId: { in: [...results.keys()] } },
      select: { externalId: true, homeTeamName: true, awayTeamName: true, kickoffTime: true },
    });
    return rows.map(r => ({
      homeTeamName: r.homeTeamName,
      awayTeamName: r.awayTeamName,
      kickoffTime: r.kickoffTime,
      ...results.get(r.externalId!)!,
    }));
  } catch (e) {
    logger.error('[match-channels] Could not load fixtures for the report:', { error: e instanceof Error ? e.message : String(e) });
    return [];
  }
}

/**
 * Refreshes channels for several matches, one at a time (the channels API fetches one page at a time).
 * Stops starting new lookups once `budgetMs` is spent; never throws. Returns outcome counts
 * and, per attempted match that exists, the channels it gained.
 */
export async function refreshChannelsForExternalIds(
  externalIds: number[],
  opts: { budgetMs: number; callTimeoutMs?: number },
): Promise<{ attempted: number; counts: Record<string, number>; matches: MatchChannelReport[] }> {
  const deadline = Date.now() + opts.budgetMs;
  const counts: Record<string, number> = {};
  let attempted = 0;
  const results = new Map<number, Pick<MatchChannelReport, 'outcome' | 'added'>>();
  for (const externalId of externalIds) {
    const remaining = deadline - Date.now();
    if (remaining < 2_000) break;
    attempted++;
    let outcome: MatchChannelReport['outcome'] = 'failed';
    let added: string[] = [];
    try {
      const result = await refreshMatchChannelsByExternalId(externalId, {
        timeoutMs: Math.min(opts.callTimeoutMs ?? REQUEST_TIMEOUT_MS, remaining),
      });
      outcome = result.outcome;
      added = result.added ?? [];
    } catch (e) {
      logger.error('[match-channels] Batch refresh failed for fixture:', {
        externalId, error: e instanceof Error ? e.message : String(e),
      });
    }
    counts[outcome] = (counts[outcome] ?? 0) + 1;
    results.set(externalId, { outcome, added });
  }
  const matches = await buildReports(results);
  return { attempted, counts, matches };
}

const cairoDay = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo' });

/**
 * externalIds of tomorrow's (Cairo date) matches, including those that already have channels, so that a refresh adds any that are missing.
 */
export async function getTomorrowsExternalIds(now = new Date()): Promise<number[]> {
  const rows = await MatchRepository.findMany({
    where: {
      status: 'scheduled',
      externalId: { not: null },
      // Covers all of tomorrow; the Cairo date check below narrows it.
      kickoffTime: { gt: now, lte: new Date(now.getTime() + 60 * 60 * 60 * 1000) },
    },
    select: { externalId: true, kickoffTime: true },
    orderBy: { kickoffTime: 'asc' },
  });
  // Step the calendar date, not 24 hours, so a daylight-saving change cannot skip or repeat a day.
  const next = new Date(`${cairoDay.format(now)}T12:00:00Z`);
  next.setUTCDate(next.getUTCDate() + 1);
  const tomorrow = next.toISOString().slice(0, 10);
  return rows
    .filter(r => cairoDay.format(r.kickoffTime) === tomorrow)
    .map(r => r.externalId)
    .filter((id): id is number => id !== null);
}

/** The source lists only about the next four days, so looking further ahead finds nothing. */
export const CHANNEL_LOOKAHEAD_DAYS = 4;

/** externalIds of upcoming matches, within the lookahead, that have no stored channels. */
export async function getUpcomingExternalIdsWithoutChannels(now = new Date()): Promise<number[]> {
  const rows = await MatchRepository.findMany({
    where: {
      status: 'scheduled',
      externalId: { not: null },
      kickoffTime: { gt: now, lte: new Date(now.getTime() + CHANNEL_LOOKAHEAD_DAYS * 24 * 60 * 60 * 1000) },
      channels: { none: {} },
    },
    select: { externalId: true },
    orderBy: { kickoffTime: 'asc' },
  });
  return rows.map(r => r.externalId).filter((id): id is number => id !== null);
}
