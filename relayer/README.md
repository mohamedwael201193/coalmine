# Coalmine relayer

Small Node 20 + TypeScript service with one job: give a browser tab a few test GNOT so the site's `/practice` run can work without a wallet. Testnet only: it refuses to start with `RELAYER_CHAIN_ID=gnoland-1`. (The v3 `/attempt` endpoint and the drill vault are gone.)

## Endpoints

| | |
|---|---|
| `GET /health` | `{ok:true}` |
| `GET /status` | relayer address, balance (ugnot), chain height, counters, the `fund` block |
| `POST /fund` | body `{addr}`: sends `RELAYER_FUND_UGNOT` test GNOT to one brand-new address |

`/fund` success: `{ok:true, txHash, height, amountUgnot, relayer, note}`. Refusals are `{ok:false, error}`: 400 (bad body or bad bech32 checksum), 409 (the address already holds GNOT), 429 (per-IP hourly or daily cap; `Retry-After`), 503 (balance too low), 502 (chain error; the rate-limit slot is given back). One grant per address: asking again returns the first answer with `repeated:true`. `GET /status` has `fund.remainingByBalance`, the grants the balance can still pay.

## Grant size

The default grant is 2.5 GNOT (`RELAYER_FUND_UGNOT`). It is sized for the dearer practice scenario (the thief seals first: Commit and SealWithXpub, 527M gas each way plus the storage deposits of two seals). It is a placeholder until the full run is measured on a live v4 chain: see `notes/WEB4.md`. The run sends the leftover back at the end.

## Environment variables

| Name | Default | Meaning |
|---|---|---|
| `RELAYER_MNEMONIC` | required | BIP-39 mnemonic of the throwaway relayer key (test network only) |
| `RELAYER_RPC` | `https://rpc.onyx.testnets.gno.land:443` | RPC endpoint |
| `RELAYER_CHAIN_ID` | `onyx-1` | `gnoland-1` is refused |
| `RELAYER_GAS_PRICE_PER_1000` | `1` | ugnot per 1000 gas |
| `RELAYER_TRUST_HOPS` | `2` | proxies in front of the app; client IP = that many entries from the right of `X-Forwarded-For` |
| `RELAYER_ALLOWED_ORIGINS` | `*` | comma list of allowed CORS origins; set to the site's origin |
| `RELAYER_MIN_BALANCE_UGNOT` | `3000000` | after a grant the relayer must still hold this |
| `RELAYER_FUND_UGNOT` | `2500000` | ugnot sent by `/fund` (1 to 50,000,000) |
| `RELAYER_FUND_IP_PER_HOUR` | `3` | grants per client IP per hour |
| `RELAYER_FUND_PER_DAY` | `60` | grants per day, all clients |
| `PORT` | `8787` | Render injects `PORT` |

## Local

```
cd relayer
npm install
npm test
npm run build
npm run dev      # reads RELAYER_* from the environment
```
