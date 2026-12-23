import type { ListingEvent } from './types.js';

const KICKOFF_TOLERANCE_MS = 15 * 60 * 1000;

// Provider (football-data.org) name -> wheretowatchsports.tv name, both already normalised.
const ALIASES: Record<string, string> = {
  'internazionale': 'inter',
  'inter milan': 'inter',
  'fc internazionale milano': 'inter',
  'manchester united': 'man united',
  'manchester city': 'man city',
  'tottenham hotspur': 'tottenham',
  'wolverhampton wanderers': 'wolves',
  'newcastle united': 'newcastle',
  'brighton hove albion': 'brighton',
  'atletico madrid': 'atl madrid',
  'sporting cp': 'sporting cp',
  'sporting clube de portugal': 'sporting cp',
  'sporting lisbon': 'sporting cp',
  'paris saint germain': 'psg',
  'bayern munich': 'bayern',
  'borussia dortmund': 'dortmund',
  'ac milan': 'milan',
  'as roma': 'roma',
};

const NOISE = new Set(['fc', 'cf', 'afc', 'sc', 'ac', 'cd', 'ud', 'fk', 'sk', 'club']);

export function normalizeTeam(name: string): string {
  const base = name
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
  if (ALIASES[base]) return ALIASES[base];
  const stripped = base.split(' ').filter(t => !NOISE.has(t)).join(' ');
  return ALIASES[stripped] ?? stripped;
}

/** Finds the listing event whose teams both match and whose kick-off is within 15 minutes (UTC). */
export function findEvent<T extends Pick<ListingEvent, 'home' | 'away' | 'kickoffUtc'>>(
  events: T[],
  req: { home: string; away: string; kickoffUtc: string },
): T | null {
  const home = normalizeTeam(req.home);
  const away = normalizeTeam(req.away);
  const kickoff = new Date(req.kickoffUtc).getTime();
  if (Number.isNaN(kickoff)) return null;
  return events.find(e =>
    normalizeTeam(e.home) === home &&
    normalizeTeam(e.away) === away &&
    Math.abs(new Date(e.kickoffUtc).getTime() - kickoff) <= KICKOFF_TOLERANCE_MS,
  ) ?? null;
}

/** For logs when nothing matched: fixtures sharing a team name, or kicking off at the same time. */
export function nearMisses<T extends Pick<ListingEvent, 'home' | 'away' | 'kickoffUtc'>>(
  events: T[],
  req: { home: string; away: string; kickoffUtc: string },
  limit = 5,
): T[] {
  const teams = [normalizeTeam(req.home), normalizeTeam(req.away)];
  const kickoff = new Date(req.kickoffUtc).getTime();
  const sharesTeam = (e: T) => [e.home, e.away].some(n => teams.includes(normalizeTeam(n)));
  const sameTime = (e: T) => Math.abs(new Date(e.kickoffUtc).getTime() - kickoff) <= KICKOFF_TOLERANCE_MS;
  return [...events.filter(sharesTeam), ...events.filter(e => !sharesTeam(e) && sameTime(e))].slice(0, limit);
}
