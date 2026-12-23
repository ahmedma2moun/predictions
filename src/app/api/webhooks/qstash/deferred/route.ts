import { NextRequest, NextResponse } from 'next/server';
import { getQStashReceiver } from '@/lib/qstash';
import { isScheduledJob, publishAt } from '@/lib/qstash-defer';
import { logger } from '@/lib/logger';
import { withApiLogging } from '@/lib/logging/with-api-logging';

// Auth is QStash's request signature. A 5xx makes QStash retry.
export const POST = withApiLogging('webhooks.qstash.deferred.post', async function POST(req: NextRequest) {
  const body = await req.text();
  const signature = req.headers.get('upstash-signature') ?? '';

  const valid = await getQStashReceiver().verify({ signature, body }).catch(() => false);
  if (!valid) return NextResponse.json({ error: 'Invalid signature' }, { status: 401 });

  let job: unknown;
  try {
    job = JSON.parse(body);
  } catch {
    return NextResponse.json({ error: 'Invalid body' }, { status: 400 });
  }
  if (!isScheduledJob(job)) return NextResponse.json({ error: 'Invalid job' }, { status: 400 });

  try {
    await publishAt(job);
    return NextResponse.json({ ok: true });
  } catch (e) {
    logger.error('[qstash-deferred] Publish failed:', {
      deduplicationId: job.deduplicationId, error: e instanceof Error ? e.message : String(e),
    });
    return NextResponse.json({ error: 'Publish failed' }, { status: 500 });
  }
});
