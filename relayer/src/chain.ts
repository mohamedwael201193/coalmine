import { GnoJSONRPCProvider, GnoWallet, MsgCall, MsgSend, decodeTxMessages } from '@gnolang/gno-js-client';
import { TransactionEndpoint, type Tx } from '@gnolang/tm2-js-client';
import type { Config } from './config.js';
import type { AttemptBody } from './validate.js';

export interface PublishedInfo {
  published: boolean;
  pub?: string;
}

export interface AttemptResult {
  txHash: string;
  height?: number;
  gasUsed?: number;
  gasWanted?: number;
  /** The realm's verdict string, e.g. "valid key, refused". */
  outcome?: string;
}

/** Everything the HTTP layer needs from the chain, so tests can fake it. */
export interface Chain {
  address(): string;
  balance(): Promise<number>;
  height(): Promise<number>;
  published(addr: string): Promise<PublishedInfo>;
  attempt(body: AttemptBody, memo: string): Promise<AttemptResult>;
  /** ugnot held by any address (0 when the account does not exist yet). */
  balanceOf(addr: string): Promise<number>;
  /** Plain bank send of `ugnot` from the relayer to `to`. */
  fund(to: string, ugnot: number, memo: string): Promise<FundResult>;
}

export interface FundResult {
  txHash: string;
  height?: number;
  gasUsed?: number;
}

/** Gas declared for a bank send (a send uses far less; the fee is 1 ugnot per 1000 gas). */
export const SEND_GAS = 500_000;

export class ChainError extends Error {
  constructor(message: string, public kind: 'chain' | 'rejected' = 'chain') {
    super(message);
  }
}

/** Pull the verdict out of a gno call's return data: `("valid key, refused" string)`. */
export function parseVerdict(data: string | null | undefined): string | undefined {
  if (!data) return undefined;
  let text = data;
  try {
    const dec = Buffer.from(data, 'base64').toString('utf8');
    if (/^\(/.test(dec) || dec.includes(' string)')) text = dec;
  } catch { /* use as is */ }
  const m = /^\("((?:[^"\\]|\\.)*)" string\)/s.exec(text.trim());
  return m ? m[1].replace(/\\"/g, '"') : undefined;
}

export class GnoChain implements Chain {
  private constructor(private cfg: Config, private provider: GnoJSONRPCProvider, private wallet: GnoWallet, private addr: string) {}
  /** one in-flight tx at a time: the account sequence must advance in order */
  private queue: Promise<unknown> = Promise.resolve();
  private pubCache = new Map<string, { at: number; v: PublishedInfo }>();

  static async connect(cfg: Config): Promise<GnoChain> {
    const provider = await GnoJSONRPCProvider.create(cfg.rpc);
    const wallet = await GnoWallet.fromMnemonic(cfg.mnemonic);
    wallet.connect(provider);
    return new GnoChain(cfg, provider, wallet, await wallet.getAddress());
  }

  address() { return this.addr; }

  balance() { return this.wallet.getBalance('ugnot'); }

  async balanceOf(addr: string): Promise<number> {
    return Number(await this.provider.getBalance(addr, 'ugnot'));
  }

  fund(to: string, ugnot: number, memo: string): Promise<FundResult> {
    const run = this.queue.then(() => this.fundNow(to, ugnot, memo));
    this.queue = run.catch(() => undefined);
    return run;
  }

  private async fundNow(to: string, ugnot: number, memo: string): Promise<FundResult> {
    const tx = {
      messages: [{ type_url: '/bank.MsgSend', value: MsgSend.encode({ from_address: this.addr, to_address: to, amount: `${ugnot}ugnot` }).finish() }],
      fee: { gas_wanted: BigInt(SEND_GAS), gas_fee: `${Math.ceil((SEND_GAS / 1000) * this.cfg.gasPricePer1000)}ugnot` },
      memo,
      signatures: [],
    } as Tx;
    const signed = await this.wallet.signTransaction(tx, decodeTxMessages);
    const r = await this.wallet.sendTransaction(signed, TransactionEndpoint.BROADCAST_TX_COMMIT);
    if (r.check_tx?.ResponseBase?.Error) throw new ChainError(`check_tx failed: ${r.check_tx.ResponseBase.Log}`, 'rejected');
    if (r.deliver_tx?.ResponseBase?.Error) throw new ChainError(`the send failed: ${(r.deliver_tx.ResponseBase.Log ?? '').slice(0, 300)}`, 'rejected');
    return { txHash: r.hash, height: Number(r.height), gasUsed: Number(r.deliver_tx?.GasUsed ?? 0) };
  }

  async height() {
    const s = await this.provider.getStatus();
    return Number(s.sync_info.latest_block_height);
  }

  async published(addr: string): Promise<PublishedInfo> {
    const hit = this.pubCache.get(addr);
    if (hit && Date.now() - hit.at < 60_000) return hit.v;
    let text: string;
    try {
      text = await this.provider.evaluateExpression(this.cfg.realm, `Render("ai/account/${addr}")`);
    } catch (e) {
      throw new ChainError(`could not read the realm: ${(e as Error).message}`);
    }
    // evaluateExpression returns `("<json>" string)`; unwrap, then parse the JSON.
    const m = /^\("([\s\S]*)" string\)$/.exec(text.trim());
    let json = m ? m[1] : text;
    try {
      json = JSON.parse(`"${json}"`);
    } catch { /* already plain */ }
    let v: PublishedInfo = { published: false };
    try {
      const j = JSON.parse(json) as { account?: { published?: boolean; pub?: string } };
      if (j.account?.published && j.account.pub) v = { published: true, pub: j.account.pub };
    } catch {
      throw new ChainError('the realm returned an unreadable account view');
    }
    this.pubCache.set(addr, { at: Date.now(), v });
    return v;
  }

  private buildTx(body: AttemptBody, memo: string, gasWanted: number): Tx {
    const fee = Math.ceil((gasWanted / 1000) * this.cfg.gasPricePer1000);
    return {
      messages: [
        {
          type_url: '/vm.m_call',
          value: MsgCall.encode({
            caller: this.addr,
            send: '',
            max_deposit: '',
            pkg_path: this.cfg.realm,
            func: 'Attempt',
            args: [body.addr, body.to, BigInt(body.amount).toString(), BigInt(body.nonce).toString(), body.sig64.toLowerCase()],
          }).finish(),
        },
      ],
      fee: { gas_wanted: BigInt(gasWanted), gas_fee: `${fee}ugnot` },
      memo,
      signatures: [],
    } as Tx;
  }

  attempt(body: AttemptBody, memo: string): Promise<AttemptResult> {
    const run = this.queue.then(() => this.attemptNow(body, memo));
    this.queue = run.catch(() => undefined);
    return run;
  }

  private async attemptNow(body: AttemptBody, memo: string): Promise<AttemptResult> {
    let gas = this.cfg.gasWanted;
    if (this.cfg.simulate) {
      try {
        const probe = await this.wallet.signTransaction(this.buildTx(body, memo, 2_900_000_000), decodeTxMessages);
        const used = Number(await this.wallet.estimateGas(probe));
        if (used > 0) gas = Math.min(2_900_000_000, Math.max(used + Math.ceil(used * 0.2), 5_000_000));
      } catch (e) {
        throw new ChainError(`simulation refused the call: ${(e as Error).message}`, 'rejected');
      }
    }
    const signed = await this.wallet.signTransaction(this.buildTx(body, memo, gas), decodeTxMessages);
    const r = await this.wallet.sendTransaction(signed, TransactionEndpoint.BROADCAST_TX_COMMIT);
    const dt = r.deliver_tx;
    if (r.check_tx?.ResponseBase?.Error) throw new ChainError(`check_tx failed: ${r.check_tx.ResponseBase.Log}`, 'rejected');
    if (dt?.ResponseBase?.Error) throw new ChainError(`the realm aborted the call: ${(dt.ResponseBase.Log ?? '').slice(0, 300)}`, 'rejected');
    return {
      txHash: r.hash,
      height: Number(r.height),
      gasUsed: Number(dt?.GasUsed ?? 0),
      gasWanted: Number(dt?.GasWanted ?? gas),
      outcome: parseVerdict(dt?.ResponseBase?.Data),
    };
  }
}
