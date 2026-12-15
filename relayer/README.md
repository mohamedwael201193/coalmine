# Coalmine relayer

Small Node 20 + TypeScript service that lets a browser with no wallet submit a `coaldrill3.Attempt` (the drill realm) on Onyx (testnet). It validates the request, checks the signature locally against the key the realm publishes, and only then pays gas for the transaction. Testnet only: it refuses to start with `RELAYER_CHAIN_ID=gnoland-1`.

Tx building and signing use the official `@gnolang/tm2-js-client` and `@gnolang/gno-js-client`. The web app's `/try` page turns relaying on only when `/status` reports the coaldrill3 realm, so a relayer still pointed at an older drill is never used.

## Endpoints

| | |
|---|---|
| `GET /health` | `{ok:true}` |
| `GET /status` | relayer address, balance (ugnot), chain height, counters, limits |
| `POST /attempt` | body `{addr, to, amount, nonce, sig64, thief?}` (all strings; `amount` ugnot) |
| `POST /fund` | body `{addr}`: sends `RELAYER_FUND_UGNOT` test GNOT to one brand-new address (used by the site's `/practice` page) |

`/attempt` success: `{ok:true, txHash, height, outcome, gasUsed, relayer, thief, note}`. `outcome` is the verdict the realm returned (`valid key, refused` for a published key). Errors: `{ok:false, error}` with 400 (shape), 422 (account not published, signature does not verify, realm aborted), 429 (rate limit, `Retry-After`), 502 (chain), 503 (relayer out of GNOT).

Not spent on: malformed bodies, unpublished accounts (checked with `Render("ai/account/<addr>")`), signatures that do not verify against the published key, repeated identical requests (answered from a 10 minute memory).

### POST /fund
Gives a browser tab a throwaway account to practise with. `{ok:true, txHash, height, amountUgnot, relayer, note}` on success. Refusals are `{ok:false, error}`: 400 (bad body or an address whose bech32 checksum is wrong), 409 (the address already holds GNOT), 429 (more than `RELAYER_FUND_IP_PER_HOUR` per client IP per hour, or `RELAYER_FUND_PER_DAY` grants today for everyone; `Retry-After` is set), 503 (balance too low: after the grant the relayer must still hold `RELAYER_MIN_BALANCE_UGNOT`; the message says so), 502 (chain error; the rate-limit slot is given back). One grant per address: asking again returns the first answer with `repeated:true` and sends nothing. Testnet only (the process refuses to start on gnoland-1). `GET /status` has a `fund` block: `amountUgnot`, `perIpPerHour`, `perDay`, `grantedTotal`, `remainingToday`, `remainingByBalance` (grants the balance can still pay).

Measured on Onyx (see the site's /practice page): one full run costs about 3.03 GNOT (fees 0.96, the rest is storage deposits kept by the realms; about 0.17 GNOT comes back at the end), so the default grant is 3.2 GNOT.

### Shared address, stated plainly
`Attempt` records the transaction CALLER as the thief. Relayed attempts therefore all appear on chain under the relayer address. The browser's own derived thief address is only echoed in the response (`thief`) and written to the tx memo (`coalmine relay thief=g1...`). Every response carries a `note` saying this; the UI must show it. Wallet users (Adena) call `Attempt` themselves and appear under their own address. The deployed realm was not changed.

## Environment variables

| Name | Default | Meaning |
|---|---|---|
| `RELAYER_MNEMONIC` | required | BIP-39 mnemonic of the throwaway relayer key (Onyx only, never fund on mainnet) |
| `RELAYER_RPC` | `https://rpc.onyx.testnets.gno.land:443` | RPC endpoint |
| `RELAYER_CHAIN_ID` | `onyx-1` | also signed into the withdraw message; `gnoland-1` is refused |
| `RELAYER_REALM` | `gno.land/r/g1ae4tram78uupm0zteed05hdq88f49sg52t5a26/coaldrill3` | realm to call |
| `RELAYER_GAS_WANTED` | `2500000000` | gas limit when simulation is off or fails to give a number; hard cap 2,900,000,000 |
| `RELAYER_SIMULATE` | `1` | simulate first, then set gas_wanted = used * 1.2 (cap 2.9G); `0` uses `RELAYER_GAS_WANTED` |
| `RELAYER_GAS_PRICE_PER_1000` | `1` | ugnot per 1000 gas (Onyx minimum is 1) |
| `RELAYER_IP_PER_MIN` | `3` | attempts per client IP per minute |
| `RELAYER_GLOBAL_PER_MIN` | `10` | attempts per minute, all clients |
| `RELAYER_TRUST_HOPS` | `2` | proxies in front of the app; client IP = that many entries from the right of `X-Forwarded-For` (Render: leave at 2, check `/status` behaviour after deploy) |
| `RELAYER_ALLOWED_ORIGINS` | `*` | comma list of allowed CORS origins; set to the Vercel URL |
| `RELAYER_MIN_BALANCE_UGNOT` | `3000000` | below this the relayer answers 503 |
| `RELAYER_FUND_UGNOT` | `3200000` | ugnot sent by `/fund` (1 to 50,000,000) |
| `RELAYER_FUND_IP_PER_HOUR` | `3` | grants per client IP per hour |
| `RELAYER_FUND_PER_DAY` | `60` | grants per day, all clients |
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
npm test                         # 22 tests, fake chain, no network
npm run build
set -a; . ../.env; set +a        # RELAYER_* from the gitignored root .env
npm run dev
```

With `coaldrill3` publishing a drill key, sign an attempt with `tools/rescue attempt ... --json` (prints the `relayer_body`), then `curl -X POST localhost:8787/attempt -H 'content-type: application/json' -d '<relayer_body>'`. `npm run probe` prints relayer balance and whether the realm answers; `npm run probe -- --attempt` (with `PROBE_TO/AMOUNT/NONCE/SIG`) sends one real attempt.
