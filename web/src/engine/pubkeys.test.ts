import { sha256 } from '@noble/hashes/sha256';
import { keccak_256 } from '@noble/hashes/sha3';
import { describe, expect, it } from 'vitest';
import { bytesToHex } from '../lib/hex';
import { Lamport, authMessage, lamportVerify, realmPath, recoverySeed } from './index';
import { batchText, decodeKeyBytes, keccakHex, makeEntry, parseBatchText, parseKeyLines, registerPayload, revokePayload, sha256Hex, MAX_BATCH } from './pubkeys';
import { registerCall, revokeCall } from './seal';
import V from './vectors.json';

const key = (n: number, len = 32) => Uint8Array.from({ length: len }, (_, i) => (i * 7 + n) & 255);
const hex = (b: Uint8Array) => bytesToHex(b);
const b64 = (b: Uint8Array) => btoa(String.fromCharCode(...b));

describe('key lines', () => {
  it('parses hex and base64 and hashes the raw bytes', () => {
    const k = key(1);
    const r = parseKeyLines(`slh-dsa-128s ${hex(k)}\nml-dsa-65 ${b64(k)}\n`);
    expect(r.errors).toEqual([]);
    expect(r.entries).toHaveLength(2);
    expect(r.entries[0].text).toBe(`slh-dsa-128s:32:${bytesToHex(sha256(k))}:${bytesToHex(keccak_256(k))}`);
    expect(r.entries[1].sha).toBe(r.entries[0].sha);
  });
  it('accepts 0x hex, upper-case algo names, url-safe base64 without padding', () => {
    const k = Uint8Array.from([251, 255, 254, 250, 1]);
    expect(decodeKeyBytes('0x' + hex(k))).toEqual(k);
    expect(decodeKeyBytes(b64(k).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''))).toEqual(k);
    expect(makeEntry('ML-DSA', k).algo).toBe('ml-dsa');
  });
  it('skips blank lines and comments, names the bad line', () => {
    const r = parseKeyLines(`# my keys\n\nalgo ${hex(key(1))}\nbad line here\nUPPER_CASE ${hex(key(2))}\nalgo zz!\nalgo ${hex(key(1))}`);
    expect(r.entries).toHaveLength(1);
    expect(r.errors.map((e) => e.line)).toEqual([4, 5, 6, 7]);
    expect(r.errors[3].message).toMatch(/already/);
  });
  it('refuses an odd-length hex, an empty key and a name longer than 32', () => {
    expect(parseKeyLines('a abc').errors).toHaveLength(1);
    expect(() => makeEntry('a', new Uint8Array(0))).toThrow();
    expect(() => makeEntry('a'.repeat(33), key(1))).toThrow();
    expect(() => makeEntry('a', new Uint8Array(1_000_001))).toThrow();
    expect(makeEntry('a', new Uint8Array(1_000_000)).length).toBe(1_000_000);
  });
  it('allows 128 keys and refuses 129', () => {
    const lines = (n: number) => Array.from({ length: n }, (_, i) => `algo ${hex(key(i, 33))}`).join('\n');
    expect(parseKeyLines(lines(MAX_BATCH)).errors).toEqual([]);
    expect(parseKeyLines(lines(MAX_BATCH + 1)).errors.some((e) => /at most 128/.test(e.message))).toBe(true);
  });
});

describe('batch and payloads', () => {
  it('joins with a newline and no trailing newline', () => {
    const e = parseKeyLines(`a ${hex(key(1))}\nb ${hex(key(2))}`).entries;
    const t = batchText(e);
    expect(t.split('\n')).toHaveLength(2);
    expect(t.endsWith('\n')).toBe(false);
    expect(parseBatchText(t + '\nnot an entry')).toHaveLength(2);
  });
  it('matches the spec formulas', () => {
    expect(registerPayload(3, 'x')).toBe(`register:3:${bytesToHex(sha256(new TextEncoder().encode('x')))}:${bytesToHex(keccak_256(new TextEncoder().encode('x')))}`);
    expect(registerPayload(1, 'x')).toContain(sha256Hex('x'));
    expect(registerPayload(1, 'x')).toContain(keccakHex('x'));
    expect(revokePayload(2)).toBe('revoke:2');
  });
});

describe('signed calls', () => {
  const lam = Lamport.createSync(recoverySeed(V.recovery.words), V.commit.address, 0);
  const addr = V.commit.address;
  it('Register signs the coalkeys consumer path with the register payload', () => {
    const entries = batchText(parseKeyLines(`algo ${hex(key(1))}`).entries);
    const c = registerCall(lam, { chainId: 'onyx-1', addr, epoch: 0, leaf: 4, n: 1, entries });
    expect(c.fn).toBe('Register');
    expect(c.args.slice(0, 3)).toEqual([addr, '4', entries]);
    const msg = authMessage('onyx-1', realmPath('coalseal'), realmPath('coalkeys'), addr, lam.rootShaHex, lam.rootKecHex, 0, 4, registerPayload(1, entries));
    expect(c.message).toBe(msg);
    expect(lamportVerify(new TextEncoder().encode(msg), 4, c.proof, lam.rootSha, lam.rootKec)).toBe(true);
  });
  it('Revoke signs revoke:n and refuses the renewal leaf', () => {
    const c = revokeCall(lam, { chainId: 'onyx-1', addr, epoch: 0, leaf: 5, n: 2 });
    expect(c.payload).toBe('revoke:2');
    expect(c.args.slice(0, 3)).toEqual([addr, '5', '2']);
    expect(() => revokeCall(lam, { chainId: 'onyx-1', addr, epoch: 0, leaf: 63, n: 2 })).toThrow();
  });
});

describe('batch order', () => {
  it('the batch text is sorted whatever order the keys were typed in, as the realm requires', () => {
    const a = parseKeyLines(`zeta ${'11'.repeat(32)}\nalpha ${'22'.repeat(32)}\nalpha ${'33'.repeat(32)}`).entries;
    const lines = batchText(a).split('\n');
    expect(lines).toHaveLength(3);
    for (let i = 1; i < lines.length; i++) expect(lines[i] > lines[i - 1]).toBe(true);
    expect(batchText([...a].reverse())).toBe(batchText(a));
  });
});
