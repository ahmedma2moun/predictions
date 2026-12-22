import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { timingSafeEqual } from 'node:crypto';
import { probe } from './fetcher.js';
import { lookupChannels } from './lookup.js';
import type { ChannelsRequest } from './types.js';

const SECRET = process.env.CHANNELS_API_SECRET;
const PORT = Number(process.env.PORT ?? 8080);

function authorized(req: IncomingMessage): boolean {
  if (!SECRET) return false;
  const given = Buffer.from(req.headers.authorization ?? '');
  const expected = Buffer.from(`Bearer ${SECRET}`);
  return given.length === expected.length && timingSafeEqual(given, expected);
}

async function readJson(req: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const c of req) {
    size += (c as Buffer).length;
    if (size > 100_000) throw new Error('body too large');
    chunks.push(c as Buffer);
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}

function send(res: ServerResponse, status: number, body: unknown) {
  res.writeHead(status, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(body));
}

function isChannelsRequest(b: unknown): b is ChannelsRequest {
  const r = b as ChannelsRequest;
  return !!r && typeof r.home === 'string' && typeof r.away === 'string' &&
    typeof r.kickoffUtc === 'string' && Array.isArray(r.countries);
}

createServer(async (req, res) => {
  try {
    if (req.method === 'GET' && req.url === '/health') return send(res, 200, { ok: true });
    if (req.method !== 'POST') return send(res, 405, { error: 'Method not allowed' });
    if (!authorized(req)) return send(res, 401, { error: 'Unauthorized' });

    if (req.url === '/probe') return send(res, 200, await probe());
    if (req.url === '/channels') {
      const body = await readJson(req);
      if (!isChannelsRequest(body)) return send(res, 400, { error: 'Invalid body' });
      return send(res, 200, await lookupChannels(body));
    }
    return send(res, 404, { error: 'Not found' });
  } catch (e) {
    console.error(e);
    return send(res, 500, { status: 'error', channels: [] });
  }
}).listen(PORT, () => console.log(`channels-api listening on ${PORT}`));
