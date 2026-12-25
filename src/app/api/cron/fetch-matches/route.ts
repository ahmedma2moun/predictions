import { NextRequest, NextResponse, after } from 'next/server';
import { fetchAndInsertMatches, buildReminderOnlyNotices, getWeeklyFetchWindow } from '@/lib/matches-processor';
import { logger } from '@/lib/logger';
import { sendFetchMatchesCronEmail } from '@/lib/email';
import { getTomorrowsExternalIds, isChannelsFeatureEnabled, refreshChannelsForExternalIds, type MatchChannelReport } from '@/lib/services/match-channel-service';
import { verifyCronRequest } from '@/lib/cron-auth';
import { withApiLogging } from '@/lib/logging/with-api-logging';

// The channel lookups and the email run after the response, inside this time limit.
export const maxDuration = 300;
const CHANNELS_BUDGET_MS = 200_000;

/** Looks up tomorrow's channels so the email can list them. Never throws. */
async function fetchTomorrowsChannels(): Promise<MatchChannelReport[]> {
  if (!isChannelsFeatureEnabled()) return [];
  try {
    const ids = await getTomorrowsExternalIds();
    const { matches } = await refreshChannelsForExternalIds(ids, { budgetMs: CHANNELS_BUDGET_MS, callTimeoutMs: 90_000 });
    return matches;
  } catch (e) {
    logger.error('[cron/fetch-matches] Channel fetch failed:', { error: e instanceof Error ? e.message : String(e) });
    return [];
  }
}

export const GET = withApiLogging('cron.fetch-matches.get', async function GET(req: NextRequest) {
  if (!(await verifyCronRequest(req))) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  // Today + next 7 days: a Thursday run covers Thursday → next Thursday.
  const { fromDate, from, to } = getWeeklyFetchWindow();

  const { inserted, skipped, errors, insertedMatches, skippedMatches } = await fetchAndInsertMatches({
    from,
    to,
    fromDate,
    filterByTeams: true,
    logPrefix: 'cron/fetch-matches',
    dispatchChannels: false,
  });

  const summary = { inserted, skipped, errors, timestamp: new Date().toISOString() };
  logger.info('[cron/fetch-matches] Done —', JSON.parse(JSON.stringify(summary)));

  after(async () => {
    const channelMatches = await fetchTomorrowsChannels();
    try {
      const reminderOnlyMatches = await buildReminderOnlyNotices([...insertedMatches, ...skippedMatches]);
      await sendFetchMatchesCronEmail({ inserted, skipped, errors, insertedMatches, skippedMatches, reminderOnlyMatches, channelMatches, from, to });
    } catch (e) {
      logger.error('[cron/fetch-matches] Failed to send cron notification email:', { error: e instanceof Error ? e.message : String(e) });
    }
  });

  return NextResponse.json(summary);
});

// The QStash console creates schedules as POST by default; accept it too (same auth, no body needed).
export const POST = GET;
