import { getTomorrowsExternalIds, getUpcomingExternalIdsWithoutChannels, isChannelsFeatureEnabled } from '@/lib/services/match-channel-service';
import { logger } from '@/lib/logger';

const DISPATCH_TIMEOUT_MS = 3_000;

/**
 * Fire-and-forget: hands newly inserted fixtures to POST /api/cron/match-channels, which
 * calls the channels API in its own function invocation. The caller only waits long enough
 * for the request to be sent (the endpoint answers 202 immediately), so a slow channels
 * API can never time out the fetch run. Never throws. Matches the endpoint does not get to
 * are covered by the 24 h / 3 h QStash refreshes.
 */
export async function dispatchMatchChannelFetch(externalIds: number[], logPrefix: string): Promise<void> {
  if (externalIds.length === 0 || !isChannelsFeatureEnabled()) return;
  const base = process.env.NEXTAUTH_URL;
  const secret = process.env.CRON_SECRET;
  if (!base || !secret) {
    logger.warn(`[${logPrefix}] Channel fetch not dispatched: NEXTAUTH_URL or CRON_SECRET is not set`);
    return;
  }
  try {
    const res = await fetch(`${base.replace(/\/$/, '')}/api/cron/match-channels`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${secret}` },
      body: JSON.stringify({ externalIds }),
      signal: AbortSignal.timeout(DISPATCH_TIMEOUT_MS),
    });
    if (!res.ok) logger.error(`[${logPrefix}] Channel fetch dispatch rejected: HTTP ${res.status}`);
  } catch (e) {
    // A timeout here is expected and fine: the request was sent and the endpoint keeps working after the caller stops waiting.
    logger.info(`[${logPrefix}] Channel fetch dispatched (no confirmation: ${e instanceof Error ? e.message : String(e)})`);
  }
}

/** Dispatches a channel fetch for all of tomorrow's matches and returns how many. Never throws. */
export async function dispatchTomorrowsMatchChannelFetch(logPrefix: string): Promise<number> {
  if (!isChannelsFeatureEnabled()) return 0;
  try {
    const externalIds = await getTomorrowsExternalIds();
    await dispatchMatchChannelFetch(externalIds, logPrefix);
    return externalIds.length;
  } catch (e) {
    logger.error(`[${logPrefix}] Could not load tomorrow's matches for the channel fetch:`, { error: e instanceof Error ? e.message : String(e) });
    return 0;
  }
}

/**
 * The daily job: tomorrow's matches, plus any upcoming match that has no channels
 * (never fetched, or cleared). Returns how many were dispatched. Never throws.
 */
export async function dispatchDailyMatchChannelFetch(logPrefix: string): Promise<number> {
  if (!isChannelsFeatureEnabled()) return 0;
  try {
    const tomorrows = await getTomorrowsExternalIds();
    const missing = await getUpcomingExternalIdsWithoutChannels();
    const externalIds = [...new Set([...tomorrows, ...missing])];
    await dispatchMatchChannelFetch(externalIds, logPrefix);
    return externalIds.length;
  } catch (e) {
    logger.error(`[${logPrefix}] Could not load matches for the channel fetch:`, { error: e instanceof Error ? e.message : String(e) });
    return 0;
  }
}
