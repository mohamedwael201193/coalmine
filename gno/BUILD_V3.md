# Coalmine v3 build: coalqrc (seed-anchored Quantum Recovery Commit) + vault v3

Status: source and tests done, NOT deployed, NOT committed. v2 dirs (`p/coalcore`, `r/coalmine`, `r/coaldrill`, `r/coalcanary`) are untouched (they are live). `p/lamport` and `p/bip32proof` are unchanged and are imported from their existing paths.

Namespace `A = g1ae4tram78uupm0zteed05hdq88f49sg52t5a26`. Toolchain: `D:\route\gnotools\bin\gno.exe` (`develop`, based on v1.8.1). Mainnet runs v1.9.0 and Onyx v1.9.0-rc.2: gas below is approximate (VM fixes change costs), re-measure on Onyx.

## 1. Idea in one paragraph

The Gno laws want every account to register a Quantum Recovery Commit: two Merkle roots of >= 64 Lamport keys, one SHA-256, one Keccak-256 (LAWS lines 98-104). `coalqrc` is that registry. Its edge: the seal is anchored to the SEED, not to the possibly leaked key. To seal you need a BIP-32 xpub proof (or a hardened ancestor proof), and an xpub seal must be sent by the account itself (key + xpub). A thief with only the leaked key has no xpub: it cannot register first (tests: `TestThiefWithKeyOnlyCannotSeal` in `p/qrc` and `r/coalqrc`, `TestRescueCommit` in `coaldrill3`). Any realm consumes a seal with one line, `coalqrc.Authorize(cross(cur), ...)`. The Coalmine vault v3 is such a consumer; `coaltipjar` is the 90-line proof.

## 2. Paths and layout

| Package | Path | Dir | Role |
|---|---|---|---|
| lamport | `gno.land/p/A/lamport` | `legacy/gno/p/lamport` | exists, unchanged |
| bip32proof | `gno.land/p/A/bip32proof` | `gno/p/bip32proof` | exists, unchanged |
| qrc | `gno.land/p/A/qrc` | `legacy/gno/p/qrc` | NEW. Shared seal logic: Commit, Seal (xpub), Escalate (ancestor), priority, D2 finality, Authorize (verify + burn leaf), per-chain `ChainParams` |
| coalcore3 | `gno.land/p/A/coalcore3` | `legacy/gno/p/coalcore3` | NEW. Vault state machine without any seal logic (deposit, request, settle, spend, Hall of Thieves, render) |
| coalqrc | `gno.land/r/A/coalqrc` | `legacy/gno/r/coalqrc` | NEW. Coin-less registry realm over `p/qrc` |
| coalcanary3 | `gno.land/r/A/coalcanary3` | `gno/r/coalcanary3` | same code and NUMS recipe as v2 coalcanary, new path |
| coalmine3 | `gno.land/r/A/coalmine3` | `legacy/gno/r/coalmine3` | PRODUCTION vault; consults coalcanary3 and coalqrc |
| coaldrill3 | `gno.land/r/A/coaldrill3` | `legacy/gno/r/coaldrill3` | DRILL vault (tripped at deploy, `Publish`) |
| coaltipjar | `gno.land/r/A/coaltipjar` | `legacy/gno/r/coaltipjar` | sealed tip jar, the one-line-import demo |

Deploy order: qrc, coalcore3, coalcanary3, coalqrc, coalmine3, coaldrill3, coaltipjar (lamport/bip32proof/avl already on chain). Package clauses equal the dir names. `gnomod.toml` files are set.

Design decision: the v3 vault has NO binding of its own (no Commit/Claim/Escalate in coalmine3/coaldrill3). coalqrc is the single source of truth, so there is no double binding and no conflict. `p/qrc` is the shared code (used by coalqrc; the vault imports the realm and `qrc.ChainParams`).

## 3. coalqrc API

```go
func Commit(cur realm, hHex string) int64
// h = sha256(addr_ascii || rootSha32 || rootKec32 || salt32 || sha256(xpub_pub33 || xpub_chain32)); xpub = ACCOUNT level m/44'/118'/a'
func Seal(cur realm, addr address, pubHex, chainHex string, index int64, rootShaHex, rootKecHex, saltHex string)
// xpub proof. Caller must be addr itself and not a session key. Needs a commit >= N=5 blocks old.
func Escalate(cur realm, addr address, kHex, cHex string, account, index int64, rootShaHex, rootKecHex, saltHex string)
// hardened coin-level key m/44'/118' proof. Any caller. REVEALS that key (see 6).
func Authorize(cur realm, addr address, leaf int64, payload, sigHex, otherHex, pathShaHex, pathKecHex string) error
// for OTHER REALMS (cross(cur)); user calls refused; nil on success; on error nothing changes (leaf not burned)
func IsSealed(addr address) bool                       // FINAL seal
func IsBound(addr address) bool                        // any seal, provisional or final
func Roots(addr address) (sha, kec string)             // the two bound Merkle roots, hex
func SealInfo(addr address) (kind string, height int64, final bool)   // "xpub"|"ancestor", bind height
func LeafUsed(addr address, leaf int64) bool
func LeavesUsed(addr address) int64
func DisputeWindow() int64                             // D2 for this chain
func Render(path string) string  // "", import, account/<addr>, sealed[/page], rescues[/page], commit/<hex>, ai
```

Priority rules (tested in `p/qrc`): earliest valid commit wins, ties keep the existing, same roots refused; an xpub seal is provisional for D2 blocks and can be overridden inside D2 by an earlier commit or by an ancestor proof (Escalate); an xpub seal never replaces an ancestor seal; after D2 nothing changes it; key-only callers and third parties cannot Seal.

Signed Authorize message (the Lamport leaf signs `keccak256(sha256(msg))`):
`coalqrc:authorize:v1:<chain_id>:<coalqrc path>:<consumer realm path>:<addr>:<leaf>:<payload>`. A signature works once, for one consumer realm and one payload (payload <= 1024 bytes; any bytes, so it can also register a future public key: "register 64 arbitrary pubkeys" of the laws).

Consumer snippet (also shown by `coalqrc:import`):
```go
if !coalqrc.IsSealed(owner) { panic("owner is not sealed") }
if err := coalqrc.Authorize(cross(cur), owner, leaf, "withdraw:"+to+":"+amt, sig, other, pathSha, pathKec); err != nil { panic(err.Error()) }
```

## 4. Vault v3 behaviour (coalmine3, coaldrill3)

API: `Deposit`, `DepositTo`, `Request`, `Settle`, `SpendLamport`, `Attempt`, `TripHeight`, `Tripped`, `BalanceOf`, `Render`; coalmine3 also `Sync`; coaldrill3 also `Publish` (deployer only).
- `Request` on a sealed/bound account (`coalqrc.IsBound`) or on a tripped vault does NOT abort: tx succeeds, nothing moves, returns 0, Hall of Thieves gets a `request` row (caller, to, amount, height, verdict `valid key, refused: account sealed` / `... (seal still provisional)` / `valid key, refused: vault tripped`) and an event `RequestRefused`. Session keys still abort.
- `Settle` voids immediately (even before maturity) if the outflow's account is bound in coalqrc ("account sealed in coalqrc") or the vault is tripped. NOTE: funds of a voided/pending Request are only free again after someone calls `Settle(id)` (anyone may; relayers should do it right after a Seal).
- `SpendLamport(addr, to, amount, leaf, sigHex, otherHex, pathShaHex, pathKecHex)` (8 args, the roots now live in coalqrc): checks balance first, then `coalqrc.Authorize` with payload `spend:<to>:<amount>`, then debits and pays. Needs a FINAL seal.
- `Attempt` is unchanged for callers, but a message hash whose VALID signature was already recorded is stored/counted once: the repeat returns verdict `already recorded: this message was counted before` (event `AttemptDuplicate`, ECDSA skipped, ~1.4M gas). Invalid signatures are never "deduped into" a valid verdict.
- Render is paginated by avl offset (25 rows): `thieves[/n]`, `outflows[/n]`, `accounts[/n]`; the published-account list uses its own small tree, so no render path iterates all accounts. JSON `ai` lists are capped at 20. Removed paths: `rescues`, `commit/<h>` (now in coalqrc). The account JSON field `binding`/`leaf_mask` became `seal` (kind, final, height, root_sha256, root_keccak256, leaves_used).
- Accounting: `bank >= free + pending` asserted after every write; `CheckInvariants` (deposited = balances + pending + paid) runs in a 400-step random walk that now includes Lamport spends and sealed settles.

## 5. Per-chain parameters (`qrc.ChainParams`)

| | testnet (`onyx-1`, `dev`, `test*`, `staging`, `portal-loop`) | everything else (mainnet `gnoland-1`) |
|---|---|---|
| D2 (dispute window) | 20 | 1200 (~70 min) |
| W (vault settle delay) | 30 | 1200 |
| N (commit age) | 5 | 5 |

Chain id comes from `runtime.ChainID()` (available, already used in v2). Selection is a deny-list of testnet ids: any unknown id, including a mainnet id that is not exactly `gnoland-1`, gets the LONG windows (safe failure). Tests: `TestChainParams` (p/qrc), `TestMainnetParamsSelected` (coalmine3). Render labels `MAINNET (gnoland-1)`, `TESTNET (onyx-1)`, `LOCAL/TEST`.

## 6. Security notes

- Escalate reveals the hardened coin-type-118 key m/44'/118': every Cosmos-family account of that seed (Cosmos Hub, Osmosis, ...) is exposed; migrate afterwards. Documented in code comments, `qrc.EscalateWarning` (also appended to the Seal "only Escalate can override it" error), the coalqrc home page and seal-events page, and the `rescue escalate` stderr banner.
- Seal needs `caller == addr`: an xpub-only holder (watch-only wallet, explorer) cannot seal. Caveat: a sweeper bot draining the leaked account's gas can block the owner's own Seal tx; the fallback is Escalate from any funded caller (with the exposure above). The owner can pre-fund gas in the same block window.
- A thief who both has the key AND the xpub can still seal first with its own roots; the owner then beats it inside D2 with an ancestor proof (D2 = 1200 blocks on mainnet, so a watcher has ~70 min). After D2 it is final: run a watcher.
- Authorize is bound to chain, registry, calling realm, address, leaf and payload; failed attempts never burn a leaf; replay rejected (tested, also across consumers). 64 leaves per seal, no rotation: after 64 uses the leftover is stuck (document to users).
- No loops over user lists in Render (paged); `CheckInvariants` is O(n) and test-only. Commits and Hall rows are paid for by their callers (storage deposit on the sender).
- GovDAO (LAWS lines 121-123): `coalqrc.IsSealed(addr)` / `SealInfo(addr)` is the on-chain "has a Quantum Recovery Commit, seed-anchored" signal a freeze process (`auth:p:frozen_addrs`, v1.9.0) could consult before freezing an account.
- v1.9.0 name rule: grepped all new/changed packages for bindings of builtin names (len, cap, new, make, copy, min, max, clear, real, imag, print, any, error, string, ...) and for `cur` other than `cur realm`; none (a test helper local `cur` was renamed). Not verified against a real v1.9.0 addpkg: do a testnet addpkg first.
- `runtime.GetSessionInfo` is used (as in v2, which deployed on Onyx rc.2). If mainnet v1.9.0 lacks it, addpkg fails at type-check (cheap to detect).

## 7. Tests (all PASS, `gno test -v .` per package)

| Package | Tests | Highlights |
|---|---|---|
| p/qrc | 12 | key-only thief cannot seal; xpub-only attacker and session key refused; later commit loses to earlier; escalate overrides xpub at D2-1 but not at finality; ancestor rules; Authorize replay / consumer / payload / chain / leaf / wrong-roots tamper; chain params; commit hash cross-checked with tools/rescue |
| p/coalcore3 | 12 | deposit/request/settle, sealed settle voids, trip voids, RecordRefusal, Spend, Attempt never panics + dedupe, 400-step invariant walk, render paging |
| r/coalqrc | 10 | full realm flow via real cross-realm Authorize from a code realm, user-call refusal, replay, Escalate override, render |
| r/coalcanary3 | 2 | NUMS point, Fund/Sing |
| r/coalmine3 | 18 | owner veto, thief Request logged (sealed and tripped) without abort, Lamport payout to a fresh address, replay refused, mainnet params |
| r/coaldrill3 | 13 | tripped at deploy, Publish, Request refused+logged, valid key + dedupe, rescue (seal, escalate, spend), wrong-consumer signature refused |
| r/coaltipjar | 6 | needs final seal to tip; withdraw via Authorize works; wrong destination/amount fails; replay fails |
| p/bip32proof, p/lamport | 33, 12 | unchanged, still pass |
| tools/rescue (go test) | all | v3 commit/seal/escalate/authorize/spend arg generation and tx JSON |

Regenerate vectors: `cd tools/vaultgen && GOFLAGS=-mod=mod GOPROXY=off go run .` (now writes the v3 packages only; it does not touch v2 vector files).

## 8. Gas (`gno test` GAS line of one call; excludes package load and storage; block cap ~3e9)

| Call | Gas |
|---|---|
| Commit | ~2M |
| Seal (xpub) | 527-535M |
| Escalate (ancestor) | 775-783M |
| Authorize via a consumer (tip jar Withdraw / vault SpendLamport, one success) | ~267M |
| Attempt, valid published key | 1,475-1,480M |
| Attempt, wrong key | ~1,480M |
| Attempt, duplicate message | ~1.4M |
| Request refused and logged | ~1.4M |
| Request / Settle / Deposit | 1.4M / 1.4M / 0.9M |
| Render home / ai (vault) | 25M / 39M |

All below 2.9e9 (Attempt is the max at ~1.5e9).

## 9. Storage and deploy cost (MEASURED, local gnodev `develop`, non-inert addpkg, 100 ugnot/B, source files only)

| Package | Storage delta | Deposit | addpkg gas |
|---|---|---|---|
| p/qrc | 16,144 B | 1.614 GNOT | 35.6M |
| p/coalcore3 | 23,230 B | 2.323 GNOT | 64.2M |
| r/coalcanary3 | 17,277 B | 1.728 GNOT | 26.9M |
| r/coalqrc | 33,033 B | 3.303 GNOT | 32.5M |
| r/coalmine3 | 27,593 B | 2.759 GNOT | 26.6M |
| r/coaldrill3 | 28,117 B | 2.812 GNOT | 26.7M |
| r/coaltipjar | 11,472 B | 1.147 GNOT | 13.9M |
| **new total** | **156,866 B** | **15.69 GNOT** | |
| mainnet without the drill | 128,749 B | 12.87 GNOT | |

Reference run in the same session: lamport 12,286 B (matches v2), bip32proof 96,785 B (matches v2; already on chain, not redeployed). Set `-max-deposit` per tx to at least the deposit above. Gas fees: v2 used `-gas-wanted 2900000000 -gas-fee 6000000ugnot` per tx; measured use is 14-64M, so a `-gas-wanted` of ~150M with a proportional `-gas-fee` should cut fees by about 20x (check the chain's minimum gas price first). Lean choices: no big literals, no duplicated proof code (one `p/qrc`), vault render shared in `p/coalcore3`, tests and READMEs not deployed.

## 10. Tooling

`tools/rescue` (v3): `commit`, `seal` (alias `claim`), `escalate`, `authorize`, `spend`, `derive`, `lamport-keygen`, `attempt`. Targets `coalqrc` by default (`--qrc`), consumer via `--consumer coalmine3|coaldrill3|coaltipjar|<full path>`, `--chain-id gnoland-1` for mainnet, `--remote`. Spend/Withdraw txs are ~34 KB of hex args: use `--out` and `gnokey sign` + `gnokey broadcast`. The Lamport roots are bound as two separate roots (no more `root32`); the commit hash includes both. The relayer needs no code change (Attempt signature and `Render("ai/account/<addr>")` fields `published`/`pub` are unchanged): set `RELAYER_REALM` to the coaldrill3 path.

Impact on web (owned by another Claude): new realm names; rescue flow now calls coalqrc (Commit/Seal/Escalate) instead of the vault; SpendLamport has 8 args and a new signed message; `Request` returns 0 on refusal instead of aborting; duplicate Attempt verdict string; `ai` JSON `seal` field; paged paths.

## 11. Known limits

1. Seal needs the account itself as sender (sweeper caveat above).
2. Voided Request funds need a `Settle` call to come back to the free balance.
3. Hall of Thieves and commit storage grow with use (paid by callers); Render shows 25 rows per page.
4. The Escalate exposure cannot be avoided without a batch-claim design (not built).
5. Gas and storage measured on `develop` toolchain; mainnet v1.9.0 numbers may differ.
