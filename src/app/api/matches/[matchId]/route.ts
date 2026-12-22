import { NextRequest, NextResponse } from 'next/server';
import { auth, getSessionUser } from '@/lib/auth';
import { serializeMatch, serializeAdjacentMatch } from '@/models/Match';
import { getMatchById } from '@/lib/services/match-service';
import { withApiLogging } from '@/lib/logging/with-api-logging';

export const GET = withApiLogging('matches.[matchId].get', async function GET(_req: NextRequest, { params }: { params: Promise<{ matchId: string }> }) {
  const session = await auth();
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const { matchId } = await params;
  const { id: userId, role } = getSessionUser(session);
  const isAdmin = role === 'admin';

  const data = await getMatchById(Number(matchId), { userId, isAdmin, withAdjacent: true });
  if (!data) return NextResponse.json({ error: 'Not found' }, { status: 404 });

  const { match, prevMatch, nextMatch, prediction, allPredictions, homeStanding, awayStanding, odds, channels } = data;

  const formattedAllPredictions = allPredictions?.map(p => ({
    userId:    p.userId,
    userName:  p.userName,
    homeScore: p.homeScore,
    awayScore: p.awayScore,
    pointsAwarded: p.pointsAwarded,
    scoringBreakdown: (p.rawBreakdown as { rules?: unknown[] } | null)?.rules ?? null,
    oddsBonus: (p.rawBreakdown as { odds?: unknown } | null)?.odds ?? null,
  })) ?? null;

  return NextResponse.json({
    ...serializeMatch(match),
    leagueName: match.league?.name ?? (match as any).season?.name ?? null,
    isAdmin,
    standings: { home: homeStanding, away: awayStanding },
    prediction,
    allPredictions: formattedAllPredictions,
    odds,
    channels,
    prevMatch: serializeAdjacentMatch(prevMatch),
    nextMatch: serializeAdjacentMatch(nextMatch),
  });
});
