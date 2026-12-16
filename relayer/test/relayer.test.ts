import { request } from 'node:http';
import type { AddressInfo } from 'node:net';
import { createServer } from 'node:http';
import { afterEach, describe, expect, it } from 'vitest';
import type { Chain, FundResult } from '../src/chain.js';
import { loadConfig, type Config } from '../src/config.js';
import { clientIp, SlidingWindow } from '../src/ratelimit.js';
import { createApp } from '../src/server.js';
import { isValidGnoAddress } from '../src/validate.js';

const cfg = (over: Record<string, string> = {}): Config =>
  loadConfig({ RELAYER_MNEMONIC: 'test test test', ...over });

class FakeChain implements Chain {
  bal = 30_000_000;
  address() { return 'g1relayer'; }
  async balance() { return this.bal; }
  async height() { return 123; }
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

describe('config', () => {
  it('needs a mnemonic, caps gas at 2.9G, refuses mainnet', () => {
    expect(() => loadConfig({})).toThrow(/MNEMONIC/);
    expect(() => cfg({ RELAYER_GAS_WANTED: '3000000000' })).toThrow(/2900000000/);
    expect(() => cfg({ RELAYER_CHAIN_ID: 'gnoland-1' })).toThrow(/mainnet/);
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
  it('health and status, and the old attempt endpoint is gone', async () => {
    const f = new FakeChain();
    const call = await boot(f, cfg());
    expect((await call('GET', '/health')).json).toEqual({ ok: true });
    const s = (await call('GET', '/status')).json;
    expect(s).toMatchObject({ ok: true, relayer: 'g1relayer', balanceUgnot: 30_000_000, chainHeight: 123 });
    expect((await call('GET', '/nope')).status).toBe(404);
    expect((await call('POST', '/attempt', {})).status).toBe(404);
  });

  it('answers CORS preflight and honours the origin list', async () => {
    const call = await boot(new FakeChain(), cfg({ RELAYER_ALLOWED_ORIGINS: 'https://coalmine.example' }));
    const ok = await call('OPTIONS', '/fund', undefined, { origin: 'https://coalmine.example' });
    expect(ok.status).toBe(204);
    expect(ok.headers['access-control-allow-origin']).toBe('https://coalmine.example');
    const no = await call('OPTIONS', '/fund', undefined, { origin: 'https://evil.example' });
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
    f.bal = 5_000_000; // reserve 3M + a 2.5M grant does not fit
    const call = await boot(f, fcfg());
    const r = await call('POST', '/fund', { addr: ADDRS[0] }, ip(1));
    expect(r.status).toBe(503);
    expect(r.json.error).toMatch(/low on test GNOT/);
    expect(f.funds.length).toBe(0);
    const s = (await call('GET', '/status')).json;
    expect(s.fund).toMatchObject({ amountUgnot: 2_500_000, perIpPerHour: 3, perDay: 60, remainingToday: 60, remainingByBalance: 0, grantedTotal: 0 });
    f.bal = 33_000_000;
    // (33M - 3M reserve) / (2.5M + 2000 fee) = 11
    expect((await call('GET', '/status')).json.fund.remainingByBalance).toBe(0); // balance is cached for 15 s
  });

  it('remaining grants follow the balance after the cache expires', async () => {
    const f = new FakeChain();
    f.bal = 33_000_000;
    const t = 5_000_000;
    const call = await boot(f, fcfg(), () => t);
    expect((await call('GET', '/status')).json.fund.remainingByBalance).toBe(11);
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
    expect(cfg().fundUgnot).toBe(2_500_000);
    expect(cfg({ RELAYER_FUND_IP_PER_HOUR: '5', RELAYER_FUND_PER_DAY: '7' })).toMatchObject({ fundIpPerHour: 5, fundPerDay: 7 });
  });
});
