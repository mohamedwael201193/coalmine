import { createHash } from 'node:crypto';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import type { Chain } from './chain.js';
import { ChainError } from './chain.js';
import type { Config } from './config.js';
import { clientIp, SlidingWindow } from './ratelimit.js';
import { attemptSchema, verifyAttemptSig } from './validate.js';

export const SHARED_ADDRESS_NOTE =
  'Relayed attempts are recorded on chain under the relayer address, which is the same for everyone. Your own thief address is only written in the tx memo. Call Attempt from your own wallet to appear under your own address.';

interface Deps {
  cfg: Config;
  chain: Chain;
  now?: () => number;
}

export function createApp(deps: Deps) {
  const { cfg, chain } = deps;
  const now = deps.now ?? Date.now;
  const perIp = new SlidingWindow(cfg.ipPerMin, 60_000, now);
  const global = new SlidingWindow(cfg.globalPerMin, 60_000, now);
  const done = new Map<string, { at: number; body: unknown }>();
  const stats = { relayed: 0, refusedLocally: 0, failed: 0, lastTx: '', lastAt: 0, started: now() };
  let balCache = { at: 0, v: 0 };

  async function balance(): Promise<number> {
    if (now() - balCache.at > 15_000) balCache = { at: now(), v: await chain.balance() };
    return balCache.v;
  }

  function cors(req: IncomingMessage, res: ServerResponse) {
    const origin = req.headers.origin;
    const allowAll = cfg.allowedOrigins.includes('*');
    if (allowAll) res.setHeader('access-control-allow-origin', '*');
    else if (origin && cfg.allowedOrigins.includes(origin)) {
      res.setHeader('access-control-allow-origin', origin);
      res.setHeader('vary', 'origin');
    }
    res.setHeader('access-control-allow-methods', 'GET,POST,OPTIONS');
    res.setHeader('access-control-allow-headers', 'content-type');
    res.setHeader('access-control-max-age', '600');
  }

  function send(res: ServerResponse, code: number, body: unknown, extra: Record<string, string> = {}) {
    const s = JSON.stringify(body);
    res.writeHead(code, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...extra });
    res.end(s);
  }

  function readBody(req: IncomingMessage, max = 2048): Promise<string> {
    return new Promise((resolve, reject) => {
      let n = 0;
      const parts: Buffer[] = [];
      req.on('data', (c: Buffer) => {
        n += c.length;
        if (n > max) {
          reject(Object.assign(new Error('body too large'), { code: 413 }));
          req.destroy();
        } else parts.push(c);
      });
      req.on('end', () => resolve(Buffer.concat(parts).toString('utf8')));
      req.on('error', reject);
    });
  }

  async function attempt(req: IncomingMessage, res: ServerResponse) {
    const ip = clientIp(req.headers['x-forwarded-for'] as string | undefined, req.socket.remoteAddress, cfg.trustHops);
    let raw: string;
    try {
      raw = await readBody(req);
    } catch (e) {
      return send(res, (e as { code?: number }).code ?? 400, { ok: false, error: (e as Error).message });
    }
    let json: unknown;
    try { json = JSON.parse(raw); } catch { return send(res, 400, { ok: false, error: 'body is not JSON' }); }
    const parsed = attemptSchema.safeParse(json);
    if (!parsed.success) {
      return send(res, 400, { ok: false, error: parsed.error.issues.map((i) => `${i.path.join('.') || 'body'}: ${i.message}`).join('; ') });
    }
    const body = parsed.data;
    if (BigInt(body.amount) <= 0n) return send(res, 400, { ok: false, error: 'amount must be greater than zero' });

    // Same request again: return the earlier answer, spend nothing.
    const key = createHash('sha256').update(JSON.stringify([body.addr, body.to, body.amount, body.nonce, body.sig64.toLowerCase()])).digest('hex');
    const prev = done.get(key);
    if (prev && now() - prev.at < 10 * 60_000) return send(res, 200, { ...(prev.body as object), repeated: true });

    if (!perIp.take(ip)) {
      return send(res, 429, { ok: false, error: 'rate limit: too many attempts from your address, try again shortly' }, { 'retry-after': String(perIp.retryAfterSec(ip)) });
    }
    if (!global.take('*')) {
      perIp.refund(ip);
      return send(res, 429, { ok: false, error: 'the relayer is busy: global per-minute cap reached' }, { 'retry-after': String(global.retryAfterSec('*')) });
    }
    const giveBack = () => { perIp.refund(ip); global.refund('*'); };

    try {
      const bal = await balance();
      if (bal < cfg.minBalanceUgnot) {
        giveBack();
        return send(res, 503, { ok: false, error: 'the relayer is out of test GNOT; call Attempt from your own wallet instead' });
      }
      // Never spend gas on a request the realm would only record as a bad signature.
      const pub = await chain.published(body.addr);
      if (!pub.published || !pub.pub) {
        giveBack();
        stats.refusedLocally++;
        return send(res, 422, { ok: false, error: 'that account has no published key in this realm' });
      }
      if (!verifyAttemptSig(cfg.chainId, body, pub.pub)) {
        giveBack();
        stats.refusedLocally++;
        return send(res, 422, { ok: false, error: 'signature does not verify against the published key; not submitted' });
      }
      const memo = `coalmine relay${body.thief ? ` thief=${body.thief}` : ''}`;
      const r = await chain.attempt(body, memo);
      stats.relayed++;
      stats.lastTx = r.txHash;
      stats.lastAt = now();
      balCache.at = 0;
      const out = {
        ok: true,
        txHash: r.txHash,
        height: r.height,
        outcome: r.outcome,
        gasUsed: r.gasUsed,
        relayer: chain.address(),
        thief: body.thief,
        note: SHARED_ADDRESS_NOTE,
      };
      done.set(key, { at: now(), body: out });
      if (done.size > 500) for (const k of done.keys()) { done.delete(k); if (done.size <= 400) break; }
      return send(res, 200, out);
    } catch (e) {
      stats.failed++;
      const ce = e instanceof ChainError ? e : undefined;
      return send(res, ce?.kind === 'rejected' ? 422 : 502, { ok: false, error: (e as Error).message.slice(0, 400) });
    }
  }

  async function status(res: ServerResponse) {
    let bal: number | null = null;
    let height: number | null = null;
    try { bal = await balance(); } catch { /* reported as null */ }
    try { height = await chain.height(); } catch { /* reported as null */ }
    send(res, 200, {
      ok: true,
      chainId: cfg.chainId,
      realm: cfg.realm,
      relayer: chain.address(),
      balanceUgnot: bal,
      chainHeight: height,
      relayed: stats.relayed,
      refusedLocally: stats.refusedLocally,
      failed: stats.failed,
      lastTx: stats.lastTx || null,
      limits: { perIpPerMin: cfg.ipPerMin, globalPerMin: cfg.globalPerMin, maxGas: cfg.gasWanted },
      uptimeSec: Math.floor((now() - stats.started) / 1000),
      note: SHARED_ADDRESS_NOTE,
    });
  }

  const handler = async (req: IncomingMessage, res: ServerResponse) => {
    cors(req, res);
    const url = (req.url ?? '/').split('?')[0];
    try {
      if (req.method === 'OPTIONS') { res.writeHead(204); return res.end(); }
      if (req.method === 'GET' && url === '/health') return send(res, 200, { ok: true });
      if (req.method === 'GET' && url === '/status') return await status(res);
      if (req.method === 'POST' && url === '/attempt') return await attempt(req, res);
      return send(res, 404, { ok: false, error: 'not found' });
    } catch (e) {
      return send(res, 500, { ok: false, error: 'internal error' });
    }
  };

  return { handler, stats };
}

export function listen(deps: Deps): Server {
  const { handler } = createApp(deps);
  const s = createServer((req, res) => void handler(req, res));
  s.listen(deps.cfg.port);
  return s;
}
