import * as cheerio from 'cheerio';
import type { ListingEvent } from './types.js';

/** Raised when a page is not the structure we know (changed layout or a challenge page). */
export class UnexpectedPageError extends Error {}

const CHALLENGE_MARKERS = ['just a moment', 'cf-chl', 'captcha', 'attention required', 'verify you are human'];

export function looksLikeChallenge(html: string): boolean {
  const lower = html.slice(0, 20_000).toLowerCase();
  return CHALLENGE_MARKERS.some(m => lower.includes(m));
}

export interface ListingPage {
  events: ListingEvent[];
  /** Day-tab paths from the date navigation, e.g. ["/football/", "/football/tomorrow/", ...]. */
  tabs: string[];
}

/**
 * A football listing page (`/football/`, `/football/tomorrow/`, ...). Every fixture card already
 * carries its channels: `span.channel-tag[data-ch-country]`. Radio and highlights entries and
 * status notes (e.g. "** POSTPONED **", which has no country) are not TV channels and are dropped.
 * Programme cards (one `team-badge`, e.g. "BBC Euro Leagues") are not matches and are skipped.
 */
export function parseListingPage(html: string): ListingPage {
  const $ = cheerio.load(html);
  const tabs = $('nav.date-nav a.date-tab').map((_, a) => $(a).attr('href')).get().filter(Boolean) as string[];
  const cards = $('a.fixture-card');
  if (cards.length === 0 && $('nav.date-nav').length === 0) {
    throw new UnexpectedPageError('listing page has neither fixture cards nor date navigation');
  }

  const events: ListingEvent[] = [];
  cards.each((_, el) => {
    const card = $(el);
    const path = card.attr('href');
    const datetime = card.find('.fixture-meta time[datetime]').first().attr('datetime');
    const badges = card.find('.fixture-teams .team-badge');
    if (!path || !datetime || badges.length !== 2 || badges.filter('.programme-name').length > 0) return;
    const kickoff = new Date(datetime);
    if (Number.isNaN(kickoff.getTime())) return;

    const channels: ListingEvent['channels'] = [];
    const seen = new Set<string>();
    card.find('.fixture-channels .channel-tag[data-ch-country]').each((__, tag) => {
      const t = $(tag);
      if (t.find('.channel-type-radio, .channel-type-highlights').length > 0) return;
      const country = (t.attr('data-ch-country') ?? '').toUpperCase();
      // Own text nodes only: the tag also holds the logo, flag and chips.
      const name = t.contents().filter((___, n) => n.type === 'text').text().replace(/\s+/g, ' ').trim();
      const key = `${country}|${name}`;
      if (!/^[A-Z]{2}$/.test(country) || !name || seen.has(key)) return;
      seen.add(key);
      channels.push({ country, name });
    });

    events.push({
      home: badges.eq(0).text().trim(),
      away: badges.eq(1).text().trim(),
      kickoffUtc: kickoff.toISOString(),
      path,
      channels,
    });
  });
  return { events, tabs };
}

/**
 * A single match page. Its list is much fuller than the listing card, which can be empty.
 * Radio and highlights entries carry a type badge and are dropped, as on listing cards.
 */
export function parseMatchPage(html: string): ListingEvent['channels'] {
  const $ = cheerio.load(html);
  if ($('.fixture-detail-card').length === 0) {
    throw new UnexpectedPageError('match page has no fixture detail card');
  }
  const channels: ListingEvent['channels'] = [];
  const seen = new Set<string>();
  $('a.fixture-detail-channel').each((_, el) => {
    const row = $(el);
    if (row.find('.channel-type-radio, .channel-type-highlights').length > 0) return;
    // The name is the only span without a class; the others hold the flag and chips.
    const name = row.children('span:not([class])').first().text().replace(/\s+/g, ' ').trim();
    const country = (row.find('.ch-flag img').attr('alt') ?? '').toUpperCase();
    const key = `${country}|${name}`;
    if (!/^[A-Z]{2}$/.test(country) || !name || seen.has(key)) return;
    seen.add(key);
    channels.push({ country, name });
  });
  return channels;
}
