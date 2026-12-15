import { secp256k1 } from '@noble/curves/secp256k1';
import { sha256 } from '@noble/hashes/sha256';
import { describe, expect, it } from 'vitest';
import { bytesToHex, hexToBytes } from '../lib/hex';
import V from './vectors.json';
import {
  Lamport, attemptMessage, authMessage, commitArgs, decodeRequest, decodeSeal, decodeTx, decodeTxText, derive, encodeRequest, encodeSeal, encodeTx, escalateArgs,
  findIndex, isValidMnemonic, lamportVerify, listAddresses, newMnemonic, normalizeMnemonic, payloadFingerprint, realmPath, sealArgs, sealBundle, signBytes, signTx, spendCall, txHash, feeUgnot,
  decodeSimulate, type Consumer,
} from './index';

// Vectors come from tools/rescue (Go): vectors_test.go, public BIP-39 test mnemonic.
const SALT = hexToBytes('01'.repeat(32));
const ns = 'g1ae4tram78uupm0zteed05hdq88f49sg52t5a26';

describe('keys: BIP-39 and BIP-32 match the Go tool', () => {
  it('derives every vector account', () => {
    for (const a of V.accounts) {
      const k = derive(V.mnemonic, 0, Number(a.index));
      expect(k.address).toBe(a.address);
      expect(bytesToHex(k.pub33)).toBe(a.pub33);
      expect(bytesToHex(k.priv)).toBe(a.priv32);
      expect(bytesToHex(k.xpub33)).toBe(a.xpub33);
      expect(bytesToHex(k.xchain32)).toBe(a.xchain32);
      expect(bytesToHex(k.coinK32)).toBe(a.coinK32);
      expect(bytesToHex(k.coinC32)).toBe(a.coinC32);
      expect(bytesToHex(k.lamportSeed)).toBe(a.lamportSeed);
    }
  });
  it('another hardened account', () => {
    const k = derive(V.mnemonic, 1, 0);
    expect(k.address).toBe(V.account1.address);
    expect(bytesToHex(k.xpub33)).toBe(V.account1.xpub33);
    expect(bytesToHex(k.xchain32)).toBe(V.account1.xchain32);
  });
  it('validates and generates phrases', () => {
    expect(isValidMnemonic(V.mnemonic)).toBe(true);
    expect(isValidMnemonic('  ' + V.mnemonic.toUpperCase().replace(/ /g, '   ') + ' ')).toBe(true);
    expect(isValidMnemonic(V.mnemonic.replace('about', 'abandon'))).toBe(false);
    expect(isValidMnemonic('hello world')).toBe(false);
    expect(normalizeMnemonic(' A  b\nC ')).toBe('a b c');
    const m = newMnemonic();
    expect(m.split(' ')).toHaveLength(12);
    expect(isValidMnemonic(m)).toBe(true);
    expect(newMnemonic()).not.toBe(m);
    expect(() => derive('not a phrase', 0, 0)).toThrow(/BIP-39/);
  });
  it('finds an address among the first 100 and lists the first ones', () => {
    expect(findIndex(V.mnemonic, V.accounts[2].address)).toBe(7);
    expect(findIndex(V.mnemonic, 'g1' + 'q'.repeat(38))).toBe(-1);
    expect(listAddresses(V.mnemonic, 2)).toEqual([V.accounts[0].address, V.accounts[1].address]);
  });
});

describe('Lamport roots, commit hash, seal arguments', () => {
  for (const a of V.accounts) {
    it(`index ${a.index}: roots, salt, commit hash`, () => {
      const k = derive(V.mnemonic, 0, Number(a.index));
      const lam = new Lamport(k.lamportSeed);
      expect(lam.rootShaHex).toBe(a.rootSha);
      expect(lam.rootKecHex).toBe(a.rootKec);
      const b = sealBundle(k, lam, SALT);
      expect(b.h).toBe(a.commitHash);
    });
  }
  it('Commit, Seal and Escalate arguments equal what the Go tool prints', () => {
    const k = derive(V.mnemonic, 0, 0);
    const b = sealBundle(k, new Lamport(k.lamportSeed), SALT);
    expect(commitArgs(b)).toEqual(V.calls.commit);
    expect(sealArgs(b)).toEqual(V.calls.seal);
    expect(escalateArgs(k, b)).toEqual(V.calls.escalate);
  });
  it('the derived salt is stable, secret-derived and differs per address', () => {
    const k0 = derive(V.mnemonic, 0, 0), k1 = derive(V.mnemonic, 0, 1);
    const l0 = new Lamport(k0.lamportSeed);
    const a = sealBundle(k0, l0), b = sealBundle(derive(V.mnemonic, 0, 0), l0);
    expect(a.salt32).toBe(b.salt32);
    expect(a.h).toBe(b.h);
    expect(a.salt32).toHaveLength(64);
    expect(sealBundle(k1, new Lamport(k1.lamportSeed)).salt32).not.toBe(a.salt32);
    expect(a.salt32).not.toBe(bytesToHex(k0.lamportSeed));
  });
});

describe('Lamport signature', () => {
  const k = derive(V.mnemonic, 0, 0);
  const lam = new Lamport(k.lamportSeed);
  it('signs byte for byte like the Go tool', () => {
    const msg = authMessage('onyx-1', realmPath('coalqrc'), realmPath('coalmine3'), k.address, 3, 'spend:' + V.accounts[1].address + ':1500000');
    expect(msg).toBe(V.lamport.message);
    const s = lam.sign(3, new TextEncoder().encode(msg));
    expect(bytesToHex(s.sig)).toBe(V.lamport.sig);
    expect(bytesToHex(s.other)).toBe(V.lamport.other);
    expect(bytesToHex(s.pathSha)).toBe(V.lamport.pathSha);
    expect(bytesToHex(s.pathKec)).toBe(V.lamport.pathKec);
    expect(lamportVerify(new TextEncoder().encode(msg), 3, s, lam.rootSha, lam.rootKec)).toBe(true);
    expect(lamportVerify(new TextEncoder().encode(msg + 'x'), 3, s, lam.rootSha, lam.rootKec)).toBe(false);
    expect(lamportVerify(new TextEncoder().encode(msg), 4, s, lam.rootSha, lam.rootKec)).toBe(false);
  });
  it('rejects leaves out of range', () => {
    expect(() => lam.sign(64, new Uint8Array(1))).toThrow();
    expect(() => lam.sign(-1, new Uint8Array(1))).toThrow();
  });
  it('spend arguments equal the Go tool', () => {
    const c = spendCall(k, lam, { chainId: 'onyx-1', consumer: 'coalmine3', to: V.accounts[1].address, amount: 1_500_000n, leaf: 3 });
    expect(c.fn).toBe(V.spend.fn);
    expect(c.message).toBe(V.spend.message);
    expect(c.args).toEqual(V.spend.args);
    expect(() => spendCall(k, lam, { chainId: 'onyx-1', consumer: 'coalmine3', to: V.accounts[1].address, amount: 0n, leaf: 3 })).toThrow();
  });
  it('different payloads or leaves give different fingerprints', () => {
    const r = { chainId: 'onyx-1', consumer: 'coalmine3' as Consumer, to: V.accounts[1].address, amount: 5n };
    expect(payloadFingerprint(r)).toBe(payloadFingerprint({ ...r }));
    expect(payloadFingerprint(r)).not.toBe(payloadFingerprint({ ...r, amount: 6n }));
  });
  it('Attempt signature of a published key equals the Go tool', () => {
    const k0 = derive(V.mnemonic, 0, 0);
    const m = attemptMessage('onyx-1', k0.address, V.accounts[1].address, 1_000_000, 7);
    expect(m).toBe(V.attempt.message);
    const sig = secp256k1.sign(sha256(new TextEncoder().encode(m)), k0.priv).toCompactHex();
    expect(sig).toBe(V.attempt.sig64);
  });
});

describe('transactions', () => {
  const k = derive(V.mnemonic, 0, 0);
  it('sign bytes and signed tx equal gno encoder output', () => {
    const t = V.smallTx;
    const draft = { chainId: 'onyx-1', accountNumber: t.accountNumber, sequence: t.sequence, gasWanted: t.gas, feeUgnot: BigInt(t.feeUgnot.replace('ugnot', '')), msgs: [{ kind: 'call' as const, caller: k.address, pkgPath: t.pkg, func: t.fn, args: t.args }] };
    expect(new TextDecoder().decode(signBytes(draft))).toBe(t.signBytes);
    expect(bytesToHex(signTx(draft, k.priv))).toBe(t.txHex);
  });
  it('the full 34 KB spend tx equals the Go tx', () => {
    const lam = new Lamport(k.lamportSeed);
    const c = spendCall(k, lam, { chainId: 'onyx-1', consumer: 'coalmine3', to: V.accounts[1].address, amount: 1_500_000n, leaf: 3 });
    const tx = signTx({ chainId: 'onyx-1', accountNumber: V.spend.accountNumber, sequence: V.spend.sequence, gasWanted: V.spend.gas, feeUgnot: 800_010n, msgs: [{ kind: 'call', caller: k.address, pkgPath: realmPath('coalmine3'), func: c.fn, args: c.args }] }, k.priv);
    expect(bytesToHex(tx)).toBe(V.spend.txHex);
    const d = decodeTx(tx);
    expect(d.msgs).toHaveLength(1);
    expect(d.msgs[0]).toMatchObject({ kind: 'call', caller: k.address, func: 'SpendLamport', pkgPath: realmPath('coalmine3') });
    expect(d.gasWanted).toBe(V.spend.gas);
    expect(d.gasFee).toBe('800010ugnot');
    expect(d.signatures).toBe(1);
    expect(d.pubKeyHex).toBe(bytesToHex(k.pub33));
    expect(txHash(tx).hex).toHaveLength(64);
  });
  it('fee is 1 ugnot per 1000 gas, rounded up', () => {
    expect(feeUgnot(1000)).toBe(1n);
    expect(feeUgnot(1001)).toBe(2n);
    expect(feeUgnot(400_000_000)).toBe(400_000n);
  });
  it('bank send: sign bytes shape, decode round trip, send of coins', () => {
    const msg = { kind: 'send' as const, from: k.address, to: V.accounts[1].address, ugnot: 123456n };
    const d = { chainId: 'onyx-1', accountNumber: 9, sequence: 2, gasWanted: 100_000, msgs: [msg] };
    expect(new TextDecoder().decode(signBytes(d))).toBe(
      `{"account_number":"9","chain_id":"onyx-1","fee":{"gas_fee":"100ugnot","gas_wanted":"100000"},"memo":"","msgs":[{"@type":"/bank.MsgSend","amount":"123456ugnot","from_address":"${k.address}","to_address":"${V.accounts[1].address}"}],"sequence":"2"}`,
    );
    const back = decodeTx(signTx(d, k.priv));
    expect(back.msgs[0]).toEqual(msg);
    expect(back.gasFee).toBe('100ugnot');
  });
  it('signature verifies against the account key', () => {
    const t = V.smallTx;
    const draft = { chainId: 'onyx-1', accountNumber: t.accountNumber, sequence: t.sequence, gasWanted: t.gas, msgs: [{ kind: 'call' as const, caller: k.address, pkgPath: t.pkg, func: t.fn, args: t.args }] };
    expect(secp256k1.verify(secp256k1.sign(sha256(signBytes(draft)), k.priv).toCompactRawBytes(), sha256(signBytes(draft)), k.pub33)).toBe(true);
  });
  it('reads a simulate answer', () => {
    // ResponseDeliverTx{ gas_wanted=2 sint64(7)=14, gas_used=3 sint64(5)=10 }
    expect(decodeSimulate(Uint8Array.from([0x10, 14, 0x18, 10]))).toEqual({ gasUsed: 5, gasWanted: 7, failed: false, log: '' });
    expect(decodeSimulate(Uint8Array.from([0x0a, 5, 0x0a, 1, 0x41, 0x22, 0, 0x18, 10])).failed).toBe(true);
  });
});

describe('texts between site and offline page', () => {
  const k = derive(V.mnemonic, 0, 0);
  const b = sealBundle(k, new Lamport(k.lamportSeed));
  it('seal text round trips and refuses tampering', () => {
    const t = encodeSeal(b);
    expect(t.startsWith('COALMINE-SEAL-1:')).toBe(true);
    expect(decodeSeal(' ' + t.slice(0, 30) + '\n' + t.slice(30) + ' ')).toEqual(b);
    expect(() => decodeSeal(t.slice(0, -6))).toThrow();
    expect(() => decodeSeal('hello')).toThrow(/not the/);
    const bad = encodeSeal({ ...b, rootSha: 'ab'.repeat(32) });
    expect(() => decodeSeal(bad)).toThrow(/commit hash/);
  });
  it('request text round trips and validates', () => {
    const r = { chainId: 'onyx-1', namespace: ns, accountNumber: 12, sequence: 3, address: k.address, consumer: 'coalmine3' as Consumer, to: V.accounts[1].address, amount: '1500000', leaf: 4, gasWanted: 400_000_000 };
    expect(decodeRequest(encodeRequest(r))).toEqual(r);
    expect(() => decodeRequest(encodeRequest({ ...r, amount: '-1' }))).toThrow(/amount/);
    expect(() => decodeRequest(encodeRequest({ ...r, leaf: 64 }))).toThrow();
    expect(() => decodeRequest(encodeRequest({ ...r, to: 'g1bad' }))).toThrow(/g1/);
    expect(() => decodeRequest(encodeSeal(b))).toThrow(/something else/);
  });
  it('tx text round trips', () => {
    const tx = Uint8Array.from({ length: 70000 }, (_, i) => (i * 7) & 255);
    expect(decodeTxText(encodeTx(tx))).toEqual(tx);
  });
});
