import { describe, expect, it } from 'vitest';
import { hmac } from '@noble/hashes/hmac';
import { sha512 } from '@noble/hashes/sha512';
import { secp256k1 } from '@noble/curves/secp256k1';
import { bytesToHex, hexToBytes } from '../lib/hex';
import { TV1, specArtefact } from '../lib/artefact';
import { TV1_MASTER_PUB, selfTest } from '../chain/checks';
import { pubFromPriv } from '../lib/signing';

const N = secp256k1.CURVE.n;
const be = (b: Uint8Array) => BigInt('0x' + bytesToHex(b));

describe('BIP-32 test vector 1 constants are re-derived, not trusted', () => {
  const I = hmac(sha512, new TextEncoder().encode('Bitcoin seed'), hexToBytes(TV1.seedHex));
  const priv = I.slice(0, 32), chain = I.slice(32);

  it('master key and chain code', () => {
    expect(bytesToHex(priv)).toBe(TV1.masterPrivHex);
    expect(bytesToHex(chain)).toBe(TV1.masterChainHex);
  });

  it('master public key', () => {
    expect(pubFromPriv(TV1.masterPrivHex)).toBe(TV1_MASTER_PUB);
  });

  it("m/0' hardened child: public key and chain code", () => {
    const data = new Uint8Array(37);
    data.set(priv, 1);
    new DataView(data.buffer).setUint32(33, 0x80000000);
    const J = hmac(sha512, chain, data);
    const k = (be(J.slice(0, 32)) + be(priv)) % N;
    const kHex = k.toString(16).padStart(64, '0');
    expect(pubFromPriv(kHex)).toBe(TV1.m0hPubHex);
    expect(bytesToHex(J.slice(32))).toBe(TV1.m0hChainHex);
  });

  it('artefact has the documented sizes', () => {
    const a = specArtefact();
    expect(a.key.length).toBe(32);
    expect(a.chamber.length).toBe(69);
    expect(a.source).toBe('spec');
  });

  it('in-browser self test passes', () => {
    expect(selfTest().status).toBe('pass');
  });
});
