import { BlockedError, NotFoundError, getPage, pageUrl } from './fetcher.js';
import { findEvent } from './match.js';
import { UnexpectedPageError, parseListingPage } from './parse.js';
import type { ChannelsRequest, ChannelsResponse } from './types.js';

const FIRST_PAGE = '/football/';
const MAX_TABS = 8; // safety cap on day tabs followed

/**
 * wheretowatchsports.tv lists only the next few days, one page per day tab, and each fixture card
 * already includes its channels. Pages are cached by the fetcher, so a batch of lookups shares
 * the same handful of requests.
 */
export async function lookupChannels(req: ChannelsRequest): Promise<ChannelsResponse> {
  try {
    const paths = [FIRST_PAGE];
    for (let i = 0; i < paths.length; i++) {
      let page;
      try {
        page = parseListingPage(await getPage(paths[i]));
      } catch (e) {
        if (e instanceof NotFoundError) continue;
        throw e;
      }
      if (i === 0) paths.push(...page.tabs.filter(t => t !== FIRST_PAGE).slice(0, MAX_TABS));

      const hit = findEvent(page.events, req);
      if (!hit) continue;

      const wanted = new Set(req.countries.map(c => c.toUpperCase()));
      const sourceUrl = pageUrl(hit.path);
      const channels = hit.channels
        .filter(c => wanted.has(c.country))
        .map(c => ({ ...c, source: 'wheretowatchsports' as const, sourceUrl }));
      return { status: channels.length > 0 ? 'ok' : 'not_found', channels };
    }
    return { status: 'not_found', channels: [] };
  } catch (e) {
    if (e instanceof BlockedError) return { status: 'blocked', channels: [] };
    if (e instanceof UnexpectedPageError) return { status: 'error', channels: [] };
    console.error('lookup failed', e);
    return { status: 'error', channels: [] };
  }
}
