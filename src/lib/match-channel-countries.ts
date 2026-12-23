/**
 * Only channels from these broadcasters are stored, whatever their country.
 * Matched at the start of a word, so "Canal+" counts but "Canale 5" does not.
 */
const WANTED_CHANNELS = [/\barena/i, /\btring/i, /\bbein/i, /\bcanal(?![a-z])/i, /\bpolsat/i];
const SUPERSPORT = /\bsuper ?sport/i;

/** SuperSport counts only for its Albanian channels (the name says "Albania"). */
export function isWantedChannel(name: string): boolean {
  if (SUPERSPORT.test(name)) return /albania/i.test(name);
  return WANTED_CHANNELS.some(pattern => pattern.test(name));
}

export interface GroupedChannels {
  countryCode: string;
  names: string[];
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
