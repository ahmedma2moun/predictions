import { BlockedError, NotFoundError, getPage, pageUrl } from './fetcher.js';
import { findEvent, nearMisses } from './match.js';
import { UnexpectedPageError, parseListingPage, parseMatchPage } from './parse.js';
import type { ChannelsRequest, ChannelsResponse, ListingEvent } from './types.js';

const FIRST_PAGE = '/football/';
const MAX_TABS = 8; // safety cap on day tabs followed

/** The match page's channels, or the listing card's when the page has none. */
async function matchPageChannels(hit: ListingEvent, label: string): Promise<ListingEvent['channels']> {
  if (!hit.path.startsWith('/')) return hit.channels;
  try {
    const channels = parseMatchPage(await getPage(hit.path));
    console.log(`${label}: ${channels.length} channels on the match page`);
    return channels.length > 0 ? channels : hit.channels;
  } catch (e) {
    if (e instanceof NotFoundError) return hit.channels;
    throw e;
  }
}

/**
 * wheretowatchsports.tv lists only the next few days, one page per day tab, and each fixture card
 * links to a match page with the full channel list. Pages are cached by the fetcher, so a batch of lookups shares
 * the same handful of requests.
 */
export async function lookupChannels(req: ChannelsRequest): Promise<ChannelsResponse> {
  const label = `lookup "${req.home}" v "${req.away}" ${req.kickoffUtc}`;
  const seen: ListingEvent[] = [];
  try {
    const paths = [FIRST_PAGE];
    for (let i = 0; i < paths.length; i++) {
      let page;
      try {
        page = parseListingPage(await getPage(paths[i]));
      } catch (e) {
        // A missing day tab is skipped; a missing main page means the site changed.
        if (e instanceof NotFoundError && i > 0) continue;
        throw e;
      }
      if (i === 0) paths.push(...page.tabs.filter(t => t !== FIRST_PAGE).slice(0, MAX_TABS));

      console.log(`${label}: ${paths[i]} has ${page.events.length} fixtures, tabs ${page.tabs.join(' ') || 'none'}`);
      seen.push(...page.events);

      const hit = findEvent(page.events, req);
      if (!hit) continue;

      console.log(`${label}: matched ${hit.path}, ${hit.channels.length} channels on the listing card`);
      const found = await matchPageChannels(hit, label);
      const sourceUrl = pageUrl(hit.path);
      const channels = found.map(c => ({ ...c, source: 'wheretowatchsports' as const, sourceUrl }));
      return { status: channels.length > 0 ? 'ok' : 'not_found', channels };
    }
    const near = nearMisses(seen, req).map(e => `"${e.home}" v "${e.away}" ${e.kickoffUtc}`);
    console.log(`${label}: not listed among ${seen.length} fixtures; closest: ${near.join('; ') || 'none'}`);
    return { status: 'not_found', channels: [] };
  } catch (e) {
    if (e instanceof BlockedError) {
      console.warn(`${label}: ${e.message}`);
      return { status: 'blocked', channels: [] };
    }
    if (e instanceof UnexpectedPageError) {
      console.error(`${label}: ${e.message}`);
      return { status: 'error', channels: [] };
    }
    console.error(`${label}: failed`, e);
    return { status: 'error', channels: [] };
  }
}
