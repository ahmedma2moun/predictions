/**
 * Only channels from these broadcasters are stored, whatever their country.
 * Matched at the start of a word.
 */
const WANTED_CHANNELS = [/\barena/i, /\btring/i, /\bpolsat/i];
const SUPERSPORT = /\bsuper ?sport/i;

/** SuperSport counts only for its Albanian channels (the name says "Albania"). */
export function isWantedChannel(name: string): boolean {
  if (SUPERSPORT.test(name)) return /albania/i.test(name);
  // Canal+ counts only for its Polish channels, beIN only for MENA.
  if (/\bcanal\+/i.test(name)) return /\bpolska\b/i.test(name);
  if (/\bbein\b/i.test(name)) return /\bmena\b/i.test(name);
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
