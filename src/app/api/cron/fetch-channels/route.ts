import { NextRequest, NextResponse } from 'next/server';
import { verifyCronRequest } from '@/lib/cron-auth';
import { dispatchMatchChannelFetch } from '@/lib/match-channel-dispatch';
import { getUpcomingExternalIdsWithoutChannels, isChannelsFeatureEnabled } from '@/lib/services/match-channel-service';
import { logger } from '@/lib/logger';
import { withApiLogging } from '@/lib/logging/with-api-logging';

/**
 * Daily: finds upcoming matches that still have no TV channels and hands them to
 * POST /api/cron/match-channels (fire-and-forget) — the same path fetch-matches uses.
 * Covers matches the source had no listing for when they were inserted.
 */
export const GET = withApiLogging('cron.fetch-channels.get', async function GET(req: NextRequest) {
  if (!(await verifyCronRequest(req))) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  if (!isChannelsFeatureEnabled()) {
    return NextResponse.json({ skipped: 'channels API not configured' });
  }

  const externalIds = await getUpcomingExternalIdsWithoutChannels();
  await dispatchMatchChannelFetch(externalIds, 'cron/fetch-channels');
  logger.info('[cron/fetch-channels] Done —', { dispatched: externalIds.length });

  return NextResponse.json({ dispatched: externalIds.length, timestamp: new Date().toISOString() });
});

// The QStash console creates schedules as POST by default; accept it too (same auth, no body needed).
export const POST = GET;
