import { afterEach, describe, expect, it, vi } from 'vitest';
import * as calls from '../chain/calls';
import { gasFeeFor } from '../chain/calls';

const A = 'g19rl4cm2hmr8afy4kldpxz3fka4jguq0a0u3773';
const B = 'g1jg8mtutu9khhfwc4nxmuhcpftf0pajdhfvsqf5';
const H = (c: string, n = 64) => c.repeat(n / c.length);

// Argument order copied from the v3 realm signatures (gno/BUILD_V3.md, gno/r/coalqrc, gno/r/coaltipjar).
describe('call arguments match the realm signatures', () => {
  it('Deposit() has no args and sends ugnot', () => {
    const c = calls.deposit('drillvault', 2_500_000n, '2.5');
    expect(c).toMatchObject({ func: 'Deposit', args: [], sendUgnot: 2_500_000n, realm: 'drillvault' });
  });
  it('Request(to, amount int64)', () => {
    expect(calls.request('vault', B, 1_000_000n, '1').args).toEqual([B, '1000000']);
  });
  it('Settle(id int64)', () => {
    expect(calls.settle('vault', '7')).toMatchObject({ func: 'Settle', args: ['7'] });
  });
  it('coalqrc.Commit(hHex) lowercases and strips 0x', () => {
    const c = calls.commit('0x' + H('AB'));
    expect(c).toMatchObject({ realm: 'qrc', func: 'Commit', args: [H('ab')] });
  });
  it('coalqrc.Seal(addr, pubHex, chainHex, index, rootShaHex, rootKecHex, saltHex)', () => {
    const c = calls.seal({ addr: A, pub33: '03' + H('11', 64), chain32: H('22'), index: '4', rootSha: H('33'), rootKec: H('34'), salt32: H('44') }, 20);
    expect(c).toMatchObject({ realm: 'qrc', func: 'Seal' });
    expect(c.args).toEqual([A, '03' + H('11', 64), H('22'), '4', H('33'), H('34'), H('44')]);
    expect(c.gasWanted).toBeGreaterThan(552_000_000);
  });
  it('coalqrc.Escalate(addr, kHex, cHex, account, index, rootShaHex, rootKecHex, saltHex) carries the coin-type 118 danger', () => {
    const c = calls.escalate({ addr: A, k32: H('55'), c32: H('66'), account: '0', index: '1', rootSha: H('77'), rootKec: H('78'), salt32: H('88') });
    expect(c).toMatchObject({ realm: 'qrc', func: 'Escalate' });
    expect(c.args).toEqual([A, H('55'), H('66'), '0', '1', H('77'), H('78'), H('88')]);
    expect(c.danger).toMatch(/118/);
    expect(c.danger).toMatch(/Cosmos/);
    expect(c.gasWanted).toBeGreaterThan(804_000_000);
  });
  it('coaltipjar.Tip(to) sends the tip with the call', () => {
    expect(calls.tip(A, 100_000n, '0.1')).toMatchObject({ realm: 'tipjar', func: 'Tip', args: [A], sendUgnot: 100_000n });
  });
  it('coalcanary3.Fund() has no args and sends ugnot', () => {
    expect(calls.fundCanary(1_000_000n, '1')).toMatchObject({ realm: 'canary', func: 'Fund', args: [], sendUgnot: 1_000_000n });
  });
  it('Attempt(addr, to, amount, nonce, sigHex)', () => {
    const c = calls.attempt('drillvault', { addr: A, to: B, amount: '1000000', nonce: '7', sig64: H('ab', 128).toUpperCase() });
    expect(c.args).toEqual([A, B, '1000000', '7', H('ab', 128)]);
    expect(c.gasWanted).toBeLessThanOrEqual(2_900_000_000);
    expect(c.gasWanted).toBeGreaterThan(1_500_000_000);
  });
  it('gas fee is at least the chain minimum (1 ugnot per 1000 gas)', () => {
    for (const g of Object.values(calls.GAS)) expect(gasFeeFor(g)).toBeGreaterThanOrEqual(g / 1000);
  });
});

describe('relayer client', () => {
  afterEach(() => { vi.unstubAllGlobals(); vi.resetModules(); vi.unstubAllEnvs(); });

  it('posts the exact body shape the relayer validates and parses its answer', async () => {
    vi.stubEnv('VITE_RELAYER_URL', 'https://relay.example/');
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ ok: true, txHash: 'H', height: 5, outcome: 'valid key, refused', relayer: 'g1r', note: 'shared' }), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    const { submitAttempt, RELAYER_URL } = await import('../chain/relayer');
    expect(RELAYER_URL).toBe('https://relay.example/');
    const req = { addr: A, to: B, amount: '1000000', nonce: '7', sig64: H('ab', 128), thief: B };
    const r = await submitAttempt(req);
    expect(r).toMatchObject({ ok: true, txHash: 'H', outcome: 'valid key, refused', relayer: 'g1r' });
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://relay.example/attempt');
    expect(JSON.parse(init.body as string)).toEqual(req);
  });

  it('refuses without a configured relayer', async () => {
    vi.stubEnv('VITE_RELAYER_URL', '');
    const { submitAttempt, RELAYER_URL } = await import('../chain/relayer');
    expect(RELAYER_URL).toBeUndefined();
    await expect(submitAttempt({ addr: A, to: B, amount: '1', nonce: '1', sig64: H('ab', 128) })).rejects.toThrow(/no relayer/);
  });

  it('surfaces relayer errors and rejects unexpected bodies', async () => {
    vi.stubEnv('VITE_RELAYER_URL', 'https://relay.example');
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ ok: false, error: 'rate limit' }), { status: 429 })));
    const { submitAttempt } = await import('../chain/relayer');
    expect((await submitAttempt({ addr: A, to: B, amount: '1', nonce: '1', sig64: H('ab', 128) })).error).toBe('rate limit');
    vi.stubGlobal('fetch', vi.fn(async () => new Response('<html>', { status: 502 })));
    await expect(submitAttempt({ addr: A, to: B, amount: '1', nonce: '1', sig64: H('ab', 128) })).rejects.toThrow(/not JSON/);
  });
});
