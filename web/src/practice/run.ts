/**
 * The practice run: real transactions on a test network, made from a throwaway account that lives in the browser tab.
 * Pure TypeScript, no React and no import.meta, so the same code runs in the page and in a Node check script.
 *
 * Scenario "first" (you sealed first), six steps:
 *   fund      the relayer sends test GNOT (POST /fund)
 *   deposit   the account deposits into coalvault
 *   seal      coalseal.SealWithKey: one transaction, nothing about the seed
 *   thief     the SAME account key asks the vault for the coins: succeeds, nothing moves, a Hall of Thieves row (user click)
 *   spend     once the seal is final: coalvault.Spend with a one-time key made from the 24 recovery words
 *   return    leftovers go back to the relayer
 * Scenario "thief" (the thief sealed first), seven steps:
 *   fund, deposit, then
 *   thiefseal the leaked key seals the account with the THIEF's words
 *   commit    the owner commits to a seed proof
 *   takeback  coalseal.SealWithXpub: the wallet seed phrase replaces the key seal (needs the commit to be 5 blocks old)
 *   spend     after the xpub seal is final, the owner's words move the coins; return
 *
 * Gas is measured by simulating each signed tx (`.app/simulate`); the limit is the measured use plus 10 percent and
 * the fee is 1 ugnot per 1000 gas of that limit. Nothing here ever targets mainnet: the run refuses a chain called
 * gnoland-1 whatever RPC URL it was given.
 */
import { bytesToHex, hexToBytes } from '../lib/hex';
import { Lamport, derive, newMnemonic, newRecoveryWords, recoverySeed, spendCall, realmPath, sealBundle, sealKeyArgs, sealXpubArgs, commitArgs, type Keys } from '../engine';
import { signGuard, tabStore } from '../lib/signLedger';
import * as rpc from '../engine/chain';
import { StepError, randomKey, sendAllBack, sendMeasured, type TxRecord } from '../engine/relay';
import { parseVaultAccount, parseVaultAi, type Thief } from '../chain/parse';
import { parseCommitPage } from '../chain/queries';
import type { Msg } from '../engine';

export { StepError, type TxRecord };

export type Scenario = 'first' | 'thief';
export type StepId = 'fund' | 'deposit' | 'seal' | 'thief' | 'thiefseal' | 'commit' | 'takeback' | 'spend' | 'return';
export const STEPS: Record<Scenario, StepId[]> = {
  first: ['fund', 'deposit', 'seal', 'thief', 'spend', 'return'],
  thief: ['fund', 'deposit', 'thiefseal', 'commit', 'takeback', 'spend', 'return'],
};

/** What the practice moves: small on purpose. 0.1 GNOT of test money. */
export const DEPOSIT_UGNOT = 100_000n;
export const COMMIT_AGE = 5;
/**
 * Least a self-funded account needs for a full run of the dearer scenario. A placeholder until measured on a live
 * v4 chain (see notes/WEB4.md): the relayer's default grant is set from the same measurement.
 */
export const SELF_FUND_UGNOT = 2_500_000n;

export interface PracticeConfig {
  rpc: string;
  namespace: string;
  /** Base URL of the relayer, or undefined when none is configured. */
  relayerUrl?: string;
}

export interface PracticeState {
  v: 2;
  scenario: Scenario;
  /** Throwaway TESTNET wallet phrase. It holds nothing but test GNOT and is shown on the page. */
  mnemonic: string;
  /** Throwaway recovery words of the owner (and of the thief, in the second scenario). Test only. */
  recovery: string;
  thiefRecovery: string;
  address: string;
  payoutPriv: string;
  payoutAddress: string;
  /** Where the thief wants the coins (an address nobody holds a key for). */
  thiefTo: string;
  chainId: string;
  relayer?: string;
  startedAt: number;
  tx: Record<string, TxRecord | undefined>;
  read: Record<string, Record<string, string | number | boolean | null>>;
  inflight?: { step: string; hash: string; hashB64: string };
  thiefClicked?: boolean;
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
export const STORE_KEY = 'coalmine.practice.v2';

export function memoryStore(): Store {
  const m = new Map<string, string>();
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => void m.set(k, v), removeItem: (k) => void m.delete(k) };
}

/** Caps for the simulation gas limit per call kind. The real limit is the measured use plus 10 percent. */
const SIM_CAP = { light: 100_000_000, key: 100_000_000, xpub: 1_200_000_000, spend: 300_000_000 };

export function newPractice(chainId: string, scenario: Scenario = 'first'): PracticeState {
  const mn = newMnemonic();
  const k = derive(mn, 0, 0);
  const payout = randomKey();
  return {
    v: 2, scenario, mnemonic: mn, recovery: newRecoveryWords(), thiefRecovery: newRecoveryWords(), address: k.address,
    payoutPriv: bytesToHex(payout.priv), payoutAddress: payout.address, thiefTo: randomKey().address, chainId, startedAt: Date.now(), tx: {}, read: {}, done: [],
  };
}

export function loadPractice(store: Store): PracticeState | null {
  try {
    const s = JSON.parse(store.getItem(STORE_KEY) ?? 'null') as PracticeState | null;
    return s && s.v === 2 && typeof s.mnemonic === 'string' ? s : null;
  } catch { return null; }
}

type Listener = () => void;

export class PracticeRunner {
  state: PracticeState;
  phase: Phase = { kind: 'idle' };
  private listeners = new Set<Listener>();
  private abort?: AbortController;
  private cache?: { keys: Keys; owner: Lamport; thief?: Lamport };
  private running = false;
  private current: StepId = 'fund';

  constructor(public cfg: PracticeConfig, private store: Store, state: PracticeState) { this.state = state; }

  subscribe(l: Listener): () => void { this.listeners.add(l); return () => void this.listeners.delete(l); }
  private emit() { this.listeners.forEach((l) => l()); }
  private save() { try { this.store.setItem(STORE_KEY, JSON.stringify(this.state)); } catch { /* storage off: the run still works, only a reload cannot resume */ } }
  private set(p: Phase) { this.phase = p; this.emit(); }
  private patch(f: (s: PracticeState) => void) { f(this.state); this.save(); this.emit(); }

  get steps() { return STEPS[this.state.scenario]; }
  get isRunning() { return this.running; }
  isDone(step: StepId) { return this.state.done.includes(step); }
  cancel() { this.abort?.abort(); }

  private async keys() {
    if (!this.cache) {
      const keys = derive(this.state.mnemonic, 0, 0);
      this.set({ kind: 'working', step: this.current, text: 'Making the one-time keys from the recovery words' });
      const owner = await Lamport.create(recoverySeed(this.state.recovery), keys.address, 0);
      const thief = this.state.scenario === 'thief' ? await Lamport.create(recoverySeed(this.state.thiefRecovery), keys.address, 0) : undefined;
      this.cache = { keys, owner, thief };
    }
    return this.cache;
  }

  private get pkgs() { return { seal: realmPath('coalseal', this.cfg.namespace), vault: realmPath('coalvault', this.cfg.namespace) }; }

  // ------------------------------------------------------------ the loop

  async run(): Promise<void> {
    if (this.running) return;
    this.running = true;
    this.abort = new AbortController();
    const signal = this.abort.signal;
    try {
      await this.guardTestnet(signal);
      for (const step of this.steps) {
        if (this.isDone(step)) continue;
        this.current = step;
        if (step === 'thief' && !this.state.thiefClicked) {
          this.set({ kind: 'user', step, text: 'Now be the thief. Your seal is on chain. Use the same account key and ask the vault for the coins.' });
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

  async clickThief(): Promise<void> {
    this.patch((s) => { s.thiefClicked = true; });
    await this.run();
  }

  private async guardTestnet(signal: AbortSignal) {
    const st = await rpc.status(this.cfg.rpc, signal);
    if (st.chainId === 'gnoland-1' || !st.chainId) throw new StepError(`This practice run only works on a test network. The node at ${new URL(this.cfg.rpc).host} says it is ${st.chainId || 'unknown'}.`, false);
    if (this.state.chainId !== st.chainId) this.patch((s) => { s.chainId = st.chainId; });
  }

  private async runStep(step: StepId, signal: AbortSignal) {
    switch (step) {
      case 'fund': return this.stepFund(signal);
      case 'deposit': return this.stepDeposit(signal);
      case 'seal': return this.stepSeal(signal, 'owner', 'seal');
      case 'thiefseal': return this.stepSeal(signal, 'thief', 'thiefseal');
      case 'thief': return this.stepThief(signal);
      case 'commit': return this.stepCommit(signal);
      case 'takeback': return this.stepTakeback(signal);
      case 'spend': return this.stepSpend(signal);
      case 'return': return this.stepReturn(signal);
    }
  }

  private finish(step: StepId) { this.patch((s) => { if (!s.done.includes(step)) s.done.push(step); }); }

  // ------------------------------------------------------------ transactions

  private async send(step: StepId, label: string, msgs: Msg[], cap: number, signal: AbortSignal, tag: string, opts: { sendUgnot?: bigint; floor?: number } = {}): Promise<TxRecord> {
    const already = this.state.tx[tag];
    if (already) return already; // landed before an error in the read-back: never send it twice
    const { keys } = await this.keys();
    this.set({ kind: 'working', step, text: `${label}: measuring the gas with a simulation` });
    const rec = await sendMeasured({
      rpc: this.cfg.rpc, chainId: this.state.chainId, priv: keys.priv, from: keys.address, msgs, cap, floor: opts.floor, sendUgnot: opts.sendUgnot, signal,
      onStatus: (t) => this.set({ kind: 'working', step, text: `${label}: ${t}` }),
      onSigned: (h) => this.patch((s) => { s.inflight = { step: tag, hash: h.hex, hashB64: h.b64 }; }),
    }).catch((e) => {
      if (e instanceof rpc.RpcFailure && (e.kind === 'check' || e.kind === 'deliver')) this.patch((s) => { s.inflight = undefined; });
      throw e;
    });
    this.patch((s) => { s.tx[tag] = rec; s.inflight = undefined; });
    return rec;
  }

  private async recoverInflight(step: StepId, signal: AbortSignal) {
    const f = this.state.inflight;
    if (!f) return;
    const base = f.step.startsWith('return') ? 'return' : f.step.replace(/\d+$/, '');
    if (base !== step && f.step !== step) return;
    const t = await rpc.txByHash(this.cfg.rpc, f.hashB64, signal).catch(() => null);
    if (!t || t.failed) { this.patch((s) => { s.inflight = undefined; }); return; }
    this.patch((s) => { s.tx[f.step] = { hash: f.hashB64, height: t.height, gasUsed: t.gasUsed, gasWanted: t.gasWanted, feeUgnot: '', at: Date.now(), recovered: true }; s.inflight = undefined; });
    if (step === 'return') return;
    if (step === 'thief') await this.readThief(signal, null);
    else if (step === 'spend') await this.readSpend(signal);
    else await this.readBack(step, signal);
    this.finish(step);
  }

  private async waitBlocks(step: StepId, text: string, from: number, target: number, signal: AbortSignal) {
    const t0 = Date.now();
    let h0 = -1;
    await rpc.waitForHeight(this.cfg.rpc, target, (now) => {
      if (h0 < 0) h0 = now;
      const spb = now > h0 ? (Date.now() - t0) / 1000 / (now - h0) : undefined;
      this.set({ kind: 'waiting', step, text, from, target, now, secondsPerBlock: spb });
    }, signal, 1200);
  }

  // ------------------------------------------------------------ steps

  private async stepFund(signal: AbortSignal) {
    const s = this.state;
    this.set({ kind: 'working', step: 'fund', text: 'Asking the relayer for a few test GNOT' });
    const have = (await rpc.account(this.cfg.rpc, s.address, signal)).ugnot;
    if (have === 0n) {
      if (s.manualFunding) {
        this.set({ kind: 'user', step: 'fund', text: `Waiting for test GNOT to arrive at ${s.address}. Send at least ${Number(SELF_FUND_UGNOT) / 1e6} test GNOT from any wallet or faucet on this network.` });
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
      try {
        const r = await postFund(this.cfg.relayerUrl, s.address, signal);
        this.patch((st) => { st.relayer = r.relayer; st.tx.fund = { hash: r.txHash, height: r.height ?? 0, gasUsed: r.gasUsed ?? 0, gasWanted: 0, feeUgnot: '', at: Date.now(), recovered: true }; });
      } catch { /* fine: only the return step needs the relayer address */ }
    }
    await this.readBack('fund', signal);
    this.finish('fund');
  }

  private async stepDeposit(signal: AbortSignal) {
    const k = (await this.keys()).keys;
    await this.send('deposit', 'Deposit into the vault', [{ kind: 'call', caller: k.address, pkgPath: this.pkgs.vault, func: 'Deposit', args: [], sendUgnot: DEPOSIT_UGNOT }], SIM_CAP.light, signal, 'deposit', { sendUgnot: DEPOSIT_UGNOT });
    await this.readBack('deposit', signal);
    this.finish('deposit');
  }

  /** SealWithKey, by the owner (scenario one) or by the thief with his own words (scenario two). */
  private async stepSeal(signal: AbortSignal, who: 'owner' | 'thief', step: StepId) {
    const c = await this.keys();
    const lam = who === 'owner' ? c.owner : c.thief!;
    const rec = await this.send(step, who === 'owner' ? 'Seal (one transaction, nothing about the seed)' : 'The thief seals your account with his own words', [{ kind: 'call', caller: c.keys.address, pkgPath: this.pkgs.seal, func: 'SealWithKey', args: sealKeyArgs(lam.rootShaHex, lam.rootKecHex) }], SIM_CAP.key, signal, step);
    this.patch((s) => { s.sealHeight = rec.height; });
    await this.readBack(step, signal);
    this.finish(step);
  }

  private async stepThief(signal: AbortSignal) {
    const k = (await this.keys()).keys;
    const before = await this.vaultView(signal);
    await this.send('thief', 'Thief: the same key asks the vault for the coins', [{ kind: 'call', caller: k.address, pkgPath: this.pkgs.vault, func: 'Request', args: [this.state.thiefTo, DEPOSIT_UGNOT.toString()] }], SIM_CAP.light, signal, 'thief', { floor: 5_000_000 });
    await this.readThief(signal, before.balance);
    this.finish('thief');
  }

  private async readThief(signal: AbortSignal, before: bigint | null) {
    const k = (await this.keys()).keys;
    const after = await this.vaultView(signal);
    const rows = await this.hallRows(signal);
    const mine = rows.find((t) => t.caller === k.address);
    this.patch((s) => {
      s.read.thief = { balanceBefore: before === null ? null : before.toString(), balanceAfter: after.balance.toString(), pending: after.pending };
      s.hall = mine ? { seq: mine.seq, height: mine.height, verdict: mine.verdict, to: mine.to, amount: mine.amountUgnot?.toString() } : null;
    });
  }

  private async stepCommit(signal: AbortSignal) {
    const c = await this.keys();
    const b = sealBundle(c.keys, c.owner.rootShaHex, c.owner.rootKecHex);
    const rec = await this.send('commit', 'Commit to a seed proof (hides everything, only fixes the order)', [{ kind: 'call', caller: c.keys.address, pkgPath: this.pkgs.seal, func: 'Commit', args: commitArgs(b) }], SIM_CAP.light, signal, 'commit');
    this.patch((s) => { s.commitHeight = rec.height; });
    await this.readBack('commit', signal);
    this.finish('commit');
  }

  private async stepTakeback(signal: AbortSignal) {
    const c = await this.keys();
    const b = sealBundle(c.keys, c.owner.rootShaHex, c.owner.rootKecHex);
    const ch = this.state.commitHeight ?? (await this.readCommit(signal))?.height;
    if (!ch) throw new StepError('The commit cannot be found on chain.');
    await this.waitBlocks('takeback', `Waiting until the commit is ${COMMIT_AGE} blocks old, as coalseal requires`, ch, ch + COMMIT_AGE, signal);
    let rec: TxRecord | undefined;
    for (let attempt = 0; !rec; attempt++) {
      try {
        rec = await this.send('takeback', 'Seed proof: your wallet seed phrase replaces the thief\'s seal', [{ kind: 'call', caller: c.keys.address, pkgPath: this.pkgs.seal, func: 'SealWithXpub', args: sealXpubArgs(b) }], SIM_CAP.xpub, signal, 'takeback', { floor: 30_000_000 });
      } catch (e) {
        if (attempt < 4 && e instanceof StepError && /commit|too (early|young|new)|age/i.test(e.message)) {
          const st = await rpc.status(this.cfg.rpc, signal);
          await this.waitBlocks('takeback', 'The commit is still too young by one block', ch, st.height + 1, signal);
          continue;
        }
        throw e;
      }
    }
    this.patch((s) => { s.sealHeight = rec!.height; });
    await this.readBack('takeback', signal);
    this.finish('takeback');
  }

  private async stepSpend(signal: AbortSignal) {
    const c = await this.keys();
    const k = c.keys;
    let seal = await rpc.sealState(this.cfg.rpc, this.pkgs.seal, k.address, signal);
    if (!seal.bound) throw new StepError('coalseal shows no seal for this account, so there are no one-time keys.');
    this.patch((s) => { s.finalHeight = seal.finalHeight; });
    if (!seal.final) {
      await this.waitBlocks('spend', 'Waiting for the seal to become final. A one-time key only works on a final seal', Math.max(seal.bindHeight, seal.finalHeight - 60), seal.finalHeight, signal);
      seal = await rpc.sealState(this.cfg.rpc, this.pkgs.seal, k.address, signal);
    }
    if (seal.rootSha !== c.owner.rootShaHex) throw new StepError('The account is sealed with other words than yours.', false);
    const payBefore = (await rpc.account(this.cfg.rpc, this.state.payoutAddress, signal)).ugnot;
    const vaultBefore = (await this.vaultView(signal)).balance;
    if (!this.state.read.spendBefore) this.patch((s) => { s.read.spendBefore = { payout: payBefore.toString(), vault: vaultBefore.toString() }; });
    // The leaf is chosen once and kept: a retry signs the identical payload with it, never a different one.
    let leaf = this.state.leaf;
    if (leaf === undefined) {
      const used = rpc.usedFromMask(seal.leafMask);
      leaf = Array.from({ length: 63 }, (_, i) => i).find((i) => !used.includes(i));
      if (leaf === undefined) throw new StepError('The spend keys of this seal are used.', false);
      const chosen = leaf;
      this.patch((s) => { s.leaf = chosen; });
    }
    this.set({ kind: 'working', step: 'spend', text: `Signing with one-time key number ${leaf} of 63, in this browser` });
    await new Promise((r) => setTimeout(r, 0));
    // the owner roots must be bound to a seal on the chain before a one-time signature (RootUsed true)
    const usedOnChain = async (root: string) => rpc.evalBool(await rpc.qeval(this.cfg.rpc, this.pkgs.seal, `RootUsed("${root}")`, signal));
    if (!(await usedOnChain(c.owner.rootShaHex)) || !(await usedOnChain(c.owner.rootKecHex))) {
      throw new StepError('The roots of these words are not bound to the seal on the chain.', false);
    }
    const guard = signGuard(tabStore(), c.owner.fingerprint, k.address, seal.epoch, 'spend');
    const call = spendCall(c.owner, { chainId: this.state.chainId, namespace: this.cfg.namespace, consumer: 'coalvault', addr: k.address, to: this.state.payoutAddress, amount: DEPOSIT_UGNOT, leaf, epoch: seal.epoch, guard });
    await this.send('spend', 'Spend: a one-time key moves the coins', [{ kind: 'call', caller: k.address, pkgPath: this.pkgs.vault, func: call.fn, args: call.args }], SIM_CAP.spend, signal, 'spend', { floor: 20_000_000 });
    await this.readSpend(signal);
    this.finish('spend');
  }

  private async readSpend(signal: AbortSignal) {
    const k = (await this.keys()).keys;
    const after = await this.vaultView(signal);
    const payAfter = (await rpc.account(this.cfg.rpc, this.state.payoutAddress, signal)).ugnot;
    const seal = await rpc.sealState(this.cfg.rpc, this.pkgs.seal, k.address, signal);
    const leaf = this.state.leaf ?? 0;
    this.patch((s) => { s.read.spend = { vaultAfter: after.balance.toString(), payoutAfter: payAfter.toString(), leaf, leafBurned: rpc.usedFromMask(seal.leafMask).includes(leaf) }; });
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
      { tag: 'returnAccount', priv: (await this.keys()).keys.priv, addr: (await this.keys()).keys.address },
    ];
    for (const leg of legs) {
      if (this.state.tx[leg.tag]) continue;
      this.set({ kind: 'working', step: 'return', text: `Sending the leftover of ${leg.addr.slice(0, 10)}… back to the relayer` });
      const r = await sendAllBack({
        rpc: this.cfg.rpc, chainId: this.state.chainId, priv: leg.priv, from: leg.addr, to: relayer, signal,
        onSigned: (h) => this.patch((s) => { s.inflight = { step: leg.tag, hash: h.hex, hashB64: h.b64 }; }),
      });
      if (!r) { this.patch((s) => { s.read[leg.tag] = { sent: '0' }; }); continue; }
      this.patch((s) => { s.tx[leg.tag] = r; s.inflight = undefined; s.read[leg.tag] = { sent: r.sent.toString() }; });
    }
    const a = (await rpc.account(this.cfg.rpc, this.state.address, signal)).ugnot;
    const p = (await rpc.account(this.cfg.rpc, this.state.payoutAddress, signal)).ugnot;
    this.patch((s) => { s.read.returnFinal = { account: a.toString(), payout: p.toString(), relayer }; });
    this.finish('return');
  }

  // ------------------------------------------------------------ read-backs

  async vaultView(signal?: AbortSignal) {
    const a = parseVaultAccount(this.state.address, await rpc.qrender(this.cfg.rpc, this.pkgs.vault, `ai/account/${this.state.address}`, signal));
    return { balance: a.balanceUgnot, pending: a.pending.length, seal: a.seal };
  }

  async hallRows(signal?: AbortSignal): Promise<Thief[]> {
    return parseVaultAi(await rpc.qrender(this.cfg.rpc, this.pkgs.vault, 'ai', signal).catch(() => '')).recentThieves;
  }

  private async readCommit(signal: AbortSignal) {
    const b = await this.keys().then((c) => sealBundle(c.keys, c.owner.rootShaHex, c.owner.rootKecHex));
    const c = parseCommitPage(await rpc.qrender(this.cfg.rpc, this.pkgs.seal, `commit/${b.h}`, signal));
    return c.found ? c : null;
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
    } else if (step === 'seal' || step === 'thiefseal' || step === 'takeback') {
      const q = await rpc.sealState(this.cfg.rpc, this.pkgs.seal, s.address, signal);
      const c = await this.keys();
      const mine = q.rootSha === c.owner.rootShaHex;
      this.patch((st) => { st.read[step] = { bound: q.bound, kind: q.kind, final: q.final, finalHeight: q.finalHeight, mine }; if (q.finalHeight) st.finalHeight = q.finalHeight; });
    }
  }

  reset(scenario: Scenario = this.state.scenario): PracticeState {
    this.cancel();
    this.store.removeItem(STORE_KEY);
    this.cache = undefined;
    this.state = newPractice(this.state.chainId, scenario);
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
