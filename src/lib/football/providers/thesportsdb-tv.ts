import { logger } from '@/lib/logger';
import type { APIBroadcast } from '../types';

// TheSportsDB TV listings — a standalone broadcast source, independent of FOOTBALL_PROVIDER.
// football-data.org (the default fixture provider) has no broadcast data, and its fixture ids are
// not TheSportsDB event ids, so listings are matched to our matches by date + team names.
//
// GET /api/v1/json/{key}/eventstv.php?d=YYYY-MM-DD&s=Soccer → { tvevents: [...] }
// Field names are read defensively: coverage is crowd-sourced and the payload is lightly documented.

interface TSDBTvEvent {
  idEvent?: string | null;
  strEvent?: string | null;
  strHomeTeam?: string | null;
  strAwayTeam?: string | null;
  strChannel?: string | null;
  strCountry?: string | null;
  strLogo?: string | null;
}

function firstArray<T>(json: Record<string, unknown>): T[] {
  for (const value of Object.values(json)) {
    if (Array.isArray(value)) return value as T[];
  }
  return [];
}

const NOISE_WORDS = new Set(['fc', 'cf', 'afc', 'sc', 'ac', 'as', 'ssc', 'fk', 'sk', 'club', 'the']);

/** "Manchester United FC" / "Manchester United" / "Man. United" style names → comparable token string. */
export function normalizeTeamName(name: string): string {
  return name
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9 ]+/g, ' ')
    .split(/\s+/)
    .filter(w => w && !NOISE_WORDS.has(w))
    .join(' ');
}

function namesMatch(a: string, b: string): boolean {
  const x = normalizeTeamName(a);
  const y = normalizeTeamName(b);
  if (!x || !y) return false;
  return x === y || x.includes(y) || y.includes(x);
}

function eventTeams(e: TSDBTvEvent): { home: string; away: string } | null {
  if (e.strHomeTeam && e.strAwayTeam) return { home: e.strHomeTeam, away: e.strAwayTeam };
  // "Arsenal vs Chelsea" fallback
  const parts = (e.strEvent ?? '').split(/\s+vs\.?\s+/i);
  return parts.length === 2 ? { home: parts[0], away: parts[1] } : null;
}

export interface TvLookup {
  /** Kickoff date, UTC, YYYY-MM-DD. */
  date: string;
  homeTeamName: string;
  awayTeamName: string;
  /** TheSportsDB event id when the fixture provider is TheSportsDB itself (exact match). */
  eventId?: number | null;
}

export function isBroadcastConfigured(): boolean {
  return !!process.env.THESPORTSDB_API_KEY;
}

export async function fetchTvListings(lookup: TvLookup): Promise<APIBroadcast[]> {
  const key = process.env.THESPORTSDB_API_KEY;
  if (!key) return [];

  const url = new URL(`https://www.thesportsdb.com/api/v1/json/${key}/eventstv.php`);
  url.searchParams.set('d', lookup.date);
  url.searchParams.set('s', 'Soccer');

  const t0 = Date.now();
  const res = await fetch(url.toString(), { next: { revalidate: 0 }, signal: AbortSignal.timeout(10_000) });
  if (!res.ok) {
    logger.error(`[thesportsdb-tv] ${res.status} ${res.statusText} — eventstv ${lookup.date} (${Date.now() - t0}ms)`);
    throw new Error(`thesportsdb tv error: ${res.status}`);
  }
  const text = await res.text();
  const events = text ? firstArray<TSDBTvEvent>(JSON.parse(text) as Record<string, unknown>) : [];

  const matching = events.filter(e => {
    if (lookup.eventId && e.idEvent && Number(e.idEvent) === lookup.eventId) return true;
    const teams = eventTeams(e);
    return !!teams
      && namesMatch(teams.home, lookup.homeTeamName)
      && namesMatch(teams.away, lookup.awayTeamName);
  });

  const seen = new Set<string>();
  const out: APIBroadcast[] = [];
  for (const e of matching) {
    const channel = e.strChannel?.trim();
    if (!channel) continue;
    const country = e.strCountry?.trim() || 'Unknown';
    const id = `${country}|${channel}`.toLowerCase();
    if (seen.has(id)) continue;
    seen.add(id);
    out.push({ channel, country, logo: e.strLogo || null });
  }
  return out;
}
