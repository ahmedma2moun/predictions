/**
 * The only channels kept, whatever their country, and the satellite each is on.
 * Matched at the start of a word; the first rule whose name matches decides.
 * `requires` narrows a broadcaster: SuperSport to Albania, Canal+ to Poland, beIN to MENA.
 */
const CHANNEL_RULES: { name: RegExp; requires?: RegExp; satellite: string }[] = [
  { name: /\bsuper ?sport/i, requires: /albania/i, satellite: 'Eutelsat 16' },
  { name: /\barena/i, satellite: 'Eutelsat 16' },
  { name: /\btring/i, satellite: 'Eutelsat 16' },
  { name: /\bcanal\+/i, requires: /\bpolska\b/i, satellite: 'Hotbird' },
  { name: /\bpolsat/i, satellite: 'Hotbird' },
  { name: /\beleven/i, satellite: 'Hotbird' },
  { name: /\bbein\b/i, requires: /\bmena\b/i, satellite: 'Nilesat' },
];

/** The satellite of a wanted channel, or null when the channel is not wanted. */
export function channelSatellite(name: string): string | null {
  const rule = CHANNEL_RULES.find(r => r.name.test(name));
  if (!rule || (rule.requires && !rule.requires.test(name))) return null;
  return rule.satellite;
}

export function isWantedChannel(name: string): boolean {
  return channelSatellite(name) !== null;
}

export interface GroupedChannels {
  countryCode: string;
  names: string[];
  /** Satellite by channel name; a name without a known satellite is absent. */
  satellites: Record<string, string>;
}

const regionNames = new Intl.DisplayNames(['en'], { type: 'region' });

/** English display name for an ISO alpha-2 code. */
export function countryName(code: string): string {
  return /^[A-Z]{2}$/.test(code) ? regionNames.of(code) ?? code : code;
}

/** Regional-indicator flag emoji for an ISO alpha-2 code. */
export function countryFlag(code: string): string {
  return [...code.toUpperCase()].map(c => String.fromCodePoint(0x1f1e6 + c.charCodeAt(0) - 65)).join('');
}
