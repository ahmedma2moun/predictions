/**
 * Countries whose TV channels are fetched and shown for each match (ISO 3166-1 alpha-2).
 * One constant, sent to the channels API and used to filter what is stored.
 */
export const CHANNEL_COUNTRIES = ['AL', 'PL', 'EG', 'SA', 'HR', 'IL', 'RS', 'BA'] as const;

export type ChannelCountry = (typeof CHANNEL_COUNTRIES)[number];

export interface GroupedChannels {
  countryCode: string;
  names: string[];
}

export function isChannelCountry(code: string): code is ChannelCountry {
  return (CHANNEL_COUNTRIES as readonly string[]).includes(code);
}

/** English display names. Native apps carry the same table so all three render identically. */
export const CHANNEL_COUNTRY_NAMES: Record<ChannelCountry, string> = {
  AL: 'Albania',
  PL: 'Poland',
  EG: 'Egypt',
  SA: 'Saudi Arabia',
  HR: 'Croatia',
  IL: 'Israel',
  RS: 'Serbia',
  BA: 'Bosnia and Herzegovina',
};

/** Regional-indicator flag emoji for an ISO alpha-2 code. */
export function countryFlag(code: string): string {
  return [...code.toUpperCase()].map(c => String.fromCodePoint(0x1f1e6 + c.charCodeAt(0) - 65)).join('');
}
