import { createHash } from 'node:crypto';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import type { Chain } from './chain.js';
import { ChainError, SEND_GAS } from './chain.js';
import type { Config } from './config.js';
import { clientIp, SlidingWindow } from './ratelimit.js';
import { attemptSchema, fundSchema, isValidGnoAddress, verifyAttemptSig } from './validate.js';

export const FUND_NOTE =
  'This is test GNOT on the Onyx testnet. It has no value. A practice run sends whatever is left back to this relayer when it ends.';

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
  const fundIp = new SlidingWindow(cfg.fundIpPerHour, 3_600_000, now);
  const fundDay = new SlidingWindow(cfg.fundPerDay, 86_400_000, now);
  const granted = new Map<string, { at: number; body: Record<string, unknown> }>();
  const granting = new Set<string>();
  const stats = { funded: 0, relayed: 0, refusedLocally: 0, failed: 0, lastTx: '', lastAt: 0, started: now() };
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

  /** POST /fund: a small grant of test GNOT to one brand-new address, so a browser tab can run the practice flow. */
  async function fund(req: IncomingMessage, res: ServerResponse) {
    const ip = clientIp(req.headers['x-forwarded-for'] as string | undefined, req.socket.remoteAddress, cfg.trustHops);
    let raw: string;
    try {
      raw = await readBody(req);
    } catch (e) {
      return send(res, (e as { code?: number }).code ?? 400, { ok: false, error: (e as Error).message });
    }
    let json: unknown;
    try { json = JSON.parse(raw); } catch { return send(res, 400, { ok: false, error: 'body is not JSON' }); }
    const parsed = fundSchema.safeParse(json);
    if (!parsed.success) return send(res, 400, { ok: false, error: parsed.error.issues.map((i) => `${i.path.join('.') || 'body'}: ${i.message}`).join('; ') });
    const addr = parsed.data.addr;
    if (!isValidGnoAddress(addr)) return send(res, 400, { ok: false, error: 'addr is not a valid g1 address (checksum does not match)' });
    if (cfg.chainId === 'gnoland-1') return send(res, 403, { ok: false, error: 'test GNOT is never sent on mainnet' });

    // One grant per address. Asking again returns the first answer and spends nothing.
    const prev = granted.get(addr);
    if (prev) return send(res, 200, { ...prev.body, repeated: true });
    if (granting.has(addr)) return send(res, 409, { ok: false, error: 'a grant to this address is already being sent, try again in a few seconds' });

    if (!fundIp.take(ip)) {
      return send(res, 429, { ok: false, error: `rate limit: at most ${cfg.fundIpPerHour} grants per hour from one network address` }, { 'retry-after': String(fundIp.retryAfterSec(ip)) });
    }
    if (!fundDay.take('*')) {
      fundIp.refund(ip);
      return send(res, 429, { ok: false, error: `the relayer has given its ${cfg.fundPerDay} daily grants already; try again tomorrow` }, { 'retry-after': String(fundDay.retryAfterSec('*')) });
    }
    const giveBack = () => { fundIp.refund(ip); fundDay.refund('*'); };
    granting.add(addr);
    try {
      const bal = await balance();
      if (bal - cfg.fundUgnot < cfg.minBalanceUgnot) {
        giveBack();
        return send(res, 503, { ok: false, error: 'the relayer is low on test GNOT and cannot give a grant right now; try later or fund your own testnet account' });
      }
      if ((await chain.balanceOf(addr)) > 0) {
        giveBack();
        return send(res, 409, { ok: false, error: 'this address already holds test GNOT; grants are only for brand-new addresses' });
      }
      const r = await chain.fund(addr, cfg.fundUgnot, 'coalmine practice grant');
      stats.funded++;
      balCache.at = 0;
      const out = { ok: true, txHash: r.txHash, height: r.height, amountUgnot: cfg.fundUgnot, relayer: chain.address(), gasUsed: r.gasUsed, note: FUND_NOTE };
      granted.set(addr, { at: now(), body: out });
      if (granted.size > 5000) for (const k of granted.keys()) { granted.delete(k); if (granted.size <= 4000) break; }
      return send(res, 200, out);
    } catch (e) {
      giveBack();
      stats.failed++;
      return send(res, 502, { ok: false, error: (e as Error).message.slice(0, 400) });
    } finally {
      granting.delete(addr);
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
      fund: {
        amountUgnot: cfg.fundUgnot,
        perIpPerHour: cfg.fundIpPerHour,
        perDay: cfg.fundPerDay,
        grantedTotal: stats.funded,
        remainingToday: fundDay.remaining('*'),
        // grants the current balance can still pay for (amount plus the send fee), keeping the reserve
        remainingByBalance: bal === null ? null : Math.max(0, Math.floor((bal - cfg.minBalanceUgnot) / (cfg.fundUgnot + Math.ceil((SEND_GAS / 1000) * cfg.gasPricePer1000)))),
      },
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
      if (req.method === 'POST' && url === '/fund') return await fund(req, res);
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
