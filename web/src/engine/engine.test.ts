import { secp256k1 } from '@noble/curves/secp256k1';
import { sha256 } from '@noble/hashes/sha256';
import { describe, expect, it } from 'vitest';
import { bytesToHex } from '../lib/hex';
import V from './vectors.json';
import {
  Lamport, PROOF_BYTES, authMessage, checkRecoveryWords, commitArgs, escalateBundle, decodeEscalate, decodeRoots, decodeSeal, decodeTx, derive, encodeEscalate, encodeRoots, encodeSeal,
  escalateArgs,  findIndex, isValidMnemonic, lamportVerify, listAddresses, newMnemonic, newRecoveryWords, normalizeMnemonic, payloadFingerprint, proofB64,
  realmPath, recoverySeed, rotateCall, sealBundle, sealKeyArgs, sealXpubArgs, signBytes, signTx, spendCall, txHash, feeUgnot, decodeSimulate, pickQuizPositions,
} from './index';
import { feeUgnot as feeOf } from './gnotx';
import * as chain from './chain';

// Vectors come from tools/rescue (Go): webvectors_test.go, public BIP-39 test phrases.
const SALT = '42'.repeat(32);
const enc = (s: string) => new TextEncoder().encode(s);
const seed = recoverySeed(V.recovery.words);
const lam = Lamport.createSync(seed, V.commit.address, 0);

describe('wallet keys match the Go tool', () => {
  it('derives every vector account', () => {
    for (const a of V.wallet.accounts) {
      const k = derive(V.wallet.mnemonic, 0, Number(a.index));
      expect(k.address).toBe(a.address);
      expect(bytesToHex(k.pub33)).toBe(a.pub33);
      expect(bytesToHex(k.priv)).toBe(a.priv32);
      expect(bytesToHex(k.xpub33)).toBe(a.xpub33);
      expect(bytesToHex(k.xchain32)).toBe(a.xchain32);
      expect(bytesToHex(k.coinK32)).toBe(a.coinK32);
      expect(bytesToHex(k.coinC32)).toBe(a.coinC32);
    }
  });
  it('another hardened account', () => {
    const k = derive(V.wallet.mnemonic, 1, 0);
    expect(k.address).toBe(V.wallet.account1.address);
    expect(bytesToHex(k.xpub33)).toBe(V.wallet.account1.xpub33);
    expect(bytesToHex(k.xchain32)).toBe(V.wallet.account1.xchain32);
  });
  it('validates and generates wallet phrases', () => {
    expect(isValidMnemonic(V.wallet.mnemonic)).toBe(true);
    expect(isValidMnemonic('  ' + V.wallet.mnemonic.toUpperCase().replace(/ /g, '   ') + ' ')).toBe(true);
    expect(isValidMnemonic(V.wallet.mnemonic.replace('about', 'abandon'))).toBe(false);
    expect(isValidMnemonic('hello world')).toBe(false);
    expect(normalizeMnemonic(' A  b\nC ')).toBe('a b c');
    const m = newMnemonic();
    expect(m.split(' ')).toHaveLength(12);
    expect(newMnemonic()).not.toBe(m);
    expect(() => derive('not a phrase', 0, 0)).toThrow(/BIP-39/);
  });
  it('finds an address among the first 100 and lists the first ones', () => {
    expect(findIndex(V.wallet.mnemonic, V.wallet.accounts[2].address)).toBe(7);
    expect(findIndex(V.wallet.mnemonic, 'g1' + 'q'.repeat(38))).toBe(-1);
    expect(listAddresses(V.wallet.mnemonic, 2)).toEqual([V.wallet.accounts[0].address, V.wallet.accounts[1].address]);
  });
});

describe('recovery words: 24 words with the checksum enforced', () => {
  it('makes 24 valid words each time', () => {
    const a = newRecoveryWords(), b = newRecoveryWords();
    expect(a.split(' ')).toHaveLength(24);
    expect(a).not.toBe(b);
    expect(checkRecoveryWords(a).ok).toBe(true);
  });
  it('accepts the vector words however they are typed', () => {
    expect(checkRecoveryWords('  ' + V.recovery.words.toUpperCase().replace(/ /g, '\n') + ' ').ok).toBe(true);
    expect(bytesToHex(seed)).toBe(V.recovery.seed);
  });
  it('refuses wrong counts, unknown words and a failing checksum, in plain words', () => {
    const w = V.recovery.words.split(' ');
    const bad = (s: string) => { const c = checkRecoveryWords(s); return c.ok ? '' : c.error; };
    expect(bad('')).toMatch(/24/);
    expect(bad(w.slice(0, 12).join(' '))).toMatch(/12 words/);
    expect(bad(V.wallet.mnemonic)).toMatch(/12 words/);
    expect(bad([...w.slice(0, 23), 'zzzz'].join(' '))).toMatch(/zzzz/);
    expect(bad(V.recovery.badChecksum)).toMatch(/checksum/);
    expect(() => recoverySeed(V.recovery.badChecksum)).toThrow(/checksum/);
  });
  it('picks three distinct positions', () => {
    const p = pickQuizPositions();
    expect(new Set(p).size).toBe(3);
    expect(p.every((x) => x >= 0 && x < 24)).toBe(true);
  });
});

describe('both Lamport trees', () => {
  it('derive the Go secrets, roots and elements', () => {
    expect(lam.rootShaHex).toBe(V.recovery.rootSha);
    expect(lam.rootKecHex).toBe(V.recovery.rootKec);
    for (const s of V.recovery.samples) expect(bytesToHex(lam.secretOf(s.tree as 'sha256' | 'keccak256', s.leaf, s.el))).toBe(s.secret);
    const other = Lamport.createSync(recoverySeed(V.recovery.otherWords), V.commit.address, 1);
    expect(other.rootShaHex).toBe(V.recovery.otherRootSha);
    expect(other.rootKecHex).toBe(V.recovery.otherRootKec);
  });
  it('the async build gives the same roots and reports progress', async () => {
    const seen: number[] = [];
    const a = await Lamport.create(seed, V.commit.address, 0, (p) => seen.push(p));
    expect(a.rootShaHex).toBe(V.recovery.rootSha);
    expect(seen[seen.length - 1]).toBe(1);
  });
  it('signs byte for byte like the Go tool, and the signature verifies only for its own message', () => {
    const a = V.authorize;
    const m = authMessage(a.chainId, a.registry, a.vault, a.addr, lam.rootShaHex, lam.rootKecHex, a.spend.epoch, a.spend.leaf, a.spend.payload);
    expect(m).toBe(a.spend.message);
    const p = lam.sign(a.spend.leaf, enc(m));
    expect(p.length).toBe(PROOF_BYTES);
    expect(PROOF_BYTES).toBe(V.proofLen);
    expect(bytesToHex(sha256(p))).toBe(a.spend.proofSha256);
    expect(lamportVerify(enc(m), a.spend.leaf, p, lam.rootSha, lam.rootKec)).toBe(true);
    expect(lamportVerify(enc(m + 'x'), a.spend.leaf, p, lam.rootSha, lam.rootKec)).toBe(false);
    expect(lamportVerify(enc(m), 4, p, lam.rootSha, lam.rootKec)).toBe(false);
  });
  it('needs BOTH trees: damage in either half, or swapped halves, fails', () => {
    const m = enc('both trees');
    const p = lam.sign(9, m);
    expect(lamportVerify(m, 9, p, lam.rootSha, lam.rootKec)).toBe(true);
    for (const at of [0, 8200, 16400, 16576, 24800, 33000]) {
      const q = p.slice();
      q[at] ^= 1;
      expect(lamportVerify(m, 9, q, lam.rootSha, lam.rootKec)).toBe(false);
    }
    const swapped = new Uint8Array(p.length);
    swapped.set(p.subarray(16576), 0); swapped.set(p.subarray(0, 16576), 16576);
    expect(lamportVerify(m, 9, swapped, lam.rootSha, lam.rootKec)).toBe(false);
    expect(lamportVerify(m, 9, p.subarray(0, 100), lam.rootSha, lam.rootKec)).toBe(false);
  });
  it('rejects leaves out of range', () => {
    expect(() => lam.sign(64, new Uint8Array(1))).toThrow();
    expect(() => lam.sign(-1, new Uint8Array(1))).toThrow();
  });
});

describe('calls equal what the Go tool prints', () => {
  const k = derive(V.wallet.mnemonic, 0, 0);
  it('commit hash, SealWithKey, Commit, SealWithXpub and Escalate arguments', () => {
    const b = sealBundle(k, lam.rootShaHex, lam.rootKecHex, Uint8Array.from({ length: 32 }, () => 0x42));
    expect(b.salt32).toBe(SALT);
    expect(b.h).toBe(V.commit.h);
    expect(commitArgs(b)).toEqual(V.calls.commit.args);
    expect(sealKeyArgs(lam.rootShaHex, lam.rootKecHex)).toEqual(V.calls.sealKey.args);
    expect(sealXpubArgs(b)).toEqual(V.calls.sealXpub.args);
    expect(escalateArgs(k, b)).toEqual(V.calls.escalate.args);
  });
  it("the ancestor commit (Escalate tier) binds k and c, not the index, and matches the Go tool", () => {
    const e = escalateBundle(k, lam.rootShaHex, lam.rootKecHex, Uint8Array.from({ length: 32 }, () => 0x42));
    expect(e.h).toBe(V.commit.hAncestor);
    expect(e.h).not.toBe(V.commit.h);
    expect(e.kHex).toBe(bytesToHex(k.coinK32));
    expect(e.cHex).toBe(bytesToHex(k.coinC32));
    // a different ancestor secret or index gives a different commit
    const other = escalateBundle(derive(V.wallet.mnemonic, 0, 1), lam.rootShaHex, lam.rootKecHex, Uint8Array.from({ length: 32 }, () => 0x42));
    expect(other.h).not.toBe(e.h);
  });
  it('the derived salt is stable, secret-derived, differs per address and per roots', () => {
    const k1 = derive(V.wallet.mnemonic, 0, 1);
    const a = sealBundle(k, lam.rootShaHex, lam.rootKecHex), b = sealBundle(derive(V.wallet.mnemonic, 0, 0), lam.rootShaHex, lam.rootKecHex);
    expect(a.salt32).toBe(b.salt32);
    expect(a.h).toBe(b.h);
    expect(sealBundle(k1, lam.rootShaHex, lam.rootKecHex).salt32).not.toBe(a.salt32);
    expect(sealBundle(k, V.recovery.otherRootSha, V.recovery.otherRootKec).salt32).not.toBe(a.salt32);
  });
  it('Spend arguments (consumer coalvault) equal the Go tool, proof as base64', () => {
    const a = V.authorize;
    const c = spendCall(lam, { chainId: a.chainId, consumer: 'coalvault', addr: a.addr, to: a.fresh, amount: 2_500_000n, leaf: 3, epoch: 0 });
    expect(c.fn).toBe('Spend');
    expect(c.message).toBe(a.spend.message);
    expect(c.args).toEqual(V.calls.spendArgs.args);
    expect(c.args[4]).toHaveLength(44_204);
    expect(c.args[4]).toBe(proofB64(c.proof));
    expect(() => spendCall(lam, { chainId: a.chainId, consumer: 'coalvault', addr: a.addr, to: a.fresh, amount: 0n, leaf: 3, epoch: 0 })).toThrow();
  });
  it('Withdraw (coaltips) signs the withdraw payload for its own realm', () => {
    const a = V.authorize;
    const c = spendCall(lam, { chainId: a.chainId, consumer: 'coaltips', addr: a.addr, to: a.fresh, amount: 7n, leaf: 5, epoch: 0 });
    expect(c.fn).toBe('Withdraw');
    expect(c.message).toBe(a.tips_.message);
    expect(bytesToHex(sha256(c.proof))).toBe(a.tips_.proofSha256);
  });
  it('Rotate: the old roots sign the new ones, and the epoch keeps old signatures from working again', () => {
    const a = V.authorize;
    const c = rotateCall(lam, { chainId: a.chainId, addr: a.addr, epoch: 0, leaf: 63, newRootSha: V.recovery.otherRootSha, newRootKec: V.recovery.otherRootKec });
    expect(c.message).toBe(a.rotate.message);
    expect(c.args).toEqual(V.calls.rotate.args);
    expect(() => rotateCall(lam, { chainId: a.chainId, addr: a.addr, epoch: 0, leaf: 4, newRootSha: V.recovery.otherRootSha, newRootKec: V.recovery.otherRootKec })).toThrow(/leaf 63/);
    expect(() => rotateCall(lam, { chainId: a.chainId, addr: a.addr, epoch: 0, leaf: 63, newRootSha: lam.rootShaHex, newRootKec: V.recovery.otherRootKec })).toThrow(/differ/);
    expect(() => spendCall(lam, { chainId: a.chainId, consumer: 'coalvault', addr: a.addr, to: a.fresh, amount: 1n, leaf: 63, epoch: 0 })).toThrow(/63/);
    const other = Lamport.createSync(recoverySeed(V.recovery.otherWords), V.commit.address, 1);
    const after = spendCall(other, { chainId: a.chainId, consumer: 'coalvault', addr: a.addr, to: a.fresh, amount: 9n, leaf: 0, epoch: 1 });
    expect(after.message).toBe(a.afterRotate.message);
    expect(bytesToHex(sha256(after.proof))).toBe(a.afterRotate.proofSha256);
    // the same payload at epoch 0 is a different message
    expect(spendCall(other, { chainId: a.chainId, consumer: 'coalvault', addr: a.addr, to: a.fresh, amount: 9n, leaf: 0, epoch: 0 }).message).not.toBe(after.message);
  });
  it('different payloads, epochs or leaves give different fingerprints', () => {
    const r = { chainId: 'onyx-1', consumer: 'coalvault', payload: 'spend:x:5', epoch: 0 };
    expect(payloadFingerprint(r)).toBe(payloadFingerprint({ ...r }));
    expect(payloadFingerprint(r)).not.toBe(payloadFingerprint({ ...r, payload: 'spend:x:6' }));
    expect(payloadFingerprint(r)).not.toBe(payloadFingerprint({ ...r, epoch: 1 }));
  });
  it('realm paths', () => {
    expect(realmPath('coalseal')).toBe(V.authorize.registry);
    expect(realmPath('coalvault')).toBe(V.authorize.vault);
  });
});

describe('transactions', () => {
  const k = derive(V.wallet.mnemonic, 0, 0);
  const t = V.smallTx;
  const draft = { chainId: t.chainId, accountNumber: t.accountNumber, sequence: t.sequence, gasWanted: t.gas, feeUgnot: BigInt(t.feeUgnot.replace('ugnot', '')), msgs: [{ kind: 'call' as const, caller: k.address, pkgPath: t.pkg, func: t.fn, args: t.args }] };
  it('sign bytes and signed tx equal the bytes of gno\'s own encoder', () => {
    expect(new TextDecoder().decode(signBytes(draft))).toBe(t.signBytes);
    const tx = signTx(draft, k.priv);
    expect(bytesToHex(tx)).toBe(t.txHex);
    const d = decodeTx(tx);
    expect(d.msgs[0]).toMatchObject({ kind: 'call', caller: k.address, func: 'Spend', pkgPath: t.pkg, args: t.args });
    expect(d.gasWanted).toBe(t.gas);
    expect(d.signatures).toBe(1);
    expect(d.pubKeyHex).toBe(bytesToHex(k.pub33));
    expect(txHash(tx).hex).toHaveLength(64);
  });
  it('a spend with a 44,204-character proof argument survives the round trip', () => {
    const a = V.authorize;
    const c = spendCall(lam, { chainId: a.chainId, consumer: 'coalvault', addr: a.addr, to: a.fresh, amount: 2_500_000n, leaf: 3, epoch: 0 });
    const tx = signTx({ chainId: a.chainId, accountNumber: 1, sequence: 0, gasWanted: 60_000_000, msgs: [{ kind: 'call', caller: k.address, pkgPath: a.vault, func: c.fn, args: c.args }] }, k.priv);
    expect(decodeTx(tx).msgs[0]).toMatchObject({ args: c.args });
    expect(tx.length).toBeGreaterThan(44_000);
  });
  it('fee is 1 ugnot per 1000 gas, rounded up', () => {
    expect(feeUgnot(1000)).toBe(1n);
    expect(feeOf(1001)).toBe(2n);
    expect(feeUgnot(400_000_000)).toBe(400_000n);
  });
  it('bank send: sign bytes shape, decode round trip', () => {
    const msg = { kind: 'send' as const, from: k.address, to: V.wallet.accounts[1].address, ugnot: 123456n };
    const d = { chainId: 'onyx-1', accountNumber: 9, sequence: 2, gasWanted: 100_000, msgs: [msg] };
    expect(new TextDecoder().decode(signBytes(d))).toBe(
      `{"account_number":"9","chain_id":"onyx-1","fee":{"gas_fee":"100ugnot","gas_wanted":"100000"},"memo":"","msgs":[{"@type":"/bank.MsgSend","amount":"123456ugnot","from_address":"${k.address}","to_address":"${V.wallet.accounts[1].address}"}],"sequence":"2"}`,
    );
    const back = decodeTx(signTx(d, k.priv));
    expect(back.msgs[0]).toEqual(msg);
  });
  it('signature verifies against the account key', () => {
    expect(secp256k1.verify(secp256k1.sign(sha256(signBytes(draft)), k.priv).toCompactRawBytes(), sha256(signBytes(draft)), k.pub33)).toBe(true);
  });
  it('reads a simulate answer', () => {
    expect(decodeSimulate(Uint8Array.from([0x10, 14, 0x18, 10]))).toEqual({ gasUsed: 5, gasWanted: 7, failed: false, log: '' });
    expect(decodeSimulate(Uint8Array.from([0x0a, 5, 0x0a, 1, 0x41, 0x22, 0, 0x18, 10])).failed).toBe(true);
  });
});

describe('reading the registry', () => {
  it('reads multi-value qeval output', () => {
    expect(chain.evalValues('("key" string)\n(123 int64)\n(150 int64)\n(false bool)')).toEqual(['key', '123', '150', 'false']);
    expect(chain.evalValues('("" string)\n(0 int64)\n(0 int64)\n(false bool)')).toEqual(['', '0', '0', 'false']);
    expect(chain.evalValues('(18446744073709551615 uint64)')).toEqual(['18446744073709551615']);
    // gno.land prints an empty string result without quotes.
    expect(chain.evalValues('( string)\n(0 int64)\n(0 int64)\n(false bool)')).toEqual(['', '0', '0', 'false']);
    expect(chain.evalValues('( string)\n( string)')).toEqual(['', '']);
    expect(chain.evalValues('(-1 int64)')).toEqual(['-1']);
  });
  it('reads the leaf mask', () => {
    expect(chain.usedFromMask(0b1010n)).toEqual([1, 3]);
    expect(chain.usedFromMask(1n << 63n)).toEqual([63]);
    expect(chain.usedFromMask(0n)).toEqual([]);
  });
  it('builds the seal state from the five registry reads', async () => {
    const answers: Record<string, string> = {
      'SealInfo': '("key" string)\n(100 int64)\n(140 int64)\n(false bool)',
      'Roots': `("${'a'.repeat(64)}" string)\n("${'b'.repeat(64)}" string)`,
      'Epoch': '(2 int64)', 'LeafMask': '(5 uint64)', 'NextLeaf': '(1 int64)',
    };
    const s = await chain.sealStateWith(async (e) => answers[e.slice(0, e.indexOf('('))], 'g1x');
    expect(s).toMatchObject({ bound: true, kind: 'key', bindHeight: 100, finalHeight: 140, final: false, epoch: 2, leafMask: 5n, nextLeaf: 1 });
    expect(s.rootSha).toBe('a'.repeat(64));
    const none = await chain.sealStateWith(async (e) => (e.startsWith('SealInfo') ? '("" string)\n(0 int64)\n(0 int64)\n(false bool)' : e.startsWith('Roots') ? '("" string)\n("" string)' : '(0 int64)'), 'g1x');
    expect(none.bound).toBe(false);
  });
});

describe('texts between site and offline page', () => {
  const k = derive(V.wallet.mnemonic, 0, 0);
  const b = sealBundle(k, lam.rootShaHex, lam.rootKecHex);
  it('roots text round trips and refuses damage', () => {
    const t = encodeRoots({ rootSha: lam.rootShaHex, rootKec: lam.rootKecHex });
    expect(t.startsWith('COALMINE-ROOTS-1:')).toBe(true);
    expect(decodeRoots(' ' + t.slice(0, 30) + '\n' + t.slice(30) + ' ')).toEqual({ rootSha: lam.rootShaHex, rootKec: lam.rootKecHex });
    expect(() => decodeRoots(t.slice(0, -6))).toThrow();
    expect(() => decodeRoots('hello')).toThrow(/not the/);
    expect(() => decodeRoots(encodeEscalate({ address: k.address, kHex: '1'.repeat(64), cHex: '2'.repeat(64), account: 0, index: 0, rootSha: b.rootSha, rootKec: b.rootKec, salt32: b.salt32, h: b.h }))).toThrow(/something else/);
    expect(() => decodeRoots('COALMINE-SEAL-1:abcd')).toThrow(/older version/);
  });
  it('seed proof text round trips and refuses tampering', () => {
    const t = encodeSeal(b);
    expect(decodeSeal(t)).toEqual(b);
    expect(() => decodeSeal(encodeSeal({ ...b, rootSha: 'ab'.repeat(32) }))).toThrow(/commit hash/);
  });
  it('escalate text round trips', () => {
    const e = escalateBundle(k, b.rootSha, b.rootKec, Uint8Array.from({ length: 32 }, () => 0x42));
    expect(decodeEscalate(encodeEscalate(e))).toEqual(e);
  });

  it('reads an unsealed account as not sealed, even when the empty kind comes back as ( string)', async () => {
    const answers: Record<string, string> = {
      SealInfo: '( string)\n(0 int64)\n(0 int64)\n(false bool)',
      Roots: '( string)\n( string)',
      Epoch: '(0 uint64)', LeafMask: '(0 uint64)', NextLeaf: '(-1 int64)',
    };
    const q = async (e: string) => answers[e.split('(')[0]];
    const s = await chain.sealStateWith(q, 'g1ae4tram78uupm0zteed05hdq88f49sg52t5a26');
    expect(s.bound).toBe(false);
    expect(s.kind).toBe('');
    expect(s.rootSha).toBe('');
  });

  it('reads an unsealed account as not sealed when the empty kind comes back as ("")', async () => {
    const answers: Record<string, string> = {
      SealInfo: '(\"\" string)\n(0 int64)\n(0 int64)\n(false bool)',
      Roots: '(\"\" string)\n(\"\" string)',
      Epoch: '(0 uint64)', LeafMask: '(0 uint64)', NextLeaf: '(-1 int64)',
    };
    const s = await chain.sealStateWith(async (e: string) => answers[e.split('(')[0]], 'g1x');
    expect(s.bound).toBe(false);
  });

  it('still reads a real seal as sealed', async () => {
    const answers: Record<string, string> = {
      SealInfo: '(\"key\" string)\n(2321096 int64)\n(2342696 int64)\n(false bool)',
      Roots: '(\"aa\" string)\n(\"bb\" string)',
      Epoch: '(0 uint64)', LeafMask: '(0 uint64)', NextLeaf: '(0 int64)',
    };
    const s = await chain.sealStateWith(async (e: string) => answers[e.split('(')[0]], 'g1x');
    expect(s.bound).toBe(true);
    expect(s.kind).toBe('key');
    expect(s.bindHeight).toBe(2321096);
    expect(s.rootSha).toBe('aa');
  });
});
