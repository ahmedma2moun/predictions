import { looksLikeChallenge } from './parse.js';

const BASE = 'https://wheretowatchsports.tv';
const USER_AGENT = 'PredictionsChannelsBot/1.0 (friends football predictions app; low volume)';
const MIN_GAP_MS = Number(process.env.FETCH_MIN_GAP_MS ?? 3000);
const CACHE_TTL_MS = 10 * 60 * 1000;

export class BlockedError extends Error {}

const cache = new Map<string, { at: number; html: string }>();
let chain: Promise<unknown> = Promise.resolve();
let lastRequestAt = 0;
let robotsDisallow: string[] | null = null;

/** One request at a time, with a minimum gap between requests. */
function serialize<T>(fn: () => Promise<T>): Promise<T> {
  const run = chain.then(async () => {
    const wait = lastRequestAt + MIN_GAP_MS - Date.now();
    if (wait > 0) await new Promise(r => setTimeout(r, wait));
    try { return await fn(); } finally { lastRequestAt = Date.now(); }
  });
  chain = run.catch(() => undefined);
  return run;
}

async function rawGet(path: string): Promise<{ status: number; html: string }> {
  const res = await fetch(`${BASE}${path}`, {
    headers: { 'User-Agent': USER_AGENT, Accept: 'text/html', 'Accept-Language': 'en' },
    signal: AbortSignal.timeout(20_000),
  });
  return { status: res.status, html: await res.text() };
}

/** Disallow rules that apply to us or to `*`. Fetched once per process. */
async function loadRobots(): Promise<string[]> {
  if (robotsDisallow) return robotsDisallow;
  const { status, html } = await rawGet('/robots.txt').catch(() => ({ status: 0, html: '' }));
  const rules: string[] = [];
  if (status === 200) {
    let applies = false;
    for (const line of html.split(/\r?\n/)) {
      const [k, ...rest] = line.split('#')[0].split(':');
      const key = k.trim().toLowerCase();
      const value = rest.join(':').trim();
      if (key === 'user-agent') applies = value === '*' || USER_AGENT.toLowerCase().includes(value.toLowerCase());
      else if (key === 'disallow' && applies && value) rules.push(value);
    }
  }
  robotsDisallow = rules;
  return rules;
}

/** GET a page, honouring robots.txt, rate limit and cache. Throws BlockedError on a block or challenge. */
export async function getPage(path: string): Promise<string> {
  const hit = cache.get(path);
  if (hit && Date.now() - hit.at < CACHE_TTL_MS) {
    console.log(`fetch ${path}: cached`);
    return hit.html;
  }

  const html = await serialize(async () => {
    const rules = await loadRobots();
    if (rules.some(r => path.startsWith(r))) throw new BlockedError(`robots.txt disallows ${path}`);
    const { status, html } = await rawGet(path);
    console.log(`fetch ${path}: HTTP ${status}, ${html.length} chars`);
    if (status === 403 || status === 429 || status === 503 || looksLikeChallenge(html)) {
      throw new BlockedError(`blocked (HTTP ${status})`);
    }
    if (status === 404) throw new NotFoundError(path);
    if (status !== 200) throw new Error(`unexpected HTTP ${status} for ${path}`);
    return html;
  });
  cache.set(path, { at: Date.now(), html });
  return html;
}

export class NotFoundError extends Error {}

export function pageUrl(path: string): string {
  return `${BASE}${path}`;
}

/** For POST /probe: what the site returns to this server. */
export async function probe(): Promise<Record<string, unknown>> {
  const pages = ['/robots.txt', '/football/'];
  const results: Record<string, unknown>[] = [];
  for (const path of pages) {
    const r = await serialize(() => rawGet(path)).catch(e => ({ status: 0, html: String(e) }));
    results.push({
      path,
      status: r.status,
      title: /<title>([^<]*)<\/title>/i.exec(r.html)?.[1] ?? null,
      bytes: r.html.length,
      challenge: looksLikeChallenge(r.html),
      ...(path === '/robots.txt' ? { robots: r.html.slice(0, 2000) } : {}),
    });
  }
  return { site: BASE, results };
}
