import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@/lib/auth';
import { getMatchBroadcasts } from '@/lib/services/broadcast-service';
import { withApiLogging } from '@/lib/logging/with-api-logging';

export const GET = withApiLogging('matches.[matchId].broadcast.get', async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ matchId: string }> }
) {
  const session = await auth();
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const { matchId } = await params;
  const id = Number(matchId);
  if (!Number.isInteger(id)) return NextResponse.json({ error: 'Not found' }, { status: 404 });

  const data = await getMatchBroadcasts(id);
  if (!data) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  return NextResponse.json(data);
});
