import { NextRequest, NextResponse } from 'next/server';
import { verifyCronRequest } from '@/lib/cron-auth';
import { dispatchTodaysMatchChannelFetch } from '@/lib/match-channel-dispatch';
import { isChannelsFeatureEnabled } from '@/lib/services/match-channel-service';
import { logger } from '@/lib/logger';
import { withApiLogging } from '@/lib/logging/with-api-logging';

/**
 * Daily: fetches TV channels for all of today's matches (Cairo date) that have not
 * kicked off, via POST /api/cron/match-channels (fire-and-forget). Matches that already
 * have channels are refreshed, so missing ones are added.
 */
export const GET = withApiLogging('cron.fetch-channels.get', async function GET(req: NextRequest) {
  if (!(await verifyCronRequest(req))) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  if (!isChannelsFeatureEnabled()) {
    return NextResponse.json({ skipped: 'channels API not configured' });
  }

  const dispatched = await dispatchTodaysMatchChannelFetch('cron/fetch-channels');
  logger.info('[cron/fetch-channels] Done —', { dispatched });

  return NextResponse.json({ dispatched, timestamp: new Date().toISOString() });
});

// The QStash console creates schedules as POST by default; accept it too (same auth, no body needed).
export const POST = GET;
