import { getQStashClient, matchChannelsWebhookUrl } from '@/lib/qstash';
import { isChannelsFeatureEnabled } from '@/lib/services/match-channel-service';

const HOUR = 60 * 60;
const FLOW_CONTROL_KEY = 'match-channels';
const FLOW_CONTROL_PARALLELISM = 1; // the channels API fetches one page at a time

/**
 * Schedules follow-up channel refreshes for a newly inserted fixture: 24 h and
 * 3 h before kickoff (times already past are skipped). The first fetch is made
 * directly by `fetchAndInsertMatches` right after the insert.
 * Does nothing when the channels API is not configured.
 */
export async function registerMatchChannelJobs(match: { externalId: number; kickoffTime: Date }): Promise<void> {
  if (!isChannelsFeatureEnabled()) return;
  const now = Math.floor(Date.now() / 1000);
  const kickoff = Math.floor(match.kickoffTime.getTime() / 1000);
  if (kickoff <= now) return;

  const jobs = [
    { kind: '24h', at: kickoff - 24 * HOUR },
    { kind: '3h', at: kickoff - 3 * HOUR },
  ].filter(j => j.at > now);
  if (jobs.length === 0) return;

  const client = getQStashClient();
  await Promise.all(jobs.map(job => client.publishJSON({
    url: matchChannelsWebhookUrl(),
    body: { externalId: match.externalId, kind: job.kind },
    notBefore: job.at,
    deduplicationId: `match-channels-${job.kind}-${match.externalId}`,
    retries: 5,
    flowControl: { key: FLOW_CONTROL_KEY, parallelism: FLOW_CONTROL_PARALLELISM },
  })));
}
