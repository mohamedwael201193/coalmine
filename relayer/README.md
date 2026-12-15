# Coalmine relayer

Small Node 20 + TypeScript service that lets a browser with no wallet submit a `coaldrill.Attempt` (the drill realm) on Onyx (testnet). It validates the request, checks the signature locally against the key the realm publishes, and only then pays gas for the transaction. Testnet only: it refuses to start with `RELAYER_CHAIN_ID=gnoland-1`.

Tx building and signing use the official `@gnolang/tm2-js-client` and `@gnolang/gno-js-client`. Verified against Onyx: a self-send committed (signing and `broadcast_tx_commit`), and a signed MsgCall reaches the VM in `.app/simulate`. Not yet exercised end to end: the realms are waiting for the testnet package-approval bot. Once `coaldrill` answers, run `npm run probe -- --attempt` (see below).

## Endpoints

| | |
|---|---|
| `GET /health` | `{ok:true}` |
| `GET /status` | relayer address, balance (ugnot), chain height, counters, limits |
| `POST /attempt` | body `{addr, to, amount, nonce, sig64, thief?}` (all strings; `amount` ugnot) |

`/attempt` success: `{ok:true, txHash, height, outcome, gasUsed, relayer, thief, note}`. `outcome` is the verdict the realm returned (`valid key, refused` for a published key). Errors: `{ok:false, error}` with 400 (shape), 422 (account not published, signature does not verify, realm aborted), 429 (rate limit, `Retry-After`), 502 (chain), 503 (relayer out of GNOT).

Not spent on: malformed bodies, unpublished accounts (checked with `Render("ai/account/<addr>")`), signatures that do not verify against the published key, repeated identical requests (answered from a 10 minute memory).

### Shared address, stated plainly
`Attempt` records the transaction CALLER as the thief. Relayed attempts therefore all appear on chain under the relayer address. The browser's own derived thief address is only echoed in the response (`thief`) and written to the tx memo (`coalmine relay thief=g1...`). Every response carries a `note` saying this; the UI must show it. Wallet users (Adena) call `Attempt` themselves and appear under their own address. The deployed realm was not changed.

## Environment variables

| Name | Default | Meaning |
|---|---|---|
| `RELAYER_MNEMONIC` | required | BIP-39 mnemonic of the throwaway relayer key (Onyx only, never fund on mainnet) |
| `RELAYER_RPC` | `https://rpc.onyx.testnets.gno.land:443` | RPC endpoint |
| `RELAYER_CHAIN_ID` | `onyx-1` | also signed into the withdraw message; `gnoland-1` is refused |
| `RELAYER_REALM` | `gno.land/r/g1ae4tram78uupm0zteed05hdq88f49sg52t5a26/coaldrill` | realm to call |
| `RELAYER_GAS_WANTED` | `2500000000` | gas limit when simulation is off or fails to give a number; hard cap 2,900,000,000 |
| `RELAYER_SIMULATE` | `1` | simulate first, then set gas_wanted = used * 1.2 (cap 2.9G); `0` uses `RELAYER_GAS_WANTED` |
| `RELAYER_GAS_PRICE_PER_1000` | `1` | ugnot per 1000 gas (Onyx minimum is 1) |
| `RELAYER_IP_PER_MIN` | `3` | attempts per client IP per minute |
| `RELAYER_GLOBAL_PER_MIN` | `10` | attempts per minute, all clients |
| `RELAYER_TRUST_HOPS` | `2` | proxies in front of the app; client IP = that many entries from the right of `X-Forwarded-For` (Render: leave at 2, check `/status` behaviour after deploy) |
| `RELAYER_ALLOWED_ORIGINS` | `*` | comma list of allowed CORS origins; set to the Vercel URL |
| `RELAYER_MIN_BALANCE_UGNOT` | `3000000` | below this the relayer answers 503 |
| `PORT` | `8787` | Render injects `PORT` |

Cost note: Onyx charges the declared fee (`gas_wanted / 1000 * price`), so an `Attempt` of about 1.5 billion gas costs about 1.5 to 1.8 GNOT. The relayer key currently holds 30 GNOT, so roughly 15 attempts. Top up from the deployer when needed: `gnokey maketx send -send 30000000ugnot -to <RELAYER_ADDRESS> ... tavern-test`.

## Render.com

- Runtime: Node (>= 20), root directory `relayer`
- Build command: `npm ci && npm run build`
- Start command: `npm start`
- Health check path: `/health`
- Set `RELAYER_MNEMONIC` (secret, from the local `.env`), `RELAYER_ALLOWED_ORIGINS` (the Vercel origin), leave the rest default. Then set `VITE_RELAYER_URL=https://<service>.onrender.com` in the web build.
- Free instances sleep; the first request after idle is slow. `/health` can be pinged by an uptime monitor.

## Local

```
cd relayer
npm install
npm test                         # 13 tests, fake chain, no network
npm run build
set -a; . ../.env; set +a        # RELAYER_* from the gitignored root .env
npm run dev
```

After `coaldrill` is live and publishes a key, sign an attempt with `tools/rescue attempt ... --json` (prints the `relayer_body`), then `curl -X POST localhost:8787/attempt -H 'content-type: application/json' -d '<relayer_body>'`. `npm run probe` prints relayer balance and whether the realm answers; `npm run probe -- --attempt` (with `PROBE_TO/AMOUNT/NONCE/SIG`) sends one real attempt.
