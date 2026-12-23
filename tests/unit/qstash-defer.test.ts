import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const publishJSON = vi.hoisted(() => vi.fn());
vi.mock('@/lib/qstash', () => ({
  getQStashClient: () => ({ publishJSON }),
  deferredJobWebhookUrl: () => 'https://app/deferred',
  liveGoalsWebhookUrl: () => 'https://app/live',
  matchReminderWebhookUrl: () => 'https://app/reminder',
  matchChannelsWebhookUrl: () => 'https://app/channels',
}));

import { MAX_DELAY_SECONDS, publishAt } from '@/lib/qstash-defer';

const NOW = 1_800_000_000;
const job = (at: number) => ({
  target: 'match-reminder' as const, body: { externalId: 1 }, at,
  deduplicationId: 'match-reminder-1', flowControl: { key: 'k', parallelism: 1 },
});

beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(NOW * 1000); publishJSON.mockReset(); });
afterEach(() => vi.useRealTimers());

it('publishes a near job straight to its webhook', async () => {
  await publishAt(job(NOW + 3600));
  expect(publishJSON).toHaveBeenCalledWith(expect.objectContaining({ url: 'https://app/reminder', notBefore: NOW + 3600 }));
});

it('relays a job that is too far ahead, then publishes it once in range', async () => {
  const far = job(NOW + 10 * 86400);
  await publishAt(far);
  expect(publishJSON).toHaveBeenLastCalledWith(expect.objectContaining({
    url: 'https://app/deferred', notBefore: NOW + MAX_DELAY_SECONDS, body: far,
  }));
  vi.setSystemTime((NOW + MAX_DELAY_SECONDS) * 1000);
  await publishAt(far);
  expect(publishJSON).toHaveBeenLastCalledWith(expect.objectContaining({ url: 'https://app/reminder', notBefore: far.at }));
});
