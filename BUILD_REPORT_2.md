# Build report 2: tools/rescue, relayer, web wiring

Nothing deployed (no Render, no Vercel), nothing committed or pushed. `.env` and `.relayer-home/` are gitignored.
Realms still answer "package not found" on Onyx (re-checked at the end): everything below is verified offline, against the
Go/Gno vectors, or against the live chain where possible (see "Not verified").

## 1. tools/rescue (Go, offline)
`cd tools/rescue && GOFLAGS=-mod=mod GOPROXY=off go test ./...` passes (11 tests, public BIP-39 test mnemonic only).
Mnemonic comes from stdin only; never printed (tested). Uses gno's own `hd`/`bip39`/`secp256k1` (derivation is cross-checked against `hd` on every run).
- `derive --account N --index I [--ancestor] [--json]`: address, pub33, account xpub (pub33 + chain32). Coin-level k32/c32 only with `--ancestor`, with a loud stderr warning (coin type 118 shared with Cosmos). Matches bip32proof vectors (abandon...about: g19rl4cm...3773, acct0 xpub 03e2e96c...).
- `lamport-keygen`: seed from fully hardened branch m/7919'/account'/index' (unreachable from any xpub or from the coin-level ancestor), domain-separated `sha256("coalmine/lamport/seed/v1"||k||c)`. Prints root_sha, root_kec, root32 = sha256(rootSha||rootKec). Cross-language test reproduces the p/lamport reference vector byte for byte.
- `commit` (random salt printed if omitted), `claim`, `escalate` (needs `--salt`): exact args per gno/r/BUILD_REPORT.md; `--out FILE` writes a gnokey unsigned tx JSON. `h = sha256(addr_ascii||root32||salt32||sha256(pub33||chain32))`.
- `spend --to --amount --leaf --out tx.json [--realm] [--chain-id] [--caller]`: signs `coalmine:lamport:<chain>:<realmPath>:<addr>:<to>:<amount>:<leaf>`, self-verifies with an independent Go verifier, writes a ~34 KB amino-JSON tx (same shape as `gnokey maketx call -broadcast=false`; gnokey has no args-file flag and `-args` cannot hold 34 KB on Windows). Then: `gnokey query auth/accounts/<caller>`, `gnokey sign -tx-path tx.json -chainid onyx-1 -account-number N -account-sequence S -remote <rpc> <key>`, `gnokey broadcast -remote <rpc> tx.json` (printed on stderr). Leaf is burned once signed.
- `attempt --addr --to --amount --nonce --priv HEX`: signs the withdraw message with the raw published key (checks key matches addr); prints sig64, args, and the relayer JSON body.

## 2. relayer/ (Node 20 + TypeScript)
`cd relayer && npm test` (13 tests, fake chain). `npm run build`, `npm start`. Deploy notes: `relayer/README.md`.
- `GET /health`, `GET /status`, `POST /attempt {addr,to,amount,nonce,sig64,thief?}`.
- Validates shape (zod strict), checks the target is a published account via `Render("ai/account/<addr>")` and verifies the ECDSA signature locally (noble) before spending gas. Per-IP and global per-minute limits, balance floor, 10-minute dedupe, CORS allow-list, gas capped at 2.9G (default 2.5G; simulates first and sets gas_wanted = used x 1.2). Refuses `gnoland-1`.
- Signing/broadcast with `@gnolang/tm2-js-client` + `@gnolang/gno-js-client`. Verified live on Onyx: wallet from mnemonic equals the gnokey address, self-send committed (`broadcast_tx_commit`), signed MsgCall reaches the VM in `.app/simulate`.
- Key: new throwaway key `relayer` in `.relayer-home` (gnokey), address `g179ux0jenetunl6swee0qzd3mkkwt2f6rtwx837`. Mnemonic never printed; stored in `.env` as `RELAYER_ADDRESS`, `RELAYER_MNEMONIC`, `RELAYER_KEY_PASSWORD` (gnokey keystore password, only for `.relayer-home`). Funded with 30 GNOT from tavern-test (height 1865444); about 29.9 GNOT now.
- Shared-address caveat: Attempt records the CALLER, so every relayed attempt shows the relayer address. The browser's derived thief address is echoed in the response and written to the tx memo (`coalmine relay thief=g1...`); every response carries a `note` saying so and /try shows it. Adena users call Attempt directly (new button on /try) and appear under their own address. Realm code untouched.
- Cost: Onyx charges the declared fee (1 ugnot per 1000 gas), so one Attempt costs about 1.5 to 1.8 GNOT: roughly 15 relayed attempts on 30 GNOT. Top up when needed.

## 3. web wiring
`cd web && npm run build && npm run test`: build OK, 51 tests pass (6 files).
- `chain/calls.ts`: exact signatures (Deposit, Request, Settle, Commit, Claim, Escalate, Attempt), plain hex args, int64 decimals, gas per call from the measured table. SpendLamport intentionally CLI-only.
- `chain/parse.ts`, `queries.ts`: parse exact Render formats (`ai` JSON, `ai/account/<a>` JSON, `thieves` and `rescues` markdown tables, canary `ai`), markdown fallbacks use the exact label text; unreadable fields stay undefined ("not in render"). Lists returned oldest first. New `useCanary`, `readDrillKey` (ai, then markdown overview -> account page).
- `chain/relayer.ts` + `/try`: posts `{addr,to,amount,nonce,sig64,thief}` to `VITE_RELAYER_URL`, shows relayer address, thief-in-memo and the shared-address notice, plus "Submit from my wallet" via Adena.
- Overview tab shows pending GNOT, backed yes/NO, W/N/D2; Rescues table shows proof kind, commit block, voided; Hall of Thieves "Tx" column became "Target" because the realm render has no tx hashes. Landing proof wall no longer claims live hashes (only the committed `proofs.json`).
- Tests: parse fixtures follow render.gno byte for byte; calls and relayer client tests added.

## Not verified (needs the realms live)
- Any call against the real realms: Attempt end to end via the relayer, `evaluateExpression('Render("ai/account/...")')` unwrap in `GnoChain.published` (written for the `("..." string)` return format, untested on chain), `parseVerdict` against real call data, simulate-based gas, real gas numbers (GAS constants are test-derived).
- `rescue claim/escalate/spend` txs were not broadcast; sign/broadcast hints are for gnokey v1.8.1-rc.1 flags as printed by `gnokey sign --help`.
- Adena DoContract payload, Render of live pages, 390px mobile layout of the new /try controls.
- When realms land: `cd relayer && set -a; . ../.env; set +a; npm run probe`, then one `tools/rescue attempt ... --json` body into `curl /attempt`.
