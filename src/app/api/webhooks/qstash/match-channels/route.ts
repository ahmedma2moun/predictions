import { NextRequest, NextResponse } from 'next/server';
import { getQStashReceiver } from '@/lib/qstash';
import { refreshMatchChannelsByExternalId } from '@/lib/services/match-channel-service';
import { logger } from '@/lib/logger';
import { withApiLogging } from '@/lib/logging/with-api-logging';

interface MatchChannelsBody {
  externalId: number;
  kind?: string;
}

// Auth is QStash's request signature (see live-goals webhook). Returning 5xx on a
// failed channels-API call makes QStash retry, which also covers Render cold starts.
export const POST = withApiLogging('webhooks.qstash.match-channels.post', async function POST(req: NextRequest) {
  const body = await req.text();
  const signature = req.headers.get('upstash-signature') ?? '';

  const valid = await getQStashReceiver().verify({ signature, body }).catch(() => false);
  if (!valid) return NextResponse.json({ error: 'Invalid signature' }, { status: 401 });

  let parsed: MatchChannelsBody;
  try {
    parsed = JSON.parse(body);
  } catch {
    return NextResponse.json({ error: 'Invalid body' }, { status: 400 });
  }
  if (!parsed.externalId) return NextResponse.json({ error: 'externalId is required' }, { status: 400 });

  try {
    const result = await refreshMatchChannelsByExternalId(parsed.externalId);
    return NextResponse.json({ ok: true, ...result });
  } catch (e) {
    logger.error('[match-channels] Refresh failed:', {
      externalId: parsed.externalId, error: e instanceof Error ? e.message : String(e),
    });
    return NextResponse.json({ error: 'Refresh failed' }, { status: 500 });
  }
});
