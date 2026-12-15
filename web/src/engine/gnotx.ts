/**
 * Build, sign and read gno.land transactions without the gno JS clients.
 *
 * Wire format (protobuf, which is what gno's amino produces; checked byte for byte against gno's own encoder in
 * engine.test.ts): Tx{messages=1 Any, fee=2 {gas_wanted sint64=1, gas_fee string=2}, signatures=3 {pub_key Any=1,
 * signature bytes=2}, memo=4}. Signed bytes are the sorted amino JSON of {account_number, chain_id, fee, memo, msgs,
 * sequence} (GetSignBytesLegacy), hashed with sha256 and signed with secp256k1 (r||s, low S).
 * Port of tools/rescue/send.go.
 */
import { secp256k1 } from '@noble/curves/secp256k1';
import { sha256 } from '@noble/hashes/sha256';
import { bytesToHex } from '../lib/hex';

const enc = new TextEncoder();
const dec = new TextDecoder();

// ---------------------------------------------------------------- protobuf writer

function varint(n: bigint | number): number[] {
  let v = BigInt(n);
  const out: number[] = [];
  while (v >= 0x80n) { out.push(Number(v & 0x7fn) | 0x80); v >>= 7n; }
  out.push(Number(v));
  return out;
}

const zigzag = (n: bigint) => (n << 1n) ^ (n >> 63n);

function concat(parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let o = 0;
  for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
}

function lenField(tag: number, body: Uint8Array): Uint8Array {
  return concat([Uint8Array.from([tag, ...varint(body.length)]), body]);
}
const strField = (tag: number, s: string): Uint8Array[] => (s === '' ? [] : [lenField(tag, enc.encode(s))]);

function any(typeUrl: string, value: Uint8Array): Uint8Array {
  return concat([lenField(0x0a, enc.encode(typeUrl)), lenField(0x12, value)]);
}

// ---------------------------------------------------------------- messages

export interface CallMsg { kind: 'call'; caller: string; pkgPath: string; func: string; args: string[]; sendUgnot?: bigint }
export interface SendMsg { kind: 'send'; from: string; to: string; ugnot: bigint }
export type Msg = CallMsg | SendMsg;

const coins = (u?: bigint) => (u && u > 0n ? `${u}ugnot` : '');

function encodeMsg(m: Msg): Uint8Array {
  if (m.kind === 'call') {
    return any('/vm.m_call', concat([
      ...strField(0x0a, m.caller), ...strField(0x12, coins(m.sendUgnot)),
      ...strField(0x22, m.pkgPath), ...strField(0x2a, m.func),
      ...m.args.map((a) => lenField(0x32, enc.encode(a))),
    ]));
  }
  return any('/bank.MsgSend', concat([...strField(0x0a, m.from), ...strField(0x12, m.to), ...strField(0x1a, coins(m.ugnot))]));
}

/** Go's encoding/json escapes <, >, & and the two line separators; gno signs the Go output. */
function jstr(s: string): string {
  return JSON.stringify(s).replace(/[<>&\u2028\u2029]/g, (c) => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0'));
}

function msgJson(m: Msg): string {
  if (m.kind === 'call') {
    const parts = [`"@type":"/vm.m_call"`];
    if (m.args.length) parts.push(`"args":[${m.args.map(jstr).join(',')}]`);
    parts.push(`"caller":${jstr(m.caller)}`, `"func":${jstr(m.func)}`, `"max_deposit":""`, `"pkg_path":${jstr(m.pkgPath)}`, `"send":${jstr(coins(m.sendUgnot))}`);
    return `{${parts.join(',')}}`;
  }
  return `{"@type":"/bank.MsgSend","amount":${jstr(coins(m.ugnot))},"from_address":${jstr(m.from)},"to_address":${jstr(m.to)}}`;
}

// ---------------------------------------------------------------- fees

/** Chain minimum on Onyx and gnoland-1: 1 ugnot per 1000 gas. The fee is the declared gas, rounded up. */
export const GAS_PRICE_PER_1000 = 1;
export function feeUgnot(gasWanted: number): bigint {
  return BigInt(Math.ceil((gasWanted / 1000) * GAS_PRICE_PER_1000));
}

export interface TxDraft {
  chainId: string;
  accountNumber: bigint | number;
  sequence: bigint | number;
  msgs: Msg[];
  gasWanted: number;
  memo?: string;
  /** Override the fee in ugnot (default: feeUgnot(gasWanted)). Used to reproduce the Go tool, which pays 2 per 1000 gas. */
  feeUgnot?: bigint;
}

const feeOf = (t: { gasWanted: number; feeUgnot?: bigint }) => t.feeUgnot ?? feeUgnot(t.gasWanted);

export function signBytes(t: TxDraft): Uint8Array {
  const s = `{"account_number":"${t.accountNumber}","chain_id":${jstr(t.chainId)},"fee":{"gas_fee":"${feeOf(t)}ugnot","gas_wanted":"${t.gasWanted}"},"memo":${jstr(t.memo ?? '')},"msgs":[${t.msgs.map(msgJson).join(',')}],"sequence":"${t.sequence}"}`;
  return enc.encode(s);
}

/** Signed one-signature transaction, amino/protobuf bytes ready for broadcast_tx_commit. */
export function signTx(t: TxDraft, priv: Uint8Array): Uint8Array {
  const pub = secp256k1.getPublicKey(priv, true);
  const sig = secp256k1.sign(sha256(signBytes(t)), priv).toCompactRawBytes();
  const fee = concat([Uint8Array.from([0x08, ...varint(zigzag(BigInt(t.gasWanted)))]), lenField(0x12, enc.encode(`${feeOf(t)}ugnot`))]);
  const pubAny = any('/tm.PubKeySecp256k1', lenField(0x0a, pub));
  const signature = concat([lenField(0x0a, pubAny), lenField(0x12, sig)]);
  return concat([
    ...t.msgs.map((m) => lenField(0x0a, encodeMsg(m))),
    lenField(0x12, fee),
    lenField(0x1a, signature),
    ...strField(0x22, t.memo ?? ''),
  ]);
}

/** tm2 transaction hash: sha256 of the encoded tx. Base64 is what explorers and the RPC `hash` field use. */
export function txHash(tx: Uint8Array): { hex: string; b64: string } {
  const h = sha256(tx);
  let s = '';
  for (const b of h) s += String.fromCharCode(b);
  return { hex: bytesToHex(h), b64: btoa(s) };
}

// ---------------------------------------------------------------- reader (to show a received tx in plain words)

function readVarint(b: Uint8Array, o: number): [bigint, number] {
  let v = 0n, shift = 0n;
  for (;;) {
    if (o >= b.length) throw new Error('truncated transaction');
    const x = b[o++];
    v |= BigInt(x & 0x7f) << shift;
    if (!(x & 0x80)) return [v, o];
    shift += 7n;
  }
}

function fields(b: Uint8Array): { n: number; w: number; v: bigint; d: Uint8Array }[] {
  const out: { n: number; w: number; v: bigint; d: Uint8Array }[] = [];
  let o = 0;
  while (o < b.length) {
    let tag: bigint;
    [tag, o] = readVarint(b, o);
    const n = Number(tag >> 3n), w = Number(tag & 7n);
    if (w === 0) { let v: bigint; [v, o] = readVarint(b, o); out.push({ n, w, v, d: new Uint8Array() }); }
    else if (w === 2) {
      let len: bigint; [len, o] = readVarint(b, o);
      const l = Number(len);
      if (o + l > b.length) throw new Error('truncated transaction');
      out.push({ n, w, v: 0n, d: b.subarray(o, o + l) }); o += l;
    } else throw new Error('unsupported transaction encoding');
  }
  return out;
}

export interface DecodedTx {
  msgs: Msg[];
  gasWanted: number;
  gasFee: string;
  memo: string;
  signatures: number;
  pubKeyHex: string;
}

export function decodeTx(tx: Uint8Array): DecodedTx {
  const top = fields(tx);
  const msgs: Msg[] = [];
  let gasWanted = 0, gasFee = '', memo = '', signatures = 0, pubKeyHex = '';
  for (const f of top) {
    if (f.n === 1) {
      const a = fields(f.d);
      const url = dec.decode(a.find((x) => x.n === 1)?.d ?? new Uint8Array());
      const val = fields(a.find((x) => x.n === 2)?.d ?? new Uint8Array());
      const s = (n: number) => dec.decode(val.find((x) => x.n === n)?.d ?? new Uint8Array());
      if (url === '/vm.m_call') {
        const send = s(2);
        msgs.push({ kind: 'call', caller: s(1), sendUgnot: send ? BigInt(send.replace('ugnot', '')) : undefined, pkgPath: s(4), func: s(5), args: val.filter((x) => x.n === 6).map((x) => dec.decode(x.d)) });
      } else if (url === '/bank.MsgSend') {
        msgs.push({ kind: 'send', from: s(1), to: s(2), ugnot: BigInt(s(3).replace('ugnot', '') || '0') });
      } else throw new Error(`this transaction holds a message of an unexpected kind (${url})`);
    } else if (f.n === 2) {
      for (const x of fields(f.d)) {
        if (x.n === 1) { const z = x.v; gasWanted = Number((z >> 1n) ^ -(z & 1n)); }
        if (x.n === 2) gasFee = dec.decode(x.d);
      }
    } else if (f.n === 3) {
      signatures++;
      const pk = fields(f.d).find((x) => x.n === 1);
      const val = pk ? fields(pk.d).find((x) => x.n === 2) : undefined;
      const key = val ? fields(val.d).find((x) => x.n === 1) : undefined;
      if (key) pubKeyHex = bytesToHex(key.d);
    } else if (f.n === 4) memo = dec.decode(f.d);
  }
  return { msgs, gasWanted, gasFee, memo, signatures, pubKeyHex };
}

/** Pure helper used by simulation: ResponseDeliverTx{ response_base=1 {error=1, data=2, log=4}, gas_wanted=2, gas_used=3 (sint64) }. */
export function decodeSimulate(b: Uint8Array): { gasUsed: number; gasWanted: number; failed: boolean; log: string } {
  let gasUsed = 0, gasWanted = 0, failed = false, log = '';
  for (const f of fields(b)) {
    if (f.n === 1) {
      for (const g of fields(f.d)) {
        if (g.n === 1 && g.d.length > 0) failed = true;
        if (g.n === 4) log = dec.decode(g.d);
      }
    }
    if (f.n === 2) gasWanted = Number((f.v >> 1n) ^ -(f.v & 1n));
    if (f.n === 3) gasUsed = Number((f.v >> 1n) ^ -(f.v & 1n));
  }
  return { gasUsed, gasWanted, failed, log };
}
