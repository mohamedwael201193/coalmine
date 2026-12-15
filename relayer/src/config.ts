export const MAX_GAS = 2_900_000_000;

export interface Config {
  port: number;
  rpc: string;
  chainId: string;
  realm: string;
  mnemonic: string;
  gasWanted: number;
  simulate: boolean;
  /** ugnot per 1000 gas. Onyx minimum is 1. */
  gasPricePer1000: number;
  ipPerMin: number;
  globalPerMin: number;
  trustHops: number;
  allowedOrigins: string[];
  minBalanceUgnot: number;
  /** POST /fund: ugnot sent to each new practice account. */
  fundUgnot: number;
  fundIpPerHour: number;
  fundPerDay: number;
}

/** What one full practice run needs (measured on Onyx, see notes in relayer/README.md). */
export const DEFAULT_FUND_UGNOT = 2_000_000;
export const MAX_FUND_UGNOT = 50_000_000;

const DEFAULT_OWNER = 'g1ae4tram78uupm0zteed05hdq88f49sg52t5a26';

function int(env: Record<string, string | undefined>, k: string, d: number): number {
  const v = env[k];
  if (v === undefined || v === '') return d;
  const n = Number(v);
  if (!Number.isFinite(n) || n < 0) throw new Error(`${k} must be a non-negative number`);
  return Math.floor(n);
}

/** Reads RELAYER_* env vars. Throws on a missing mnemonic or an unsafe gas setting. */
export function loadConfig(env: Record<string, string | undefined> = process.env): Config {
  const mnemonic = (env.RELAYER_MNEMONIC ?? '').trim().replace(/^"|"$/g, '');
  if (!mnemonic) throw new Error('RELAYER_MNEMONIC is required (throwaway testnet key only)');
  const gasWanted = int(env, 'RELAYER_GAS_WANTED', 2_500_000_000);
  if (gasWanted <= 0 || gasWanted > MAX_GAS) throw new Error(`RELAYER_GAS_WANTED must be 1..${MAX_GAS}`);
  const fund = int(env, 'RELAYER_FUND_UGNOT', DEFAULT_FUND_UGNOT);
  if (fund <= 0 || fund > MAX_FUND_UGNOT) throw new Error(`RELAYER_FUND_UGNOT must be 1..${MAX_FUND_UGNOT}`);
  const chainId = env.RELAYER_CHAIN_ID || 'onyx-1';
  if (chainId === 'gnoland-1') throw new Error('refusing to run against mainnet (gnoland-1): this relayer is testnet only');
  return {
    port: int(env, 'PORT', 8787),
    rpc: env.RELAYER_RPC || 'https://rpc.onyx.testnets.gno.land:443',
    chainId,
    realm: env.RELAYER_REALM || `gno.land/r/${DEFAULT_OWNER}/coaldrill3`,
    mnemonic,
    gasWanted,
    simulate: (env.RELAYER_SIMULATE ?? '1') !== '0',
    gasPricePer1000: Math.max(1, int(env, 'RELAYER_GAS_PRICE_PER_1000', 1)),
    ipPerMin: int(env, 'RELAYER_IP_PER_MIN', 3),
    globalPerMin: int(env, 'RELAYER_GLOBAL_PER_MIN', 10),
    trustHops: Math.max(1, int(env, 'RELAYER_TRUST_HOPS', 2)),
    allowedOrigins: (env.RELAYER_ALLOWED_ORIGINS ?? '*').split(',').map((s) => s.trim()).filter(Boolean),
    minBalanceUgnot: int(env, 'RELAYER_MIN_BALANCE_UGNOT', 3_000_000),
    fundUgnot: int(env, 'RELAYER_FUND_UGNOT', DEFAULT_FUND_UGNOT),
    fundIpPerHour: int(env, 'RELAYER_FUND_IP_PER_HOUR', 3),
    fundPerDay: int(env, 'RELAYER_FUND_PER_DAY', 60),
  };
}
