import { deferredJobWebhookUrl, getQStashClient, liveGoalsWebhookUrl, matchChannelsWebhookUrl, matchReminderWebhookUrl } from '@/lib/qstash';

/** QStash rejects delays over 7 days on our plan; stay a day inside that. */
export const MAX_DELAY_SECONDS = 6 * 24 * 60 * 60;

const TARGETS = {
  'live-goals': () => liveGoalsWebhookUrl(),
  'match-reminder': () => matchReminderWebhookUrl(),
  'match-channels': () => matchChannelsWebhookUrl(),
};

export interface ScheduledJob {
  target: keyof typeof TARGETS;
  body: Record<string, unknown>;
  /** Unix seconds at which the target webhook should be called. */
  at: number;
  deduplicationId: string;
  retries?: number;
  flowControl: { key: string; parallelism: number };
}

export function isScheduledJob(value: unknown): value is ScheduledJob {
  const j = value as ScheduledJob;
  return !!j && Object.hasOwn(TARGETS, j.target) && typeof j.at === 'number' &&
    typeof j.deduplicationId === 'string' && !!j.body && !!j.flowControl;
}

/**
 * Publishes a job for `job.at`. If that is too far ahead for QStash, publishes a
 * relay instead, which calls this again later (as many hops as needed).
 */
export async function publishAt(job: ScheduledJob): Promise<void> {
  const { target, at, ...rest } = job;
  const relayAt = Math.floor(Date.now() / 1000) + MAX_DELAY_SECONDS;
  if (at <= relayAt) {
    await getQStashClient().publishJSON({ url: TARGETS[target](), notBefore: at, ...rest });
    return;
  }
  await getQStashClient().publishJSON({
    url: deferredJobWebhookUrl(),
    body: job,
    notBefore: relayAt,
    deduplicationId: `defer-${job.deduplicationId}`,
    retries: 5,
  });
}
