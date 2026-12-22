import { NextRequest, NextResponse } from 'next/server';
import { getMobileSession } from '@/lib/mobile-auth';
import { serializeMatchForMobile, serializeAdjacentMatch } from '@/models/Match';
import { isKnockoutStage } from '@/lib/utils';
import { correctMatchResult } from '@/lib/results-processor';
import { getMatchById } from '@/lib/services/match-service';
import { serializeBreakdown } from '@/models/Prediction';
import { NotFoundError } from '@/lib/errors';
import { logger } from '@/lib/logger';
import { withApiLogging } from '@/lib/logging/with-api-logging';

export const GET = withApiLogging('mobile.matches.[matchId].get', async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ matchId: string }> },
) {
  const session = await getMobileSession(req);
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const { matchId } = await params;
  const isAdmin = session.role === 'admin';
  const userId  = Number(session.id);

  const data = await getMatchById(Number(matchId), { userId, isAdmin, withAdjacent: true });
  if (!data) return NextResponse.json({ error: 'Not found' }, { status: 404 });

  const { match, prevMatch, nextMatch, prediction, allPredictions, homeStanding, awayStanding, odds, channels } = data;

  const formattedAllPredictions = allPredictions?.map(p => ({
    userId:    p.userId.toString(),
    userName:  p.userName,
    homeScore: p.homeScore,
    awayScore: p.awayScore,
    pointsAwarded: p.pointsAwarded,
    scoringBreakdown: serializeBreakdown(p.rawBreakdown),
    oddsBonus: (p.rawBreakdown as { odds?: unknown } | null)?.odds ?? null,
  })) ?? null;

  const base = serializeMatchForMobile({ ...match, leagueName: match.league?.name ?? (match as any).season?.name ?? null });

  return NextResponse.json({
    ...base,
    resultPenaltyHomeScore: match.resultPenaltyHomeScore ?? null,
    resultPenaltyAwayScore: match.resultPenaltyAwayScore ?? null,
    isAdmin,
    isKnockout: isKnockoutStage(match.stage),
    homeStanding,
    awayStanding,
    prediction,
    allPredictions: formattedAllPredictions,
    odds,
    channels,
    prevMatch: serializeAdjacentMatch(prevMatch),
    nextMatch: serializeAdjacentMatch(nextMatch),
  });
});

export const PATCH = withApiLogging('mobile.matches.[matchId].patch', async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ matchId: string }> },
) {
  const session = await getMobileSession(req);
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  if (session.role !== 'admin') return NextResponse.json({ error: 'Forbidden' }, { status: 403 });

  const { matchId } = await params;
  const body = await req.json();
  const { homeScore, awayScore, penaltyHomeScore = null, penaltyAwayScore = null } = body;

  if (
    typeof homeScore !== 'number' || typeof awayScore !== 'number' ||
    homeScore < 0 || awayScore < 0 ||
    !Number.isInteger(homeScore) || !Number.isInteger(awayScore)
  ) {
    return NextResponse.json({ error: 'Invalid scores' }, { status: 400 });
  }

  try {
    const result = await correctMatchResult(Number(matchId), homeScore, awayScore, penaltyHomeScore, penaltyAwayScore);
    return NextResponse.json(result);
  } catch (e: any) {
    if (e instanceof NotFoundError) {
      return NextResponse.json({ error: 'Match not found' }, { status: 404 });
    }
    logger.error('[PATCH /api/mobile/matches/:id]', { error: e instanceof Error ? e.message : String(e) });
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
});
