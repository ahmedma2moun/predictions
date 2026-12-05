import { MatchRepository } from '@/lib/repositories/match-repository';
import { fetchBroadcasts, isBroadcastConfigured, type APIBroadcast } from '@/lib/football/service';
import { logger } from '@/lib/logger';

export type MatchBroadcastData = {
  channels: APIBroadcast[];
};

// Listings change rarely and TheSportsDB's free tier is rate limited — cache per match.
// A match with no listings is cached for less time so newly added listings show up.
const TTL_WITH_DATA_MS = 6 * 60 * 60 * 1000;
const TTL_EMPTY_MS = 30 * 60 * 1000;
const cache = new Map<number, { data: MatchBroadcastData; expiresAt: number }>();

/**
 * TV channels for a match, or null when the match doesn't exist.
 * Never throws for upstream problems: broadcast info is an enhancement, so a provider
 * failure (or a missing THESPORTSDB_API_KEY) degrades to an empty list.
 */
export async function getMatchBroadcasts(matchId: number): Promise<MatchBroadcastData | null> {
  const cached = cache.get(matchId);
  if (cached && cached.expiresAt > Date.now()) return cached.data;

  const match = await MatchRepository.findUnique({
    where: { id: matchId },
    select: {
      externalId: true,
      kickoffTime: true,
      homeTeamName: true,
      awayTeamName: true,
      status: true,
    },
  });
  if (!match) return null;

  // Custom (admin-created) matches have no real-world broadcast, and a finished match needs no listing.
  if (!match.externalId || match.status === 'finished' || !isBroadcastConfigured()) {
    return { channels: [] };
  }

  try {
    const channels = await fetchBroadcasts({
      date: match.kickoffTime.toISOString().slice(0, 10),
      homeTeamName: match.homeTeamName,
      awayTeamName: match.awayTeamName,
      eventId: process.env.FOOTBALL_PROVIDER === 'thesportsdb' ? match.externalId : null,
    });
    const data = { channels };
    cache.set(matchId, { data, expiresAt: Date.now() + (channels.length ? TTL_WITH_DATA_MS : TTL_EMPTY_MS) });
    return data;
  } catch (e) {
    logger.warn('[broadcast] lookup failed', { matchId, error: e instanceof Error ? e.message : String(e) });
    return { channels: [] };
  }
}
