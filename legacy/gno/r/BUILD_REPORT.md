# Build report: p/coalcore, r/coalcanary, r/coalmine, r/coaldrill

Toolchain: `D:\route\gnotools\bin\gno.exe` v1.8.1-rc.1. Deployed v2 to Onyx 2026-12-15 (see gno/DEPLOY_V2.md).
Tests use the REAL `p/bip32proof` and `p/lamport` (no test doubles). Only public test mnemonics (`abandon … about` = owner, `zoo … wrong` = attacker) and throwaway keys appear in test vectors.

Run: `cd gno/p/coalcore && gno test -v .` (~22 s), same in `gno/r/coalcanary`, `gno/r/coalmine`, `gno/r/coaldrill` (2-5 s each).
Regenerate vectors: `cd tools/vaultgen && GOFLAGS=-mod=mod GOPROXY=off go run .` (writes `vectors_test.gno` into all four packages).

Deploy order: `p/bip32proof`, `p/lamport`, `p/coalcore`, `r/coalcanary`, `r/coalmine` (imports coalcanary), `r/coaldrill`.
Imports from chain: `gno.land/p/nt/avl/v0` (checked present on onyx-1 and gnoland-1 via `vm/qfile`).

## Files
- `gno/p/coalcore/`: `coalcore.gno` (state machine), `types.gno` (state + value views), `lamport_glue.gno` (dual-root proof check), `render.gno` (Markdown + JSON for both vaults), `helpers_test.gno` (test-only Lamport **signer**; verification is the real package), `coalcore_test.gno`, `vectors_test.gno` (generated), `gnomod.toml`
- `gno/r/coalcanary/`: `coalcanary.gno`, `coalcanary_test.gno`, `vectors_test.gno`, `gnomod.toml`
- `gno/r/coalmine/`: `coalmine.gno`, `helpers_test.gno`, `coalmine_test.gno`, `vectors_test.gno`, `gnomod.toml`
- `gno/r/coaldrill/`: `coaldrill.gno` (same code as coalmine.gno, diff = no canary, `Publish`, trip at deploy, DRILL banner), tests, `gnomod.toml`
- `tools/vaultgen/` (Go, gno-src via replace): test-vector generator (keys, xpubs, ECDSA Attempt signatures, canary NUMS point), cross-checked against gno `hd`.

## Wire formats (frontend / relayer / CLI must match byte for byte)
- **Lamport root bound by Claim/Escalate**: `root32 = sha256(rootSha32 || rootKec32)` (the dual-root pair from `p/lamport`).
- **Commit**: `h = sha256(addr_ascii || root32 || salt32 || digest32)`, `addr_ascii` = the `g1…` bech32 string bytes, `digest32 = sha256(pub33 || chain32)` of the ACCOUNT-level xpub m/44'/118'/a'. Escalate uses the same digest computed from `AccountXpubFromAncestor(k, c, a)`. Submit as 64 hex chars.
- **Attempt** (SPEC): ECDSA r||s (128 hex) by the published key over `sha256("coalmine:withdraw:"+chainID+":"+addr+":"+to+":"+amount+":"+nonce)` (decimal ints). tm2 `PrivKey.Sign(msg)` produces exactly this.
- **Lamport spend message**: `"coalmine:lamport:"+chainID+":"+realmPath+":"+addr+":"+to+":"+amount+":"+leaf` (realm path = `gno.land/r/g1ae4…/vault` or `…/coaldrill`, so a spend cannot replay across instances). `p/lamport` signs `keccak256(sha256(msg))`.
- All binary args are hex strings (optional `0x`). Integer args are `int64` (index/account must be < 2^31; leaf 0..63).

## Exported realm functions
`gno.land/r/g1ae4tram78uupm0zteed05hdq88f49sg52t5a26/coalmine` (PRODUCTION) and `…/coaldrill` (DRILL) share:
```go
func Deposit(cur realm)                                   // payable ugnot, direct MsgCall only, master key only
func DepositTo(cur realm, to address)                     // payable gift to another account; same rules
func Request(cur realm, to address, amount int64) int64   // returns outflow id; settle from height+W
func Settle(cur realm, id int64) string                   // anyone; "paid" or "void: <reason>"
func Commit(cur realm, hHex string) int64                 // anyone; returns first-seen height of h
func Claim(cur realm, addr address, pubHex, chainHex string, index int64, rootHex, saltHex string)
func Escalate(cur realm, addr address, kHex, cHex string, account, index int64, rootHex, saltHex string)
func SpendLamport(cur realm, addr, to address, amount, leaf int64,
	sigHex, otherHex, pathShaHex, pathKecHex, rootShaHex, rootKecHex string) // anyone may relay
func Attempt(cur realm, addr, to address, amount, nonce int64, sigHex string) string // verdict; never aborts on bad input
func TripHeight() int64
func Tripped() bool
func BalanceOf(addr address) int64                        // free balance (excludes pending)
func Render(path string) string
```
vault only: `func Sync(cur realm) int64` (records canary trip; every write also does it).
coaldrill only: `func Publish(cur realm, addr address, pubHex, privHex string)` (deployer `g1ae4tram…` only, master key; pub must derive addr; priv is display-only).

`gno.land/r/g1ae4tram78uupm0zteed05hdq88f49sg52t5a26/coalcanary`:
```go
func Fund(cur realm)            // payable ugnot, direct MsgCall; refused after Sing
func Sing(cur realm)            // only from S1's address; sets TripHeight, pays escrow to caller
func TripHeight() int64         // 0 until sung; never panics
func Demonstrated() bool
func Escrow() int64
func S1() (int, string, address) // ctr, pub33 hex, address
func VerifyRecipe() bool        // re-runs the NUMS derivation on chain
func Render(path string) string // "" and "ai"
```
S1 (computed on chain in `init`, matches Go reference): ctr 0, pub `02d083f80395ede02c56b05f5e7acadf6b84d906d2b37125b9a31a9b041434367e`, address `g1ex3fp2eh973e2j3dxmlt39e6fs8tu44zmtmade`. Recipe: first ctr with `x = sha256("coalmine/canary/S1/"+decimal(ctr)) < p` and `02||x` on the curve (checked by `bip32proof.AddressFromPub`, which decompresses).

Events (`chain.Emit`): `Deposit{to,amount[,from]}`, `Request{id,from,to,amount,settle_height}`, `Settle{id,to,amount}`, `Void{id,reason}`, `Commit{h,height}`, `Bind{addr,kind,root,final_height}`, `LamportSpend{addr,to,amount,leaf}`, `Attempt{seq,caller,target,verdict}`, `Publish{addr,pub}`, `CanaryFund{from,amount}`, `CanarySang{height,paid}`.

## State-machine rules as implemented (coalcore)
- Params: W = 1200 on `gnoland-1`, 30 elsewhere (chosen in `init` by chain id); N = 5; D2 = 20; MaxPending = 8.
- Request reserves funds (balance -> pending). Refused for session keys, bound accounts, tripped vault, > 8 pending.
- Settle: account bound or vault tripped => void (funds back to balance), else pays at height >= req+W. A trip voids ALL unsettled requests, matured or not (SPEC text; Judge H5b's "matured before trip stays settleable" NOT adopted).
- Claim (xpub): needs commit with `commitHeight + N <= now` (strictly older). Pre-trip: caller == addr and not a session (two-factor). Post-trip: anyone.
- Escalate (ancestor): allowed while unbound or provisional; no caller restriction (the proof is the deed). Beats any xpub binding regardless of commit order; xpub never replaces an ancestor binding.
- Competing reveals inside D2: strictly earlier commit wins; ties keep the existing; same root refused. Each (re)binding restarts D2 at its own height and voids all pending requests.
- Final after `bindHeight + D2`: no Claim/Escalate accepted.
- SpendLamport: only FINAL bindings, unused leaf, balance >= amount, proof roots hash to the bound root. Pays immediately. Failed attempts do not burn the leaf.
- Attempt: records caller/height/target/amount/nonce/verdict/msg hash; verdicts `valid key, refused` / `bad signature` / `malformed input` / `not a published account` / `verifier error` (ECDSA wrapped in recover). Never moves or reserves coins.
- Realm asserts after every write: `bank(ugnot) >= Σ free balances + Σ pending`, else the tx aborts. `CheckInvariants()` also checks deposited == balances + pending + paid.
- The `*Vault` is never exported or returned (p/ methods on a foreign receiver would borrow its storage realm); all views are value copies (tested).

## Render paths (both vaults)
`""` overview (trip, bank vs owed, backed yes/NO, params, published keys, recent outflows, `<gno-form exec="Settle">`, `<gno-form exec="Commit">`, `$help` link) · `account/<addr>` (published private key + `<gno-form exec="Attempt">` for drill accounts) · `outflow/<id>` · `commit/<hex>` · `thieves` · `rescues` · `ai` (JSON overview incl. formats) · `ai/account/<addr>` (JSON). Numbers labelled LIVE / RECORDED. DRILL banner on every drill page. Canary: `""`, `ai`.

## Tests: all PASS, 0 FAIL
- coalcore (22): config, deposit/request/settle, request rules + pending cap, trip voids all unsettled, trip one-way, commit rules, pre-trip two-factor + session refusal + void, aged commit + malformed inputs, foreign/wrong-account/wrong-index xpub, post-trip anyone, earliest-commit-wins + ties + no comeback, failed-reveal replay overridden (Judge H4), escalation beats xpub, ancestor vs ancestor + wrong seed + k=0 + hardened index, D2 finality, Lamport spend (provisional refused, reuse, amount/dest/chain/leaf/root tampering, failed attempts don't burn leaves, balance), publish, Attempt never panics/never pays (8 inputs incl. valid key), views are copies, 400-step random walk with invariants, escalate as first claim, render/JSON smoke.
- canary (2): NUMS point equals Go reference, Fund/Sing (wrong caller refused, payout, double sing, fund after sing).
- vault (19): full flow incl. "seed outranks key" on PRODUCTION without trip (thief Request voided by owner Claim), escalation, Lamport payout to a fresh address via a relayer, canary trip voids pending + blocks Request, post-trip relayer claim, render paths.
- coaldrill (12): tripped at deploy, Publish owner-only, curve key cannot Request, valid-key Attempt refused, wrong-key/malformed, attacker xpub claim overridden by ancestor escalation, provisional spend refused, wrong-instance signature refused, bounty paid to fresh address.

## Gas (`gno test` GAS line of a test doing one call; excludes package load and storage deposit)
| Call | Gas |
|---|---|
| Deposit | 1.1M |
| Request | 1.5M |
| Commit | 1.7M |
| Settle (pays) | 1.1M |
| Claim (xpub) | 527M (v1: 414M) |
| Escalate (ancestor) | 774M (v1: 612M) |
| SpendLamport (incl. hex decode of ~34 KB args) | 268M |
| Attempt, published key, valid sig | 1,480M (v1: 1,424M); Onyx tx 1,495.7M |
| Attempt, wrong key | 1,475M (v1: 1,410M) |
| Attempt, unpublished target | 1.2M |
| Render("") / Render("ai") | 17.5M / 35.8M |
| canary init (NUMS derive) + Render | ~10M |

## Known limits / deviations (read before building on this)
1. **Deviations from SPEC text**: root32 is `sha256(rootSha||rootKec)`; SpendLamport requires a FINAL binding (instead of Judge's "Lamport via Request/Settle with W > D"); the Lamport message includes the realm path; Escalate may also be the first claim and has no caller restriction; Request is refused once tripped; integer args are int64.
2. Binding is per address, not keyed on the coin fingerprint (Judge H4 bullet 1 not done): sibling accounts must each be claimed.
3. D2 = 20 blocks (~70 s) is the owner's whole window to override a hostile provisional binding. A watcher is needed in practice.
4. Pre-trip, an xpub holder who ALSO has the curve key can bind; only an ancestor escalation within D2 beats it.
5. `isSession == true` paths (Deposit, Request, pre-trip Claim, Publish) are coded but not exercised: the test harness cannot set a session. `GetSessionInfo` presence on gnoland-1 not verified (Judge H10).
6. Attempt with a published key costs ~1.48G (about 50% of a 3G block; 1,495.7M measured on Onyx); no rate limit; Hall of Thieves storage grows with use (paid by callers). Render shows the last 50.
7. SpendLamport args are ~34 KB of hex: over the Windows 32K command-line limit for `gnokey maketx call`; use RPC/JS or a file-based path.
8. Drill `Publish` trusts the deployer that `privHex` matches `pubHex` (display only, not checked on chain).
9. Deposits must be a direct MsgCall (`maketx run` refused, per the atomicswap OriginSend pattern). Native wallet GNOT is not protected; only realm-held funds.
10. Test harness quirks (test-only): every Test* gets a fresh mock bank/height, so `begin()/end()` carry the realm's bank and height between tests; `testing.SkipHeights` blanks the chain id; `cross()` needs the test's own `cur`; gno test reports type errors in realm test files as an opaque "nil pointer dereference". In the canary/vault tests, S1's `Sing` is impersonated with `testing.SetRealm` (on chain it needs the S1 private key).
11. Windows-only tooling issue: `gno test` tries to download `gno.land\p\nt\avl\v0` with backslashes. Worked around by copying `examples/gno.land/p/nt/avl/v0` into `%APPDATA%\gno\pkg\mod` and adding the marker file `.markers/g1jfxqq87h65f9v2datxz9zs5hphh3z303xsy9fn`. On-chain code is unaffected.
12. Gas excludes package load/storage. Deploy storage (local chain): bip32proof 96.8 KB, coalcore 28.9 KB, coalcanary 17.2 KB, coalmine 31.0 KB, coaldrill 31.5 KB (gno/DEPLOY_V2.md).
