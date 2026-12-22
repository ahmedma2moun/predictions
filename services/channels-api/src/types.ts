export type ChannelsStatus = 'ok' | 'not_found' | 'blocked' | 'error';

export interface ChannelEntry {
  country: string;
  name: string;
  source: 'wheretowatchsports';
  sourceUrl: string;
}

export interface ChannelsRequest {
  home: string;
  away: string;
  competition?: string | null;
  kickoffUtc: string;
  countries: string[];
}

export interface ChannelsResponse {
  status: ChannelsStatus;
  channels: ChannelEntry[];
}

/** One fixture card from a wheretowatchsports.tv listing page. */
export interface ListingEvent {
  home: string;
  away: string;
  kickoffUtc: string; // ISO, from <time datetime>
  path: string;       // e.g. /football/italian-super-cup-supercoppa/inter-milan-vs-lazio/
  channels: { country: string; name: string }[];
}
