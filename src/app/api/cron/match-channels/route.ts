import { NextRequest, NextResponse, after } from 'next/server';
import { timingSafeEqual } from 'node:crypto';
import { refreshChannelsForExternalIds } from '@/lib/services/match-channel-service';
import { sendMatchChannelsCronEmail } from '@/lib/email';
import { logger } from '@/lib/logger';
import { withApiLogging } from '@/lib/logging/with-api-logging';

// The lookups run after the 202 response, inside this function's own time limit,
// so callers (fetch-matches cron / admin fetch) never wait on the channels API.
export const maxDuration = 300;
const BUDGET_MS = 280_000;
const MAX_IDS = 500;

function hasValidSecret(req: NextRequest): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  const given = Buffer.from(req.headers.get('authorization') ?? '');
  const expected = Buffer.from(`Bearer ${secret}`);
  return given.length === expected.length && timingSafeEqual(given, expected);
}

export const POST = withApiLogging('cron.match-channels.post', async function POST(req: NextRequest) {
  if (!hasValidSecret(req)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const body = await req.json().catch(() => null) as { externalIds?: unknown } | null;
  const ids = Array.isArray(body?.externalIds) ? body.externalIds : null;
  if (!ids || !ids.every(i => Number.isInteger(i)) || ids.length > MAX_IDS) {
    return NextResponse.json({ error: 'externalIds must be an array of up to 500 integers' }, { status: 400 });
  }
  const externalIds = ids as number[];

  after(async () => {
    const { attempted, counts, matches } = await refreshChannelsForExternalIds(externalIds, {
      budgetMs: BUDGET_MS, callTimeoutMs: 90_000,
    });
    logger.info(`[cron/match-channels] attempted ${attempted}/${externalIds.length}`, counts);
    try {
      await sendMatchChannelsCronEmail(matches);
    } catch (e) {
      logger.error('[cron/match-channels] Failed to send channels email:', { error: e instanceof Error ? e.message : String(e) });
    }
  });

  return NextResponse.json({ accepted: externalIds.length }, { status: 202 });
});
