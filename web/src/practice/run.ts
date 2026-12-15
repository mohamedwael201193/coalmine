/**
 * The practice run: seven real Onyx transactions made from a throwaway account that lives in the browser tab.
 * Pure TypeScript, no React and no import.meta, so the same code runs in the page and in a Node check script.
 *
 *   1 fund     the relayer sends test GNOT (POST /fund)
 *   2 deposit  the account deposits into coalmine3
 *   3 commit   coalqrc.Commit; then wait 5 blocks
 *   4 seal     coalqrc.Seal (xpub proof) sent by the account itself
 *   5 thief    the SAME account key asks the vault for the coins: succeeds, nothing moves, Hall of Thieves row (user click)
 *   6 spend    after the seal is final: coalmine3.SpendLamport with a one-time Lamport key, to a fresh address
 *   7 return   leftovers go back to the relayer
 *
 * Gas is measured by simulating each signed tx (`.app/simulate`); the limit is the measured use plus 10 percent and
 * the fee is 1 ugnot per 1000 gas of that limit. Nothing here ever targets mainnet: the run refuses a chain called
 * gnoland-1 whatever RPC URL it was given.
 */
import { secp256k1 } from '@noble/curves/secp256k1';
import { addressFromPub } from '../lib/signing';
import { bytesToHex, hexToBytes } from '../lib/hex';
import { Lamport, derive, newMnemonic, spendCall, realmPath, sealBundle, sealArgs, commitArgs, signTx, txHash, feeUgnot, type Keys, type SealBundle, type Msg } from '../engine';
import * as rpc from '../engine/chain';
import { parseAccount, parseCommit, parseQrcAccount, parseThieves, type Thief } from '../chain/parse';

export type StepId = 'fund' | 'deposit' | 'commit' | 'seal' | 'thief' | 'spend' | 'return';
export const STEPS: StepId[] = ['fund', 'deposit', 'commit', 'seal', 'thief', 'spend', 'return'];

/** What the practice moves: small on purpose. 0.1 GNOT of test money. */
export const DEPOSIT_UGNOT = 100_000n;
export const COMMIT_AGE = 5;
export const MIN_BLOCKS_FOR_FINAL = 20;
/** Least a self-funded account needs for a full run (fees measured on Onyx plus storage deposits). */
export const SELF_FUND_UGNOT = 3_200_000n;

export interface PracticeConfig {
  rpc: string;
  namespace: string;
  /** Base URL of the relayer, or undefined when none is configured. */
  relayerUrl?: string;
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

export interface PracticeState {
  v: 1;
  /** Throwaway TESTNET phrase. It holds nothing but test GNOT and is shown on the page. */
  mnemonic: string;
  address: string;
  payoutPriv: string;
  payoutAddress: string;
  /** Where the thief wants the coins (an address nobody holds a key for). */
  thiefTo: string;
  chainId: string;
  relayer?: string;
  startedAt: number;
  tx: Record<string, TxRecord | undefined>;
  /** Plain facts read back from the chain after each step. */
  read: Record<string, Record<string, string | number | boolean | null>>;
  /** Hash of a tx that was signed and may be in flight (for reload recovery). */
  inflight?: { step: string; hash: string; hashB64: string };
  thiefClicked?: boolean;
  /** Leaf used for the spend, fixed once chosen so a retry never signs a different payload with it. */
  leaf?: number;
  commitHeight?: number;
  sealHeight?: number;
  finalHeight?: number;
  manualFunding?: boolean;
  done: StepId[];
  hall?: { seq?: number; height?: number; verdict: string; to?: string; amount?: string } | null;
}

export type Phase =
  | { kind: 'idle' }
  | { kind: 'working'; step: StepId; text: string }
  | { kind: 'waiting'; step: StepId; text: string; from: number; target: number; now: number; secondsPerBlock?: number }
  | { kind: 'user'; step: StepId; text: string }
  | { kind: 'error'; step: StepId; message: string; retry: boolean }
  | { kind: 'done' };

export interface Store { getItem(k: string): string | null; setItem(k: string, v: string): void; removeItem(k: string): void }
export const STORE_KEY = 'coalmine.practice.v1';

export function memoryStore(): Store {
  const m = new Map<string, string>();
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => void m.set(k, v), removeItem: (k) => void m.delete(k) };
}

/** Caps for the simulation gas limit per call kind. The simulation runs with this much gas, then the real limit is measured use + 10 percent. */
const SIM_CAP = { light: 100_000_000, seal: 650_000_000, spend: 350_000_000, send: 2_000_000 };

function randomKey(): { priv: Uint8Array; address: string } {
  const priv = secp256k1.utils.randomPrivateKey();
  return { priv, address: addressFromPub(bytesToHex(secp256k1.getPublicKey(priv, true))) };
}

export function newPractice(chainId: string): PracticeState {
  const mn = newMnemonic();
  const k = derive(mn, 0, 0);
  const payout = randomKey();
  const thief = randomKey();
  return {
    v: 1, mnemonic: mn, address: k.address, payoutPriv: bytesToHex(payout.priv), payoutAddress: payout.address, thiefTo: thief.address,
    chainId, startedAt: Date.now(), tx: {}, read: {}, done: [],
  };
}

export function loadPractice(store: Store): PracticeState | null {
  try {
    const s = JSON.parse(store.getItem(STORE_KEY) ?? 'null') as PracticeState | null;
    return s && s.v === 1 && typeof s.mnemonic === 'string' ? s : null;
  } catch { return null; }
}

export class StepError extends Error {
  constructor(message: string, public retry = true) { super(message); }
}

type Listener = () => void;

export class PracticeRunner {
  state: PracticeState;
  phase: Phase = { kind: 'idle' };
  private listeners = new Set<Listener>();
  private abort?: AbortController;
  private keysCache?: { keys: Keys; lam: Lamport };
  private running = false;
  private current: StepId = 'fund';

  constructor(public cfg: PracticeConfig, private store: Store, state: PracticeState) {
    this.state = state;
  }

  subscribe(l: Listener): () => void { this.listeners.add(l); return () => void this.listeners.delete(l); }
  private emit() { this.listeners.forEach((l) => l()); }
  private save() { try { this.store.setItem(STORE_KEY, JSON.stringify(this.state)); } catch { /* storage off: the run still works, only a reload cannot resume */ } }
  private set(p: Phase) { this.phase = p; this.emit(); }
  private patch(f: (s: PracticeState) => void) { f(this.state); this.save(); this.emit(); }

  get isRunning() { return this.running; }
  isDone(step: StepId) { return this.state.done.includes(step); }
  cancel() { this.abort?.abort(); }

  private get keys() {
    if (!this.keysCache) {
      const keys = derive(this.state.mnemonic, 0, 0);
      this.keysCache = { keys, lam: new Lamport(keys.lamportSeed) };
    }
    return this.keysCache;
  }

  private get pkgs() {
    return { qrc: realmPath('coalqrc', this.cfg.namespace), vault: realmPath('coalmine3', this.cfg.namespace) };
  }

  // ------------------------------------------------------------ the loop

  /** Runs every step that is not done yet, in order, until one needs the user, fails or everything is done. */
  async run(): Promise<void> {
    if (this.running) return;
    this.running = true;
    this.abort = new AbortController();
    const signal = this.abort.signal;
    try {
      await this.guardTestnet(signal);
      for (const step of STEPS) {
        if (this.isDone(step)) continue;
        this.current = step;
        if (step === 'thief' && !this.state.thiefClicked) {
          await this.waitForFinalSeal(signal);
          this.set({ kind: 'user', step, text: 'Now be the thief. The seal is on chain. Use the same account key and ask the vault for the coins.' });
          return;
        }
        await this.recoverInflight(step, signal);
        if (!this.isDone(step)) await this.runStep(step, signal);
      }
      this.set({ kind: 'done' });
    } catch (e) {
      if ((e as Error).name === 'AbortError') { this.set({ kind: 'idle' }); return; }
      const retry = e instanceof StepError ? e.retry : true;
      this.set({ kind: 'error', step: this.current, message: (e as Error).message, retry });
    } finally {
      this.running = false;
      this.emit();
    }
  }

  /** The thief step is most telling against a FINAL seal, so show the 20-block countdown first. */
  private async waitForFinalSeal(signal: AbortSignal) {
    const q = parseQrcAccount(this.state.address, await rpc.qrender(this.cfg.rpc, this.pkgs.qrc, `account/${this.state.address}`, signal));
    const finalH = q.finalHeight ?? (this.state.sealHeight ?? 0) + MIN_BLOCKS_FOR_FINAL;
    this.patch((s) => { s.finalHeight = finalH; });
    if (!q.final) await this.waitBlocks('thief', 'Waiting for the seal to become final (20 blocks on the testnet)', this.state.sealHeight ?? finalH - MIN_BLOCKS_FOR_FINAL, finalH, signal);
  }

  async clickThief(): Promise<void> {
    this.patch((s) => { s.thiefClicked = true; });
    await this.run();
  }

  /** The practice account lives on testnet only. Refuse anything else, whatever URL was configured. */
  private async guardTestnet(signal: AbortSignal) {
    const st = await rpc.status(this.cfg.rpc, signal);
    if (st.chainId === 'gnoland-1' || !st.chainId) throw new StepError(`This practice run only works on the testnet. The node at ${new URL(this.cfg.rpc).host} says it is ${st.chainId || 'unknown'}.`, false);
    if (this.state.chainId !== st.chainId) this.patch((s) => { s.chainId = st.chainId; });
  }

  private async runStep(step: StepId, signal: AbortSignal) {
    switch (step) {
      case 'fund': return this.stepFund(signal);
      case 'deposit': return this.stepDeposit(signal);
      case 'commit': return this.stepCommit(signal);
      case 'seal': return this.stepSeal(signal);
      case 'thief': return this.stepThief(signal);
      case 'spend': return this.stepSpend(signal);
      case 'return': return this.stepReturn(signal);
    }
  }

  private finish(step: StepId) {
    this.patch((s) => { if (!s.done.includes(step)) s.done.push(step); });
  }

  // ------------------------------------------------------------ transactions

  /**
   * Simulate, set the gas from the measurement, sign, remember the hash, broadcast.
   * `cap` is the simulation limit; `floor` is the minimum extra gas on top of the measured use.
   */
  private async send(step: StepId, label: string, priv: Uint8Array, from: string, msgs: Msg[], cap: number, signal: AbortSignal, tag: string, opts: { sendUgnot?: bigint; floor?: number } = {}): Promise<TxRecord> {
    const already = this.state.tx[tag];
    if (already) return already; // landed before an error in the read-back: never send it twice
    const url = this.cfg.rpc;
    const acct = await rpc.account(url, from, signal);
    if (!acct.exists) throw new StepError(`${from.slice(0, 10)}… has no coins yet, so it cannot pay a fee.`);
    const chainId = this.state.chainId;
    // The simulation charges the fee too, so its gas limit must fit the balance.
    const fits = Math.floor(Number(acct.ugnot - (opts.sendUgnot ?? 0n)) * 1000 * 0.95);
    const simGas = Math.min(cap, fits);
    if (simGas < 100_000) throw new StepError(`${from.slice(0, 10)}… holds ${acct.ugnot} ugnot, which is not enough to pay for this step.`);
    const draft = (gas: number) => ({ chainId, accountNumber: acct.accountNumber, sequence: acct.sequence, gasWanted: gas, msgs });
    this.set({ kind: 'working', step, text: `${label}: measuring the gas with a simulation` });
    const sim = await rpc.simulate(url, signTx(draft(simGas), priv), signal);
    if (sim.failed) throw new StepError(`The node says this step would fail: ${sim.log.split("\n")[0].slice(0, 700) || 'no reason given'}`);
    const margin = opts.floor ?? 2_000_000;
    const gas = Math.max(Math.ceil(sim.gasUsed * 1.1), sim.gasUsed + margin);
    const fee = feeUgnot(gas);
    const need = fee + (opts.sendUgnot ?? 0n);
    if (acct.ugnot < need) throw new StepError(`This step needs ${need} ugnot (fee ${fee}) and the account holds ${acct.ugnot}.`);
    const tx = signTx(draft(gas), priv);
    const h = txHash(tx);
    this.patch((s) => { s.inflight = { step: tag, hash: h.hex, hashB64: h.b64 }; });
    this.set({ kind: 'working', step, text: `${label}: sent, waiting for a block` });
    let res: rpc.TxResult;
    try {
      res = await rpc.broadcast(url, tx, signal);
    } catch (e) {
      if (e instanceof rpc.RpcFailure && (e.kind === 'check' || e.kind === 'deliver')) this.patch((s) => { s.inflight = undefined; });
      throw e;
    }
    const rec: TxRecord = { hash: res.hash, height: res.height, gasUsed: res.gasUsed, gasWanted: gas, feeUgnot: fee.toString(), at: Date.now() };
    this.patch((s) => { s.tx[tag] = rec; s.inflight = undefined; });
    return rec;
  }

  /** After a reload in the middle of a send: if that tx is on chain, take it as done; if not, the step simply runs again. */
  private async recoverInflight(step: StepId, signal: AbortSignal) {
    const f = this.state.inflight;
    if (!f) return;
    const base = f.step.startsWith('return') ? 'return' : f.step;
    if (base !== step) return;
    const t = await rpc.txByHash(this.cfg.rpc, f.hashB64, signal).catch(() => null);
    if (!t || t.failed) { this.patch((s) => { s.inflight = undefined; }); return; }
    this.patch((s) => { s.tx[f.step] = { hash: f.hashB64, height: t.height, gasUsed: t.gasUsed, gasWanted: t.gasWanted, feeUgnot: '', at: Date.now(), recovered: true }; s.inflight = undefined; });
    if (step === 'return') return; // the return step re-reads balances and skips legs that are done
    await this.afterRecovered(step, signal);
  }

  private async afterRecovered(step: StepId, signal: AbortSignal) {
    if (step === 'thief') { await this.readThief(signal, null); this.finish(step); return; }
    if (step === 'spend') { await this.readSpend(signal); this.finish(step); return; }
    await this.readBack(step, signal);
    this.finish(step);
  }

  // ------------------------------------------------------------ steps

  private async stepFund(signal: AbortSignal) {
    const s = this.state;
    this.set({ kind: 'working', step: 'fund', text: 'Asking the relayer for a few test GNOT' });
    const have = (await rpc.account(this.cfg.rpc, s.address, signal)).ugnot;
    if (have === 0n) {
      if (s.manualFunding) {
        this.set({ kind: 'user', step: 'fund', text: `Waiting for test GNOT to arrive at ${s.address}. Send at least ${Number(SELF_FUND_UGNOT) / 1e6} test GNOT from any Onyx wallet or faucet.` });
        while ((await rpc.account(this.cfg.rpc, s.address, signal)).ugnot < SELF_FUND_UGNOT) {
          await new Promise((r) => setTimeout(r, 3000));
          if (signal.aborted) throw new DOMException('aborted', 'AbortError');
        }
      } else {
        if (!this.cfg.relayerUrl) throw new StepError('No relayer is configured for this site, so it cannot hand out test GNOT. Choose "Fund it myself".', false);
        const r = await postFund(this.cfg.relayerUrl, s.address, signal);
        this.patch((st) => { st.relayer = r.relayer; st.tx.fund = { hash: r.txHash, height: r.height ?? 0, gasUsed: r.gasUsed ?? 0, gasWanted: 0, feeUgnot: '', at: Date.now() }; });
        for (let i = 0; i < 20 && (await rpc.account(this.cfg.rpc, s.address, signal)).ugnot === 0n; i++) await new Promise((res) => setTimeout(res, 1500));
      }
    } else if (!s.relayer && this.cfg.relayerUrl && !s.manualFunding) {
      // Funded earlier (a reload after the grant landed): the grant is remembered by the relayer and answers with the same tx.
      try {
        const r = await postFund(this.cfg.relayerUrl, s.address, signal);
        this.patch((st) => { st.relayer = r.relayer; st.tx.fund = { hash: r.txHash, height: r.height ?? 0, gasUsed: r.gasUsed ?? 0, gasWanted: 0, feeUgnot: '', at: Date.now(), recovered: true }; });
      } catch { /* fine: only the return step needs the relayer address */ }
    }
    await this.readBack('fund', signal);
    this.finish('fund');
  }

  private async stepDeposit(signal: AbortSignal) {
    const k = this.keys.keys;
    await this.send('deposit', 'Deposit into the vault', k.priv, k.address,
      [{ kind: 'call', caller: k.address, pkgPath: this.pkgs.vault, func: 'Deposit', args: [], sendUgnot: DEPOSIT_UGNOT }], SIM_CAP.light, signal, 'deposit', { sendUgnot: DEPOSIT_UGNOT });
    await this.readBack('deposit', signal);
    this.finish('deposit');
  }

  private bundle(): SealBundle { return sealBundle(this.keys.keys, this.keys.lam); }

  private async stepCommit(signal: AbortSignal) {
    const k = this.keys.keys;
    const b = this.bundle();
    const rec = await this.send('commit', 'Commit (hides everything, only fixes your place in line)', k.priv, k.address,
      [{ kind: 'call', caller: k.address, pkgPath: this.pkgs.qrc, func: 'Commit', args: commitArgs(b) }], SIM_CAP.light, signal, 'commit');
    this.patch((s) => { s.commitHeight = rec.height; });
    await this.readBack('commit', signal);
    this.finish('commit');
  }

  /** Wait until the chain is at `target`, reporting each poll with an honest seconds-per-block estimate. */
  private async waitBlocks(step: StepId, text: string, from: number, target: number, signal: AbortSignal) {
    const t0 = Date.now();
    let h0 = -1;
    await rpc.waitForHeight(this.cfg.rpc, target, (now) => {
      if (h0 < 0) h0 = now;
      const spb = now > h0 ? (Date.now() - t0) / 1000 / (now - h0) : undefined;
      this.set({ kind: 'waiting', step, text, from, target, now, secondsPerBlock: spb });
    }, signal, 1200);
  }

  private async stepSeal(signal: AbortSignal) {
    const k = this.keys.keys;
    const b = this.bundle();
    const ch = this.state.commitHeight ?? (await this.readCommit(signal))?.height;
    if (!ch) throw new StepError('The commit cannot be found on chain.');
    await this.waitBlocks('seal', `Waiting until the commit is ${COMMIT_AGE} blocks old, as coalqrc requires`, ch, ch + COMMIT_AGE, signal);
    let rec: TxRecord | undefined;
    for (let attempt = 0; !rec; attempt++) {
      try {
        rec = await this.send('seal', 'Seal (binds your address to 64 one-time keys)', k.priv, k.address,
          [{ kind: 'call', caller: k.address, pkgPath: this.pkgs.qrc, func: 'Seal', args: sealArgs(b) }], SIM_CAP.seal, signal, 'seal');
      } catch (e) {
        // Too early by a block: the simulation says so; wait one more block and ask again.
        if (attempt < 4 && e instanceof StepError && /commit|too (early|young|new)|age/i.test(e.message)) {
          const st = await rpc.status(this.cfg.rpc, signal);
          await this.waitBlocks('seal', 'The commit is still too young by one block', ch, st.height + 1, signal);
          continue;
        }
        throw e;
      }
    }
    this.patch((s) => { s.sealHeight = rec!.height; });
    await this.readBack('seal', signal);
    this.finish('seal');
  }

  private async readCommit(signal: AbortSignal) {
    const c = parseCommit(await rpc.qrender(this.cfg.rpc, this.pkgs.qrc, `commit/${this.bundle().h}`, signal));
    return c.found ? c : null;
  }

  private async stepThief(signal: AbortSignal) {
    const k = this.keys.keys;
    const before = await this.vaultView(signal);
    await this.send('thief', 'Thief: the same key asks the vault for the coins', k.priv, k.address,
      [{ kind: 'call', caller: k.address, pkgPath: this.pkgs.vault, func: 'Request', args: [this.state.thiefTo, DEPOSIT_UGNOT.toString()] }], SIM_CAP.light, signal, 'thief', { floor: 5_000_000 });
    await this.readThief(signal, before.balance);
    this.finish('thief');
  }

  private async readThief(signal: AbortSignal, before: bigint | null) {
    const k = this.keys.keys;
    const after = await this.vaultView(signal);
    const rows = await this.hallRows(signal);
    const mine = rows.find((t) => t.caller === k.address && t.source === 'request');
    this.patch((s) => {
      s.read.thief = { balanceBefore: before === null ? null : before.toString(), balanceAfter: after.balance.toString(), pending: after.pending };
      s.hall = mine ? { seq: mine.seq, height: mine.height, verdict: mine.reason, to: mine.to, amount: mine.amountUgnot?.toString() } : null;
    });
  }

  private async stepSpend(signal: AbortSignal) {
    const k = this.keys.keys;
    const seal = parseQrcAccount(k.address, await rpc.qrender(this.cfg.rpc, this.pkgs.qrc, `account/${k.address}`, signal));
    if (!seal.bound) throw new StepError('coalqrc shows no seal for this account, so there are no one-time keys.');
    const finalH = seal.finalHeight ?? (this.state.sealHeight ?? 0) + MIN_BLOCKS_FOR_FINAL;
    this.patch((s) => { s.finalHeight = finalH; });
    if (!seal.final) await this.waitBlocks('spend', 'Waiting for the seal to become final. A one-time key only works on a final seal', this.state.sealHeight ?? finalH - MIN_BLOCKS_FOR_FINAL, finalH, signal);
    const payBefore = (await rpc.account(this.cfg.rpc, this.state.payoutAddress, signal)).ugnot;
    const vaultBefore = (await this.vaultView(signal)).balance;
    if (!this.state.read.spendBefore) this.patch((s) => { s.read.spendBefore = { payout: payBefore.toString(), vault: vaultBefore.toString() }; });
    // The leaf is chosen once and kept: a retry signs the identical payload with it, never a different one.
    let leaf = this.state.leaf;
    if (leaf === undefined) {
      const used = await rpc.usedLeaves(this.cfg.rpc, this.pkgs.qrc, k.address, 4, signal);
      leaf = [0, 1, 2, 3].find((i) => !used.includes(i));
      if (leaf === undefined) throw new StepError('The first leaves of this seal are used already.', false);
      const chosen = leaf;
      this.patch((s) => { s.leaf = chosen; });
    }
    this.set({ kind: 'working', step: 'spend', text: `Signing with one-time key number ${leaf} of 64` });
    await new Promise((r) => setTimeout(r, 0));
    const call = spendCall(k, this.keys.lam, { chainId: this.state.chainId, namespace: this.cfg.namespace, consumer: 'coalmine3', to: this.state.payoutAddress, amount: DEPOSIT_UGNOT, leaf });
    await this.send('spend', 'Spend: one-time Lamport key moves the coins', k.priv, k.address,
      [{ kind: 'call', caller: k.address, pkgPath: this.pkgs.vault, func: call.fn, args: call.args }], SIM_CAP.spend, signal, 'spend', { floor: 20_000_000 });
    await this.readSpend(signal);
    this.finish('spend');
  }

  private async readSpend(signal: AbortSignal) {
    const k = this.keys.keys;
    const leaf = this.state.leaf ?? 0;
    const after = await this.vaultView(signal);
    const payAfter = (await rpc.account(this.cfg.rpc, this.state.payoutAddress, signal)).ugnot;
    const leafUsed = rpc.evalBool(await rpc.qeval(this.cfg.rpc, this.pkgs.qrc, `LeafUsed("${k.address}", ${leaf})`, signal));
    this.patch((s) => { s.read.spend = { vaultAfter: after.balance.toString(), payoutAfter: payAfter.toString(), leaf, leafBurned: leafUsed }; });
  }

  private async stepReturn(signal: AbortSignal) {
    const relayer = this.state.relayer;
    if (!relayer) {
      this.patch((s) => { s.read.return = { skipped: 'You funded this account yourself, so nothing is sent back. The leftover stays on the throwaway addresses.' }; });
      this.finish('return');
      return;
    }
    const legs = [
      { tag: 'returnPayout', priv: hexToBytes(this.state.payoutPriv), addr: this.state.payoutAddress },
      { tag: 'returnAccount', priv: this.keys.keys.priv, addr: this.keys.keys.address },
    ];
    for (const leg of legs) {
      if (this.state.tx[leg.tag]) continue;
      const bal = (await rpc.account(this.cfg.rpc, leg.addr, signal)).ugnot;
      const guess = feeUgnot(SIM_CAP.send);
      if (bal <= guess) { this.patch((s) => { s.read[leg.tag] = { sent: '0' }; }); continue; }
      const fee = await this.measureSend(leg, relayer, bal - guess, signal);
      if (bal <= fee) { this.patch((s) => { s.read[leg.tag] = { sent: '0' }; }); continue; }
      const rec = await this.sendAll(leg, relayer, bal, fee, signal);
      this.patch((s) => { s.read[leg.tag] = { sent: (bal - BigInt(rec.feeUgnot)).toString() }; });
    }
    const a = (await rpc.account(this.cfg.rpc, this.state.address, signal)).ugnot;
    const p = (await rpc.account(this.cfg.rpc, this.state.payoutAddress, signal)).ugnot;
    this.patch((s) => { s.read.returnFinal = { account: a.toString(), payout: p.toString(), relayer }; });
    this.finish('return');
  }

  /** Simulate a bank send and return the fee (ugnot) for its measured gas. */
  private async measureSend(leg: { priv: Uint8Array; addr: string }, to: string, amount: bigint, signal: AbortSignal): Promise<bigint> {
    const acct = await rpc.account(this.cfg.rpc, leg.addr, signal);
    const msgs: Msg[] = [{ kind: 'send', from: leg.addr, to, ugnot: amount }];
    const sim = await rpc.simulate(this.cfg.rpc, signTx({ chainId: this.state.chainId, accountNumber: acct.accountNumber, sequence: acct.sequence, gasWanted: SIM_CAP.send, msgs }, leg.priv), signal);
    if (sim.failed) throw new StepError(`Sending the leftover back failed in simulation: ${sim.log.split('\n')[0].slice(0, 200)}`);
    return feeUgnot(Math.max(Math.ceil(sim.gasUsed * 1.3), sim.gasUsed + 30_000));
  }

  /** Sends balance minus fee; the gas limit is the fee times 1000, so the fee kept back is exactly what the chain charges. */
  private async sendAll(leg: { tag: string; priv: Uint8Array; addr: string }, to: string, bal: bigint, fee: bigint, signal: AbortSignal): Promise<TxRecord> {
    const gas = Number(fee) * 1000;
    const acct = await rpc.account(this.cfg.rpc, leg.addr, signal);
    const draft = { chainId: this.state.chainId, accountNumber: acct.accountNumber, sequence: acct.sequence, gasWanted: gas, msgs: [{ kind: 'send', from: leg.addr, to, ugnot: bal - fee } as Msg] };
    const tx = signTx(draft, leg.priv);
    const h = txHash(tx);
    this.patch((s) => { s.inflight = { step: leg.tag, hash: h.hex, hashB64: h.b64 }; });
    this.set({ kind: 'working', step: 'return', text: `Sending the leftover of ${leg.addr.slice(0, 10)}… back to the relayer` });
    let res: rpc.TxResult;
    try {
      res = await rpc.broadcast(this.cfg.rpc, tx, signal);
    } catch (e) {
      if (e instanceof rpc.RpcFailure && (e.kind === 'check' || e.kind === 'deliver')) this.patch((s) => { s.inflight = undefined; });
      throw e;
    }
    const rec: TxRecord = { hash: res.hash, height: res.height, gasUsed: res.gasUsed, gasWanted: gas, feeUgnot: fee.toString(), at: Date.now() };
    this.patch((s) => { s.tx[leg.tag] = rec; s.inflight = undefined; });
    return rec;
  }

  // ------------------------------------------------------------ read-backs

  async vaultView(signal?: AbortSignal) {
    const a = parseAccount(this.state.address, await rpc.qrender(this.cfg.rpc, this.pkgs.vault, `ai/account/${this.state.address}`, signal));
    return { balance: a.balanceUgnot ?? 0n, pending: a.pending ?? 0, sealBound: a.bound ?? false };
  }

  async hallRows(signal?: AbortSignal): Promise<Thief[]> {
    const ai = await rpc.qrender(this.cfg.rpc, this.pkgs.vault, 'ai', signal).catch(() => '');
    const fromAi = ai && /"recent_thieves"/.test(ai) ? parseThieves('', ai) : [];
    if (fromAi.length) return fromAi;
    return parseThieves(await rpc.qrender(this.cfg.rpc, this.pkgs.vault, 'thieves', signal));
  }

  private async readBack(step: StepId, signal: AbortSignal) {
    const s = this.state;
    if (step === 'fund') {
      const bal = (await rpc.account(this.cfg.rpc, s.address, signal)).ugnot;
      this.patch((st) => { st.read.fund = { balance: bal.toString() }; });
    } else if (step === 'deposit') {
      const v = await this.vaultView(signal);
      const bal = (await rpc.account(this.cfg.rpc, s.address, signal)).ugnot;
      this.patch((st) => { st.read.deposit = { vault: v.balance.toString(), wallet: bal.toString() }; });
    } else if (step === 'commit') {
      const c = await this.readCommit(signal);
      this.patch((st) => { st.read.commit = { found: !!c, height: c?.height ?? null, revealFrom: c?.revealFrom ?? null }; if (c?.height) st.commitHeight = c.height; });
    } else if (step === 'seal') {
      const q = parseQrcAccount(s.address, await rpc.qrender(this.cfg.rpc, this.pkgs.qrc, `account/${s.address}`, signal));
      const bound = rpc.evalBool(await rpc.qeval(this.cfg.rpc, this.pkgs.qrc, `IsBound("${s.address}")`, signal));
      this.patch((st) => { st.read.seal = { bound: q.bound, kind: q.kind ?? null, final: q.final ?? false, finalHeight: q.finalHeight ?? null, isBound: bound }; if (q.finalHeight) st.finalHeight = q.finalHeight; });
    }
  }

  /** Throw away this run's local state (the throwaway keys are gone with it) and begin a new one. */
  reset(): PracticeState {
    this.cancel();
    this.store.removeItem(STORE_KEY);
    this.keysCache = undefined;
    this.state = newPractice(this.state.chainId);
    this.phase = { kind: 'idle' };
    this.save();
    this.emit();
    return this.state;
  }

  chooseManualFunding() { this.patch((s) => { s.manualFunding = true; }); }
  start() { this.save(); void this.run(); }
}

export interface FundReply { txHash: string; height?: number; amountUgnot: number; relayer: string; gasUsed?: number; repeated?: boolean }

/** POST {relayer}/fund. Throws a StepError with the relayer's own words. */
export async function postFund(relayerUrl: string, addr: string, signal?: AbortSignal): Promise<FundReply> {
  let r: Response;
  try {
    r = await fetch(`${relayerUrl.replace(/\/$/, '')}/fund`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ addr }), signal });
  } catch (e) {
    if ((e as Error).name === 'AbortError') throw e;
    throw new StepError('The relayer cannot be reached, so it cannot send test GNOT. Try again in a moment, or fund the address yourself.');
  }
  let b: any;
  try { b = await r.json(); } catch { throw new StepError(`The relayer answered with something unreadable (HTTP ${r.status}).`); }
  if (!b.ok) throw new StepError(String(b.error ?? `The relayer refused (HTTP ${r.status}).`), r.status >= 500 || r.status === 429);
  return b as FundReply;
}

export interface FundStatus { amountUgnot: number; remainingToday: number; remainingByBalance: number | null; relayer?: string }

export async function relayerFundStatus(relayerUrl: string, signal?: AbortSignal): Promise<FundStatus | null> {
  try {
    const r = await fetch(`${relayerUrl.replace(/\/$/, '')}/status`, { signal });
    const b = await r.json();
    if (!b?.fund) return null;
    return { amountUgnot: b.fund.amountUgnot, remainingToday: b.fund.remainingToday, remainingByBalance: b.fund.remainingByBalance, relayer: b.relayer };
  } catch { return null; }
}
