import { NextRequest, NextResponse } from 'next/server';
import { verifyCronRequest } from '@/lib/cron-auth';
import { dispatchDailyMatchChannelFetch } from '@/lib/match-channel-dispatch';
import { isChannelsFeatureEnabled } from '@/lib/services/match-channel-service';
import { logger } from '@/lib/logger';
import { withApiLogging } from '@/lib/logging/with-api-logging';

/**
 * Daily: fetches TV channels for tomorrow's matches (Cairo date) and for any upcoming
 * match that has none, via POST /api/cron/match-channels (fire-and-forget).
 */
export const GET = withApiLogging('cron.fetch-channels.get', async function GET(req: NextRequest) {
  if (!(await verifyCronRequest(req))) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  if (!isChannelsFeatureEnabled()) {
    return NextResponse.json({ skipped: 'channels API not configured' });
  }

  const dispatched = await dispatchDailyMatchChannelFetch('cron/fetch-channels');
  logger.info('[cron/fetch-channels] Done —', { dispatched });

  return NextResponse.json({ dispatched, timestamp: new Date().toISOString() });
});

// The QStash console creates schedules as POST by default; accept it too (same auth, no body needed).
export const POST = GET;
