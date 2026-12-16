import { GnoJSONRPCProvider, GnoWallet, MsgSend, decodeTxMessages } from '@gnolang/gno-js-client';
import { TransactionEndpoint, type Tx } from '@gnolang/tm2-js-client';
import type { Config } from './config.js';

/** Everything the HTTP layer needs from the chain, so tests can fake it. */
export interface Chain {
  address(): string;
  balance(): Promise<number>;
  height(): Promise<number>;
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
export const SEND_GAS = 2_000_000;

export class ChainError extends Error {
  constructor(message: string, public kind: 'chain' | 'rejected' = 'chain') {
    super(message);
  }
}

export class GnoChain implements Chain {
  private constructor(private cfg: Config, private provider: GnoJSONRPCProvider, private wallet: GnoWallet, private addr: string) {}
  /** one in-flight tx at a time: the account sequence must advance in order */
  private queue: Promise<unknown> = Promise.resolve();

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
}
