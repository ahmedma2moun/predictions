/**
 * One-off: schedules the jobs QStash rejected because they were over 7 days ahead
 * when the match was inserted. Only those jobs are published.
 *
 *   npx tsx scripts/backfill-match-jobs.ts --created-before=<deploy time, ISO> [--apply]
 *
 * Needs the production DATABASE_URL, QSTASH_* and NEXTAUTH_URL, plus CHANNELS_API_URL
 * and CHANNELS_API_SECRET for channel jobs. Without --apply it only lists.
 * Run it once: running it again can send duplicate notifications.
 */
import { config } from 'dotenv';
config({ path: '.env.local' });
config({ path: '.env' });

const QSTASH_LIMIT_SECONDS = 7 * 24 * 60 * 60;

async function main() {
  const createdBefore = new Date(process.argv.find(a => a.startsWith('--created-before='))?.split('=')[1] ?? '');
  if (Number.isNaN(createdBefore.getTime())) throw new Error('--created-before=<ISO date> is required');
  const apply = process.argv.includes('--apply');

  const { prisma } = await import('@/lib/prisma');
  const { registerLiveGoalChain } = await import('@/lib/live-goal-service');
  const { registerMatchReminderChain } = await import('@/lib/match-reminder-service');
  const { registerMatchChannelJobs } = await import('@/lib/match-channel-scheduler');

  const matches = await prisma.match.findMany({
    where: { externalId: { not: null }, status: 'scheduled', kickoffTime: { gt: new Date() }, createdAt: { lt: createdBefore } },
    orderBy: { kickoffTime: 'asc' },
  });

  for (const m of matches) {
    const onlyAfter = Math.floor(m.createdAt.getTime() / 1000) + QSTASH_LIMIT_SECONDS;
    // The latest job of any kind is the live-goal tick, shortly after kickoff.
    if (m.kickoffTime.getTime() / 1000 + 120 <= onlyAfter) continue;
    console.log(`${apply ? 'scheduling' : 'would schedule'} ${m.externalId} ${m.homeTeamName} v ${m.awayTeamName} ${m.kickoffTime.toISOString()}`);
    if (!apply) continue;
    const match = { externalId: m.externalId!, kickoffTime: m.kickoffTime };
    await registerMatchReminderChain(match, { onlyAfter });
    await registerMatchChannelJobs(match, { onlyAfter });
    if (m.predictionsEnabled) await registerLiveGoalChain(match, { onlyAfter });
  }
  await prisma.$disconnect();
}

main().catch(e => { console.error(e); process.exit(1); });
