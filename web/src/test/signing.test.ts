import { describe, expect, it } from 'vitest';
import { createHash } from 'node:crypto';
import { bech32 } from '@scure/base';
import { bytesToHex, hexToBytes } from '../lib/hex';
import { addressFromPub, freshAddress, pubFromPriv, signWithdraw, verifyWithdraw, withdrawHash, withdrawMessage } from '../lib/signing';

const priv = '0000000000000000000000000000000000000000000000000000000000000001';
const P = { chainId: 'onyx-1', addr: 'g1aaaa', to: 'g1bbbb', amount: '1000000', nonce: 'abc123' };

describe('withdraw message', () => {
  it('matches the SPEC format exactly', () => {
    expect(withdrawMessage(P)).toBe('coalmine:withdraw:onyx-1:g1aaaa:g1bbbb:1000000:abc123');
  });
  it('hash is sha256 of the message (checked against node:crypto)', () => {
    const want = createHash('sha256').update(withdrawMessage(P)).digest('hex');
    expect(bytesToHex(withdrawHash(P))).toBe(want);
  });
});

describe('secp256k1 signing with the published key', () => {
  const pub = pubFromPriv(priv);
  it('uses the compressed generator point for key 1', () => {
    expect(pub).toBe('0279be667ef9dcbbac55a06295ce870b07029bfcdb2dce28d959f2815b16f81798');
  });
  it('produces a 64-byte signature that verifies', () => {
    const s = signWithdraw(priv, P);
    expect(hexToBytes(s.sigHex).length).toBe(64);
    expect(s.pubHex).toBe(pub);
    expect(verifyWithdraw(pub, s.hashHex, s.sigHex)).toBe(true);
  });
  it('is deterministic (RFC 6979) for the same input', () => {
    expect(signWithdraw(priv, P).sigHex).toBe(signWithdraw(priv, P).sigHex);
  });
  it('fails for a different message, a different key, and garbage', () => {
    const s = signWithdraw(priv, P);
    const other = bytesToHex(withdrawHash({ ...P, amount: '2' }));
    expect(verifyWithdraw(pub, other, s.sigHex)).toBe(false);
    expect(verifyWithdraw(pubFromPriv('00'.repeat(31) + '02'), s.hashHex, s.sigHex)).toBe(false);
    expect(verifyWithdraw(pub, s.hashHex, 'zz')).toBe(false);
    expect(verifyWithdraw(pub, s.hashHex, '00'.repeat(64))).toBe(false);
  });
  it('rejects a key of the wrong length', () => {
    expect(() => signWithdraw('abcd', P)).toThrow();
  });
});

describe('gno address from a public key', () => {
  it('is bech32("g", ripemd160(sha256(pub))) and matches the known hash160 of the generator point', () => {
    const addr = addressFromPub(pubFromPriv(priv));
    const dec = bech32.decode(addr as `${string}1${string}`);
    expect(dec.prefix).toBe('g');
    expect(bytesToHex(Uint8Array.from(bech32.fromWords(dec.words)))).toBe('751e76e8199196d454941c45d1b3a323f1433bd6');
    expect(addr).toMatch(/^g1[0-9a-z]{38}$/);
  });
  it('fresh addresses are valid and distinct', () => {
    const a = freshAddress(), b = freshAddress();
    expect(a).toMatch(/^g1[0-9a-z]{38}$/);
    expect(a).not.toBe(b);
  });
});
