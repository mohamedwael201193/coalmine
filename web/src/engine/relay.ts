/**
 * Send transactions from a key that lives in this browser tab (a throwaway account of the practice run, or the
 * small fee-paying key of the vault page). Simulate first so the gas limit comes from a measurement, then sign,
 * broadcast and report what the chain says. Pure TypeScript: no React, no storage.
 */
import { secp256k1 } from '@noble/curves/secp256k1';
import { addressFromPub } from '../lib/signing';
import { bytesToHex } from '../lib/hex';
import { feeUgnot, signTx, txHash, type Msg } from './gnotx';
import * as rpc from './chain';

export class StepError extends Error {
  constructor(message: string, public retry = true) { super(message); }
}

export function randomKey(): { priv: Uint8Array; address: string } {
  const priv = secp256k1.utils.randomPrivateKey();
  return { priv, address: addressFromPub(bytesToHex(secp256k1.getPublicKey(priv, true))) };
}

export interface TxRecord {
  hash: string;
  height: number;
  gasUsed: number;
  gasWanted: number;
  feeUgnot: string;
  at: number;
  /** True when this page reloaded mid-send and found the tx already on chain. */
  recovered?: boolean;
}

export interface SendOptions {
  rpc: string;
  chainId: string;
  priv: Uint8Array;
  from: string;
  msgs: Msg[];
  /** Gas limit of the simulation. The real limit is the measured use plus 10 percent. */
  cap: number;
  /** Least extra gas on top of the measured use. */
  floor?: number;
  /** ugnot attached to the call, kept back from the fee budget. */
  sendUgnot?: bigint;
  signal?: AbortSignal;
  onStatus?: (text: string) => void;
  /** Called with the signed tx hash just before it is broadcast, so a reload can find it again. */
  onSigned?: (h: { hex: string; b64: string }) => void;
}

/** Simulate, set the gas from the measurement, sign, broadcast. Throws StepError with the node's own words. */
export async function sendMeasured(o: SendOptions): Promise<TxRecord> {
  const acct = await rpc.account(o.rpc, o.from, o.signal);
  if (!acct.exists) throw new StepError(`${o.from.slice(0, 10)}… has no coins yet, so it cannot pay a fee.`);
  // The simulation charges the fee too, so its gas limit must fit the balance.
  const fits = Math.floor(Number(acct.ugnot - (o.sendUgnot ?? 0n)) * 1000 * 0.95);
  const simGas = Math.min(o.cap, fits);
  if (simGas < 100_000) throw new StepError(`${o.from.slice(0, 10)}… holds ${acct.ugnot} ugnot, which is not enough to pay for this step.`);
  const draft = (gas: number) => ({ chainId: o.chainId, accountNumber: acct.accountNumber, sequence: acct.sequence, gasWanted: gas, msgs: o.msgs });
  o.onStatus?.('measuring the gas with a simulation');
  const sim = await rpc.simulate(o.rpc, signTx(draft(simGas), o.priv), o.signal);
  if (sim.failed) throw new StepError(`The node says this step would fail: ${sim.log.split('\n')[0].slice(0, 700) || 'no reason given'}`);
  const margin = o.floor ?? 2_000_000;
  const gas = Math.max(Math.ceil(sim.gasUsed * 1.1), sim.gasUsed + margin);
  const fee = feeUgnot(gas);
  const need = fee + (o.sendUgnot ?? 0n);
  if (acct.ugnot < need) throw new StepError(`This step needs ${need} ugnot (fee ${fee}) and the account holds ${acct.ugnot}.`);
  const tx = signTx(draft(gas), o.priv);
  o.onSigned?.(txHash(tx));
  o.onStatus?.('sent, waiting for a block');
  const res = await rpc.broadcast(o.rpc, tx, o.signal);
  return { hash: res.hash, height: res.height, gasUsed: res.gasUsed, gasWanted: gas, feeUgnot: fee.toString(), at: Date.now() };
}

/** Gas limit of a plain bank send. */
export const SEND_GAS = 2_000_000;

/** Simulate a bank send and return the fee (ugnot) its measured gas costs, with 30 percent room. */
export async function measureSend(o: { rpc: string; chainId: string; priv: Uint8Array; from: string; to: string; amount: bigint; signal?: AbortSignal }): Promise<bigint> {
  const acct = await rpc.account(o.rpc, o.from, o.signal);
  const msgs: Msg[] = [{ kind: 'send', from: o.from, to: o.to, ugnot: o.amount }];
  const sim = await rpc.simulate(o.rpc, signTx({ chainId: o.chainId, accountNumber: acct.accountNumber, sequence: acct.sequence, gasWanted: SEND_GAS, msgs }, o.priv), o.signal);
  if (sim.failed) throw new StepError(`Sending the leftover back failed in simulation: ${sim.log.split('\n')[0].slice(0, 200)}`);
  return feeUgnot(Math.max(Math.ceil(sim.gasUsed * 1.3), sim.gasUsed + 30_000));
}

/**
 * Sends everything the account holds, minus the fee, to `to`. The gas limit is the fee times 1000, so the fee kept back
 * is exactly what the chain charges. Returns null when there is less than a fee left.
 */
export async function sendAllBack(o: {
  rpc: string; chainId: string; priv: Uint8Array; from: string; to: string; signal?: AbortSignal; onSigned?: (h: { hex: string; b64: string }) => void;
}): Promise<(TxRecord & { sent: bigint }) | null> {
  const bal = (await rpc.account(o.rpc, o.from, o.signal)).ugnot;
  const guess = feeUgnot(SEND_GAS);
  if (bal <= guess) return null;
  const fee = await measureSend({ ...o, amount: bal - guess });
  if (bal <= fee) return null;
  const acct = await rpc.account(o.rpc, o.from, o.signal);
  const gas = Number(fee) * 1000;
  const tx = signTx({ chainId: o.chainId, accountNumber: acct.accountNumber, sequence: acct.sequence, gasWanted: gas, msgs: [{ kind: 'send', from: o.from, to: o.to, ugnot: bal - fee }] }, o.priv);
  o.onSigned?.(txHash(tx));
  const res = await rpc.broadcast(o.rpc, tx, o.signal);
  return { hash: res.hash, height: res.height, gasUsed: res.gasUsed, gasWanted: gas, feeUgnot: fee.toString(), at: Date.now(), sent: bal - fee };
}
