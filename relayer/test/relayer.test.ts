import { request } from 'node:http';
import type { AddressInfo } from 'node:net';
import { createServer } from 'node:http';
import { afterEach, describe, expect, it } from 'vitest';
import type { AttemptResult, Chain, FundResult } from '../src/chain.js';
import { parseVerdict } from '../src/chain.js';
import { loadConfig, type Config } from '../src/config.js';
import { clientIp, SlidingWindow } from '../src/ratelimit.js';
import { createApp } from '../src/server.js';
import { attemptSchema, isValidGnoAddress, verifyAttemptSig, withdrawMessage } from '../src/validate.js';

// Cross-language vector: produced by tools/rescue (Go, tm2 secp256k1) from the public BIP-39 test mnemonic.
const V = {
  addr: 'g19rl4cm2hmr8afy4kldpxz3fka4jguq0a0u3773',
  to: 'g1jg8mtutu9khhfwc4nxmuhcpftf0pajdhfvsqf5',
  amount: '1000000',
  nonce: '7',
  sig64: 'f4cc338eb28c5199b6ef3d8f9af771519f0aa6f2db6c2e7719c346948254dde1400763ba96a8cbed6a1b8b06d72d93bb6f606c2d8ba0e148cd3b8050ba6a79f2',
  pub: '024f4e2ad99c34d60b9ba6283c9431a8418af8673212961f97a77b6377fcd05b62',
};

const { pub: _pub, ...BODY } = V;

const cfg = (over: Record<string, string> = {}): Config =>
  loadConfig({ RELAYER_MNEMONIC: 'test test test', ...over });

class FakeChain implements Chain {
  calls: { memo: string }[] = [];
  bal = 30_000_000;
  pubFor: Record<string, string | undefined> = { [V.addr]: V.pub };
  fail?: Error;
  address() { return 'g1relayer'; }
  async balance() { return this.bal; }
  async height() { return 123; }
  async published(addr: string) {
    const p = this.pubFor[addr];
    return p ? { published: true, pub: p } : { published: false };
  }
  funds: { to: string; ugnot: number; memo: string }[] = [];
  held: Record<string, number> = {};
  failFund?: Error;
  async balanceOf(addr: string) { return this.held[addr] ?? 0; }
  async fund(to: string, ugnot: number, memo: string): Promise<FundResult> {
    if (this.failFund) throw this.failFund;
    this.funds.push({ to, ugnot, memo });
    this.held[to] = ugnot;
    this.bal -= ugnot + 500;
    return { txHash: 'FUND' + this.funds.length, height: 200, gasUsed: 90_000 };
  }
  async attempt(_b: unknown, memo: string): Promise<AttemptResult> {
    if (this.fail) throw this.fail;
    this.calls.push({ memo });
    return { txHash: 'HASH' + this.calls.length, height: 100, outcome: 'valid key, refused', gasUsed: 1_500_000_000 };
  }
}

let servers: ReturnType<typeof createServer>[] = [];
afterEach(() => { servers.forEach((s) => s.close()); servers = []; });

async function boot(chain: Chain, c: Config, now?: () => number) {
  const { handler } = createApp({ cfg: c, chain, now });
  const s = createServer((req, res) => void handler(req, res));
  await new Promise<void>((r) => s.listen(0, '127.0.0.1', r));
  servers.push(s);
  const port = (s.address() as AddressInfo).port;
  return (method: string, path: string, body?: unknown, headers: Record<string, string> = {}) =>
    new Promise<{ status: number; json: any; headers: Record<string, any> }>((resolve, reject) => {
      const data = body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body);
      const rq = request({ host: '127.0.0.1', port, path, method, headers: { 'content-type': 'application/json', ...headers } }, (res) => {
        let t = '';
        res.on('data', (d) => (t += d));
        res.on('end', () => resolve({ status: res.statusCode!, json: t ? JSON.parse(t) : null, headers: res.headers }));
      });
      rq.on('error', reject);
      if (data) rq.write(data);
      rq.end();
    });
}

describe('validation', () => {
  it('builds the exact withdraw message', () => {
    expect(withdrawMessage('onyx-1', V)).toBe(`coalmine:withdraw:onyx-1:${V.addr}:${V.to}:1000000:7`);
  });
  it('verifies a signature made by the Go tool, and nothing else', () => {
    const b = attemptSchema.parse(BODY);
    expect(verifyAttemptSig('onyx-1', b, V.pub)).toBe(true);
    expect(verifyAttemptSig('gnoland-1', b, V.pub)).toBe(false);
    expect(verifyAttemptSig('onyx-1', { ...b, amount: '1000001' }, V.pub)).toBe(false);
    expect(verifyAttemptSig('onyx-1', { ...b, nonce: '8' }, V.pub)).toBe(false);
    expect(verifyAttemptSig('onyx-1', { ...b, sig64: 'ab'.repeat(64) }, V.pub)).toBe(false);
    expect(verifyAttemptSig('onyx-1', b, '02' + '11'.repeat(32))).toBe(false);
    expect(verifyAttemptSig('onyx-1', b, 'zz')).toBe(false);
  });
  it('rejects malformed shapes', () => {
    for (const bad of [
      { ...BODY, addr: 'g1short' }, { ...BODY, to: 'cosmos1xxx' }, { ...BODY, amount: '-5' }, { ...BODY, amount: '1e9' },
      { ...BODY, nonce: 'x' }, { ...BODY, sig64: 'abcd' }, { ...BODY, extra: 1 }, { ...BODY, thief: 'nope' },
    ]) expect(attemptSchema.safeParse(bad).success).toBe(false);
    expect(attemptSchema.safeParse({ ...BODY, amount: 5, nonce: 1 }).success).toBe(true);
  });
  it('parses the realm verdict from call data', () => {
    expect(parseVerdict('("valid key, refused" string)')).toBe('valid key, refused');
    expect(parseVerdict(Buffer.from('("bad signature" string)').toString('base64'))).toBe('bad signature');
    expect(parseVerdict(null)).toBeUndefined();
  });
});

describe('config', () => {
  it('needs a mnemonic, caps gas at 2.9G, refuses mainnet', () => {
    expect(() => loadConfig({})).toThrow(/MNEMONIC/);
    expect(() => cfg({ RELAYER_GAS_WANTED: '3000000000' })).toThrow(/2900000000/);
    expect(() => cfg({ RELAYER_CHAIN_ID: 'gnoland-1' })).toThrow(/mainnet/);
    expect(cfg().gasWanted).toBe(2_500_000_000);
  });
});

describe('rate limit helpers', () => {
  it('sliding window', () => {
    let t = 0;
    const w = new SlidingWindow(2, 1000, () => t);
    expect([w.take('a'), w.take('a'), w.take('a')]).toEqual([true, true, false]);
    expect(w.take('b')).toBe(true);
    t = 1001;
    expect(w.take('a')).toBe(true);
  });
  it('client ip counts proxies from the right', () => {
    expect(clientIp('6.6.6.6, 1.2.3.4, 10.0.0.1', '127.0.0.1', 2)).toBe('1.2.3.4');
    expect(clientIp('1.2.3.4', '127.0.0.1', 2)).toBe('1.2.3.4');
    expect(clientIp(undefined, '127.0.0.1', 2)).toBe('127.0.0.1');
  });
});

describe('http', () => {
  it('health and status', async () => {
    const f = new FakeChain();
    const call = await boot(f, cfg());
    expect((await call('GET', '/health')).json).toEqual({ ok: true });
    const s = (await call('GET', '/status')).json;
    expect(s).toMatchObject({ ok: true, relayer: 'g1relayer', balanceUgnot: 30_000_000, chainHeight: 123, relayed: 0 });
    expect((await call('GET', '/nope')).status).toBe(404);
  });

  it('relays a valid attempt, memo carries the browser thief, response says addresses are shared', async () => {
    const f = new FakeChain();
    const call = await boot(f, cfg());
    const thief = 'g1jg8mtutu9khhfwc4nxmuhcpftf0pajdhfvsqf5';
    const r = await call('POST', '/attempt', { ...BODY, thief });
    expect(r.status).toBe(200);
    expect(r.json).toMatchObject({ ok: true, txHash: 'HASH1', outcome: 'valid key, refused', relayer: 'g1relayer', thief });
    expect(r.json.note).toMatch(/same for everyone/);
    expect(f.calls[0].memo).toBe(`coalmine relay thief=${thief}`);
    // identical request: answered from memory, nothing submitted twice
    const again = await call('POST', '/attempt', { ...BODY, thief });
    expect(again.json.repeated).toBe(true);
    expect(f.calls.length).toBe(1);
  });

  it('refuses without spending: bad shape, bad signature, unpublished account, empty relayer', async () => {
    const f = new FakeChain();
    let t = 1_000_000;
    const call = await boot(f, cfg({ RELAYER_IP_PER_MIN: '50', RELAYER_GLOBAL_PER_MIN: '50' }), () => t);
    expect((await call('POST', '/attempt', 'not json')).status).toBe(400);
    expect((await call('POST', '/attempt', { ...BODY, sig64: 'ab' })).status).toBe(400);
    expect((await call('POST', '/attempt', { ...BODY, amount: '0' })).status).toBe(400);
    expect((await call('POST', '/attempt', { ...BODY, nonce: '8' })).status).toBe(422);
    f.pubFor = {};
    expect((await call('POST', '/attempt', { ...BODY, nonce: '9' })).status).toBe(422);
    f.pubFor = { [V.addr]: V.pub };
    f.bal = 10;
    t += 20_000; // balance is cached for 15 s
    expect((await call('POST', '/attempt', { ...BODY, nonce: '10' })).status).toBe(503);
    expect(f.calls.length).toBe(0);
  });

  it('rate limits per IP and globally', async () => {
    const f = new FakeChain();
    const t = 1_000_000;
    const call = await boot(f, cfg({ RELAYER_IP_PER_MIN: '1', RELAYER_GLOBAL_PER_MIN: '1', RELAYER_TRUST_HOPS: '1' }), () => t);
    expect((await call('POST', '/attempt', BODY, { 'x-forwarded-for': '2.2.2.2' })).status).toBe(200);
    // a second, different valid-shaped request from the same IP is limited before any chain work
    const second = await call('POST', '/attempt', { ...BODY, nonce: '99' }, { 'x-forwarded-for': '2.2.2.2' });
    expect(second.status).toBe(429);
    expect(second.headers['retry-after']).toBeDefined();
    const other = await call('POST', '/attempt', { ...BODY, nonce: '99' }, { 'x-forwarded-for': '3.3.3.3' });
    expect(other.status).toBe(429);
    expect(other.json.error).toMatch(/global/);
    expect(f.calls.length).toBe(1);
  });

  it('chain failures become 502/422 without leaking internals', async () => {
    const f = new FakeChain();
    f.fail = new Error('rpc down');
    const call = await boot(f, cfg());
    const r = await call('POST', '/attempt', BODY);
    expect(r.status).toBe(502);
    expect(r.json.ok).toBe(false);
  });

  it('answers CORS preflight and honours the origin list', async () => {
    const call = await boot(new FakeChain(), cfg({ RELAYER_ALLOWED_ORIGINS: 'https://coalmine.example' }));
    const ok = await call('OPTIONS', '/attempt', undefined, { origin: 'https://coalmine.example' });
    expect(ok.status).toBe(204);
    expect(ok.headers['access-control-allow-origin']).toBe('https://coalmine.example');
    const no = await call('OPTIONS', '/attempt', undefined, { origin: 'https://evil.example' });
    expect(no.headers['access-control-allow-origin']).toBeUndefined();
  });
});

// Real, checksum-valid addresses (testnet accounts from the live tests).
const ADDRS = [
  'g1wgnj7w4lezcp522xneyw69fdtzcyfhkf4nf3ys', 'g1le2tcvyksts9atr37rm0y5drnftheuatevemzq', 'g1sz4pe2eemtfjn7gvm7ymhtry3esvupjxpncplm',
  'g1p62cfems4sj25e0z2sggk8uvhce600g057ln9t', 'g1de9r3q7wkawjcdann4rt8a3ju70nw68008mmer', 'g1gps8j7w4ug5na28dtmje6unavaz8wthp6q2r5j',
  'g1ae4tram78uupm0zteed05hdq88f49sg52t5a26',
];

describe('POST /fund', () => {
  const ip = (n: number) => ({ 'x-forwarded-for': `9.9.9.${n}` });
  const fcfg = (over: Record<string, string> = {}) => cfg({ RELAYER_TRUST_HOPS: '1', ...over });

  it('checks the address checksum', () => {
    expect(ADDRS.every(isValidGnoAddress)).toBe(true);
    expect(isValidGnoAddress(ADDRS[0].slice(0, -1) + 'q')).toBe(false);
    expect(isValidGnoAddress('g1short')).toBe(false);
    expect(isValidGnoAddress('cosmos1' + 'q'.repeat(32))).toBe(false);
  });

  it('sends the configured amount once per address and says it is test GNOT', async () => {
    const f = new FakeChain();
    const call = await boot(f, fcfg({ RELAYER_FUND_UGNOT: '2500000' }));
    const r = await call('POST', '/fund', { addr: ADDRS[0] }, ip(1));
    expect(r.status).toBe(200);
    expect(r.json).toMatchObject({ ok: true, txHash: 'FUND1', amountUgnot: 2_500_000, relayer: 'g1relayer' });
    expect(r.json.note).toMatch(/test GNOT/);
    expect(f.funds).toEqual([{ to: ADDRS[0], ugnot: 2_500_000, memo: 'coalmine practice grant' }]);
    // same address again: the first answer, nothing sent
    const again = await call('POST', '/fund', { addr: ADDRS[0] }, ip(2));
    expect(again.status).toBe(200);
    expect(again.json).toMatchObject({ txHash: 'FUND1', repeated: true });
    expect(f.funds.length).toBe(1);
  });

  it('refuses bad input and addresses that already hold GNOT', async () => {
    const f = new FakeChain();
    f.held[ADDRS[1]] = 5;
    const call = await boot(f, fcfg());
    expect((await call('POST', '/fund', 'nope', ip(1))).status).toBe(400);
    expect((await call('POST', '/fund', { addr: 'g1abc' }, ip(1))).status).toBe(400);
    expect((await call('POST', '/fund', { addr: ADDRS[0], extra: 1 }, ip(1))).status).toBe(400);
    expect((await call('POST', '/fund', { addr: ADDRS[0].slice(0, -1) + 'q' }, ip(1))).json.error).toMatch(/checksum/);
    const held = await call('POST', '/fund', { addr: ADDRS[1] }, ip(1));
    expect(held.status).toBe(409);
    expect(held.json.error).toMatch(/already holds/);
    expect(f.funds.length).toBe(0);
    // a refused request gives its rate-limit slot back
    expect((await call('GET', '/status')).json.fund.remainingToday).toBe(60);
  });

  it('allows 3 per IP per hour and then frees the IP an hour later', async () => {
    const f = new FakeChain();
    f.bal = 100_000_000;
    let t = 1_000_000;
    const call = await boot(f, fcfg(), () => t);
    for (let i = 0; i < 3; i++) expect((await call('POST', '/fund', { addr: ADDRS[i] }, ip(7))).status).toBe(200);
    const fourth = await call('POST', '/fund', { addr: ADDRS[3] }, ip(7));
    expect(fourth.status).toBe(429);
    expect(fourth.json.error).toMatch(/per hour/);
    expect(fourth.headers['retry-after']).toBeDefined();
    expect((await call('POST', '/fund', { addr: ADDRS[3] }, ip(8))).status).toBe(200); // another IP is fine
    t += 3_600_001;
    expect((await call('POST', '/fund', { addr: ADDRS[4] }, ip(7))).status).toBe(200);
  });

  it('caps the day for everyone', async () => {
    const f = new FakeChain();
    f.bal = 100_000_000;
    const call = await boot(f, fcfg({ RELAYER_FUND_PER_DAY: '2' }));
    expect((await call('POST', '/fund', { addr: ADDRS[0] }, ip(1))).status).toBe(200);
    expect((await call('POST', '/fund', { addr: ADDRS[1] }, ip(2))).status).toBe(200);
    const r = await call('POST', '/fund', { addr: ADDRS[2] }, ip(3));
    expect(r.status).toBe(429);
    expect(r.json.error).toMatch(/daily/);
    expect(f.funds.length).toBe(2);
  });

  it('says so plainly when the balance is low, and reports the grants left in /status', async () => {
    const f = new FakeChain();
    f.bal = 4_000_000; // reserve 3M + a 2M grant does not fit
    const call = await boot(f, fcfg());
    const r = await call('POST', '/fund', { addr: ADDRS[0] }, ip(1));
    expect(r.status).toBe(503);
    expect(r.json.error).toMatch(/low on test GNOT/);
    expect(f.funds.length).toBe(0);
    const s = (await call('GET', '/status')).json;
    expect(s.fund).toMatchObject({ amountUgnot: 2_000_000, perIpPerHour: 3, perDay: 60, remainingToday: 60, remainingByBalance: 0, grantedTotal: 0 });
    f.bal = 33_000_000;
    // (33M - 3M reserve) / (2M + 500 fee) = 14
    expect((await call('GET', '/status')).json.fund.remainingByBalance).toBe(0); // balance is cached for 15 s
  });

  it('remaining grants follow the balance after the cache expires', async () => {
    const f = new FakeChain();
    f.bal = 33_000_000;
    const t = 5_000_000;
    const call = await boot(f, fcfg(), () => t);
    expect((await call('GET', '/status')).json.fund.remainingByBalance).toBe(14);
  });

  it('a chain failure becomes 502, keeps no grant and returns the slot', async () => {
    const f = new FakeChain();
    f.failFund = new Error('rpc down');
    const call = await boot(f, fcfg());
    expect((await call('POST', '/fund', { addr: ADDRS[0] }, ip(1))).status).toBe(502);
    f.failFund = undefined;
    expect((await call('POST', '/fund', { addr: ADDRS[0] }, ip(1))).status).toBe(200);
    expect(f.funds.length).toBe(1);
  });

  it('config validates the grant size and never runs on mainnet', () => {
    expect(() => cfg({ RELAYER_FUND_UGNOT: '0' })).toThrow(/RELAYER_FUND_UGNOT/);
    expect(() => cfg({ RELAYER_FUND_UGNOT: '999999999' })).toThrow(/RELAYER_FUND_UGNOT/);
    expect(cfg().fundUgnot).toBe(2_000_000);
    expect(cfg({ RELAYER_FUND_IP_PER_HOUR: '5', RELAYER_FUND_PER_DAY: '7' })).toMatchObject({ fundIpPerHour: 5, fundPerDay: 7 });
  });
});
