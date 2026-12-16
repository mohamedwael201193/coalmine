# Coalmine v4 build

Status: source, tests and the Go tool are done and committed on branch `v4` (worktree `coalmine-v4`). NOT deployed. v3 directories are untouched (they are live). Namespace `A = g1ae4tram78uupm0zteed05hdq88f49sg52t5a26`. Toolchain: `gno` built from the `develop` source (v1.8.1 base); every package also passes with a `gno` built from tag v1.9.0 (`go install github.com/gnolang/gno/gnovm/cmd/gno@v1.9.0`), `gno lint` is clean.

Design: `gno/SPEC_V4.md`. This file is the contract the website builds against.

## Changes after third review (read this first, it overrides everything below)

A third review (`commit c4ab11b`) found one HIGH, two MEDIUM and some LOW problems. Its three squat attacks are in `p/sealcore/third_test.gno` with the expectation reversed: each attack now fails. Test counts are in section 6.

1. **HIGH, root squatting (R11 changed).** Roots are public in any pending SealWithKey, SealWithXpub, Escalate or Rotate. Under the old R11 a stranger who copied them into a SealWithKey from a fresh address first made the victim's transaction fail for ever, and could take an account from its owner by squatting the owner's Escalate. Now a root is refused for an address only when (a) another address holds it in a FINAL binding, or (b) a Rotate retired it (retired roots are refused to every address, the account that left them included). A provisional holder elsewhere blocks nothing. `checkRoots(addr, sha, kec, now)` runs at seal time (SealWithKey, SealWithXpub, Escalate) and at Rotate. The registry now stores `sha/<root>/<addr>` and `kec/<root>/<addr>` (every address that ever bound the root) and `retired/sha|kec/<root>`. The account's own past roots stay refused at Rotate for ever (per-address history, unchanged, R6): back to a retired root and half-old pairs fail (`TestThirdOwnPastRootsAreAlwaysRefused`). The old R11 tests that expected refusal against a provisional holder (`TestRuleBRootsBelongToOneAddress`, `TestR8ReplayMatrix`, `TestSecondSameWordsOnManyAccountsAllowsForgery`) now run against a final holder. `RootUsed(root)` still reports any binding, provisional ones included (a statistic, not the R11 test).

   **Two addresses hold the same roots: can either use the other's signatures? No.** Two addresses can hold the same roots only when one copied the other's roots from a transaction (the tool derives different keys per address and epoch, so honest accounts never share roots). Every signed message contains the address (and the epoch, the leaf, both roots, the registry, the consumer, the chain). A proof made for address A hashes a different message than the same call for address B, so its revealed elements do not open B's digest (half of the 256 digest bits differ; forging needs all 256, in both trees). Authorize checks the proof against the message built from the address in the call, and burns the leaf of that address only; B's copy of the roots cannot sign anything, because it has no secret keys. `TestThirdTwoHoldersCannotUseEachOthersSignatures` has both addresses final on the same roots: the owner's proof is rejected at the copy and burns nothing there. Residual risk, outside the registry: if one set of secret keys ever signed leaf i for two different messages (the same words used at both addresses) the two signatures together reveal secrets of leaf i for both digests. The tool refuses this by construction (derivation includes the address, the ledger refuses a second message per address, epoch and leaf), and an owner must never use the words of a copied-roots address. Two final holders of the same roots is allowed on purpose: refusing at Authorize would let a squatter that became final first lock the real owner out.

2. **MEDIUM, `tools/rescue` Escalate leak.** `simulateEscalate` now reads `CommitInfo(h)` first and refuses unless the ancestor commit exists and its reveal height was reached. Only then is the signed call (which carries k and c) sent to `--remote` for simulation. New read in the registry realm: `coalseal.CommitInfo(hHex) (found bool, recordedAt, readyAt, now int64)`, public data only. A run with no commit, or too early, sends nothing (tests count the account lookups and simulations: zero).
3. **LOW, ledger.** Every ledger change takes a lock file (`<ledger>.lock`, created with O_EXCL, waits up to 15 s, a lock older than 60 s is taken as a crashed process), re-reads the file under the lock, applies the change and writes a temporary file, `fsync`s it, renames it and syncs the directory (where the platform allows). Two runs at once keep both entries, and a leaf that another run signed first is refused for a different message. The signed transaction is saved with the same durable write before it is broadcast. Spend, authorize and rotate warnings now say that the ledger is local and must be kept with the recovery words (on another machine only the leaves burned on chain are known).
4. **LOW, Rotate is simulated before it is printed.** `rescue rotate` (and menu item 7) now needs the wallet phrase as its first stdin line, derives the account with `--account/--index`, checks it equals `--addr`, signs the leaf-63 proof (deterministic, ledger first) and has the chain simulate the call with the account's own key. A refusal prints nothing and writes no file; the leaf stays recorded but its signature was not published, and a later run signs the same message again. The output carries `gas_simulated` and `gas_suggested`.
5. **MEDIUM, binaries.** `tools/rescue/rescue.exe` and `bin/rescue-*` were stale (built before the ledger and the new derivation). All four were rebuilt with the commands in `tools/rescue/README.md` (Go 1.26.5) from the source of this commit, and `bin/SHA256SUMS.txt` was updated.

Not changed: the optional refusal of `Authorize` when another address holds the same roots final (see 1, it would let a squatter lock the owner out).

## Changes after second review (read this first, it overrides everything below)

A second independent review (the attack tests of that review are copied into the suite, with the expectation reversed so each attack now fails) led to these changes. Test counts are in section 6.

A. **Tier 2 replacement (rule R3, tier-2 part).** Inside tier 2 only a STRICTLY EARLIER ancestor commit replaces a binding that is not final. A tie or a later commit is refused. R4 still restarts the window on each replacement. Tiers 0 and 1 keep "the first binding stands"; only a strictly higher tier replaces a lower one. The ancestor commit no longer contains the account or the index: `h_ancestor = sha256("coalseal:commit:v4:ancestor:" || addr_ascii || rootSha32 || rootKec32 || salt32 || k32 || c32)`. Consequence to know: the number of tier-2 replacements is no longer capped at one; each one needs an older commit, and each restarts the window.

B. **One root set belongs to one address, ever (R11). SUPERSEDED by change 1 of the third review: only a final holder or a retired root blocks.** The registry keeps a global record of every SHA-256 and Keccak root ever bound. SealWithKey, SealWithXpub, Escalate and Rotate refuse a root that was bound to a different address, with "this SHA-256 root was already used by another account". Per-address history is kept, so rotating back to the account's own old roots is still refused. New read: `coalseal.RootUsed(root string) bool` (hex of the root).

C. **No-coins guard only for user calls (rule C).** `noCoins` and the inline check in `coaltips.Withdraw` now test `cur.Previous().IsUserCall()` first. A realm that calls in may forward coins; a user call with coins still aborts. Applied to every coalseal write, `coalvault.Request/Settle/Spend/Sync` and `coaltips.Withdraw`.

D. **Derivation domain includes the address and the epoch.** `HMAC-SHA512(seed, "coalmine/v4/<addr>/<epoch>/<sha256|keccak256>/<leaf>/<element>")[0:32]`. The epoch is 0 for the first roots of an account and c.epoch+1 for the roots of a Rotate. The vectors (`vectors_test.gno` in lamport2, sealcore, coalseal, coalvault, coaltips) are regenerated with this domain. The earlier domain without addr and epoch is retired; keys derived from the same words differ per account.

E. **Go tool `tools/rescue` (move and rotate safety).**
- Lamport keys derived with the address and the rotation epoch in the domain (D).
- Before signing, the tool reads the chain: the account must be sealed (final), its epoch must equal `--epoch`, the words must rebuild the chain's roots (`checkWords`), and the leaf must not be used on chain (`LeafUsed`).
- A ledger file `saltDir()/coalmine-ledger-<fp>.json` (fingerprint of the words) records every leaf and the exact message it signed. A leaf is never signed for a second, different message, and leaf 63 is only ever signed by rotate. The tool keeps the signed transaction bytes with the ledger entry.
- A retry resends the exact saved signed bytes (`resend` prompt); nothing is signed twice.
- Escalate is simulated (`.app/simulate`) before anything is broadcast; if the simulation refuses, no arguments are printed. Gas is set from the simulation with a margin (`used + used/4 + 2,000,000`) and the output shows `gas_simulated` and `gas_suggested`.
- A warning is printed when the same words are used on a second account (`note(addr)`).
- Rotate refuses roots already bound to any account (`RootUsed`) before signing.
- `webvectors_test.go` does not exist on branch `v4`; it lives on branch `web4` (`coalmine-web4`). It was NOT changed here (the instruction was for `v4` only). It must be updated there to the new derivation (section D) before the website uses those vectors.

F. **Tests and docs.** The review's second tests are in `gno/p/sealcore/second_test.gno`, `second2_test.gno` and `gno/r/coalseal/zsecond_render_test.gno`, `gno/r/coaltips/zsecond_render_test.gno`, `gno/r/coalvault/zsecond_render_test.gno` (expectations reversed where the attack was the thing being tested). New tests for A, B and C: `p/sealcore/rules2_test.gno`, `r/coalseal/rules2_test.gno`, `r/coalvault/rules2_test.gno`, `r/coaltips/rules2_test.gno`. The randomised sealcore model follows rule A. `SPEC_V4.md` is updated (R3, R9, R10, R11, derivation, commit hash, threat rows 10 to 12).

## Changes after review (read this first, it overrides everything below)

An independent review found a theft path and smaller problems. These are the changes, all implemented, tested and committed (the attack tests of the review are in the suite with the expectation reversed):

1. **Replacement.** Only a strictly HIGHER tier replaces a binding that is not final. Within a tier the first binding stands. The "earlier commit wins" rule is gone (it let a thief who knew the xpub copy `k` and `c` out of the owner's pending Escalate and win with an old commit, and let a ladder of pre-dated commits freeze an account). A seal is replaced at most twice: key, xpub, ancestor.
2. **One commit per tier.** xpub commit: `sha256("coalseal:commit:v4:xpub:" || addr || rootSha || rootKec || salt || sha256(pub33 || chain32))`. Ancestor commit: `sha256("coalseal:commit:v4:ancestor:" || addr || rootSha || rootKec || salt || k32 || c32 || be32(account) || be32(index))`; it binds the ancestor secret itself, so it cannot be made without knowing it. One commit no longer serves both paths: the site must commit `h_xpub` for SealWithXpub and `h_ancestor` for Escalate. `rescue commit` prints both (`h_xpub`, `h_ancestor`); `--kind xpub|ancestor` picks which one goes in the unsigned Commit tx.
3. **Rotation never reuses roots.** `Rotate` refuses any root (SHA tree or Keccak tree, either one) this account was ever bound to, including its current roots. Recovery words are single use: new roots need NEW recovery words. History is two small avl entries per binding or rotation.
4. **Leaf 63 is reserved for Rotate.** `Authorize` refuses leaf 63 (so do Spend and Withdraw), `NextLeaf` returns only 0..62 (or -1), and `Rotate` must be signed with leaf 63 (its `leaf` argument must be 63). 63 usable keys per root pair.
5. **Signed message** now holds both roots: `...:<addr>:<rootSha>:<rootKec>:<epoch>:<leaf>:<payload>`. Anyone may relay a Rotate, session keys included (the session refusal for Rotate is gone; sealing and requests still refuse session keys).
6. **No coins on calls that take none.** Every coalseal write, `coalvault.Request/Settle/Spend/Sync` and `coaltips.Withdraw` abort when coins are attached (only Deposit, DepositTo and Tip take coins). `Authorize` is exempt: coins go to the realm that was called.
7. **Pages never echo input.** Invalid path arguments give a fixed "Not found" page (`account/<addr>` needs a valid address, `commit/<hex>` exactly 64 hex characters, `ai/account/<addr>` gives `{"error":"invalid address"}`). No page contains raw user input.
8. **Refused requests are validated first.** A vault `Request` with an invalid `to` or `amount <= 0` aborts and is not logged.
9. **Escalate warning** now says that afterwards every other account of the seed, gno.land addresses included, can be sealed by strangers, so the coins must be moved out of all of them first. It is on the home, events and ai pages, in the tool and in the wizard.
10. **Vault label** follows the chain id: `MAINNET gnoland-1`, `TESTNET onyx-1`, `LOCAL dev`; the word PRODUCTION is gone.

Gas after the changes (VM gas, develop build): SealWithKey 2.6M, Authorize 15.3M, Spend 16.3M, Withdraw 15.7M, Rotate 17.5M, SealWithXpub 527M, Escalate 792M (the commit is now checked before the derivation, so a bad Escalate fails cheaply). The proof format, key derivation and the 33,152-byte layout are unchanged. Sections 0 to 9 below were updated accordingly where they differ; the tables of decisions 2, 3, 8, 11 are superseded by the list above.

## 0. Decisions where the design was open (read first)

| # | Point | Choice and reason |
|---|---|---|
| 1 | Proof argument type | `proof []byte`, passed as standard base64 in a transaction. The spec said `proof string`. Measured: a hex string decoded in the VM costs 595M gas (own tight decoder 216M), a base64 string through `encoding/base64` 219M, a text-hash string format with hex-encoding of revealed elements about 72M for one tree (about 145M for two). A `[]byte` argument is decoded by the node before the VM runs: Authorize costs 15M. Risk: the node must support `[]byte` call arguments. It does in the gno source used here (`convertArgToGno`, base64) and the code is old upstream, but it was NOT verified against a running v1.9.0 chain. First deploy step on Onyx: call `coaltips.Withdraw` once. If the node refuses `[]byte`, the only fallback is a string format costing about 150M+, with the design changed. |
| 2 | Message includes a rotation epoch | Kept as defence in depth: old signatures die at every rotation. After the review, rotating back to used roots is also refused outright (see "Changes after review"). |
| 3 | Rotate | Signed by leaf 63 under the current roots; the new roots are signed in the payload (a relayer cannot swap them); any root ever used by the account is refused; anyone, session keys included, may relay it. |
| 4 | Recovery words checksum | `tm2` `bip39.IsMnemonicValid` only checks word count and word list, not the checksum. A mistyped word that is still a real word would give other keys and a seal nobody can sign. The Go tool enforces the BIP-39 checksum on recovery words. The website must never accept words without it. |
| 5 | Authorize and Rotate need a FINAL seal | Provisional seals cannot spend or rotate (R7). |
| 6 | Who may send what | `SealWithKey`, `SealWithXpub`: master key only (session refused) and caller == account. `Rotate`, `Escalate`, `Commit`: any caller, session keys too (the signature or the proof is the deed). |
| 7 | R1 | Any existing binding, provisional or final, any tier, blocks `SealWithKey`. |
| 8 | Same roots, higher tier | Allowed while not final (upgrades the tier, restarts the window). Same or lower tier is refused. |
| 9 | Hex arguments | Exactly the right length, either case, no `0x`, no spaces. Stored lowercase. |
| 10 | Vault with a provisional seal | A normal-key `Request` is refused and logged with a distinct reason (`seal not final yet`); `Settle` voids pending requests at once; `Spend` aborts (no final seal). The vault keeps working on a tripped canary: `Spend` is still allowed. |
| 11 | Commit hash | One commit per tier (see "Changes after review"). |
| 12 | Test chains | K = 40 is longer than D2 = 20 there. Mainnet K = 21,600, D2 = 1,200, W = 1,200 (any chain id not in the test list gets these). |
| 13 | Session keys | The test harness cannot simulate a session transaction. The refusal is tested in `p/sealcore` and `p/vaultcore4` (flag passed in), and the realms pass `runtime.GetSessionInfo()` into it. Check on Onyx with a real session key. |
| 14 | Gas and storage numbers | Gas is from `gno test` (VM gas, no package load, no store reads). Real transactions cost more. Storage deposit was NOT measured on a node (see section 7). |

## 1. Packages

| Package | Path | Dir | Role |
|---|---|---|---|
| lamport2 | `gno.land/p/A/lamport2` | `gno/p/lamport2` | dual-tree Lamport verification |
| sealcore | `gno.land/p/A/sealcore` | `gno/p/sealcore` | tiers, rules R1 to R8, rotation, Authorize logic, chain parameters |
| vaultcore4 | `gno.land/p/A/vaultcore4` | `gno/p/vaultcore4` | vault state machine and rendering |
| coalseal | `gno.land/r/A/coalseal` | `gno/r/coalseal` | registry realm (no coins) |
| coalvault | `gno.land/r/A/coalvault` | `gno/r/coalvault` | production vault |
| coaltips | `gno.land/r/A/coaltips` | `gno/r/coaltips` | sealed tip jar, the smallest consumer |

Reused unchanged from v3 (live): `p/A/bip32proof`, `r/A/coalcanary3`. Deploy order: lamport2, sealcore, vaultcore4, coalseal, coalvault, coaltips.

## 2. Exact signatures

### coalseal (`gno.land/r/A/coalseal`)

```go
func SealWithKey(cur realm, rootSha, rootKec string)
func Commit(cur realm, hHex string) int64
func SealWithXpub(cur realm, addr address, pub, chainCode string, index int64, rootSha, rootKec, salt string)
func Escalate(cur realm, addr address, k, c string, account, index int64, rootSha, rootKec, salt string)
func Rotate(cur realm, addr address, newRootSha, newRootKec string, leaf int64, proof []byte) // leaf must be 63
func Authorize(cur realm, addr address, leaf int64, payload string, proof []byte) // realm callers only; PANICS unless valid; no return value

func IsSealed(addr address) bool                     // FINAL seal
func IsBound(addr address) bool                      // any seal
func SealInfo(addr address) (kind string, bindHeight, finalHeight int64, final bool) // kind "key"|"xpub"|"ancestor"; ("",0,0,false) if none
func Roots(addr address) (string, string)            // sha, kec hex; "" "" if none
func Epoch(addr address) int64                       // rotations so far
func LeafMask(addr address) uint64                   // bit i set = leaf i used
func LeafUsed(addr address, leaf int64) bool
func NextLeaf(addr address) int64                    // lowest unused leaf 0..62, -1 if none or unsealed (63 is reserved for Rotate)
func Windows() (k, d2, n int64)                      // K, D2, commit age N (5)
func Render(path string) string
```

Argument formats: roots, salt, commit hash: 64 hex chars. `pub` 66 hex (33 bytes), `chainCode` 64 hex, `k` and `c` 64 hex. `index`, `account`: 0..2147483647. `leaf` 0..63. Integers must be in canonical decimal (no `+`, no leading zeros). `proof`: base64 of exactly 33,152 bytes (44,204 characters). `payload` at most 1024 bytes.

`SealWithKey` seals the CALLER. `SealWithXpub` must be sent by `addr`. `Commit` returns the height at which the hash was first seen; a reveal needs a commit at least 5 blocks old.

### coalvault (`gno.land/r/A/coalvault`)

```go
func Deposit(cur realm)                              // attach ugnot, direct user call, master key
func DepositTo(cur realm, to address)
func Request(cur realm, to address, amount int64) int64   // id, or 0 when refused (logged, no abort); session key aborts
func Settle(cur realm, id int64) string              // "paid" or "void: <reason>", anyone
func Spend(cur realm, addr, to address, amount, leaf int64, proof []byte)  // anyone may submit
func Sync(cur realm) int64
func TripHeight() int64
func Tripped() bool
func BalanceOf(addr address) int64
func Render(path string) string
```

Spend payload: `spend:<to>:<amount>`. At most 8 pending requests per account. No Attempt, no drill, no Publish.

### coaltips (`gno.land/r/A/coaltips`)

```go
func Tip(cur realm, to address)                      // attach ugnot; `to` needs a FINAL seal
func Withdraw(cur realm, addr, to address, amount, leaf int64, proof []byte)  // payload withdraw:<to>:<amount>
func BalanceOf(addr address) int64
func WithdrawPayload(to address, amount int64) string
func Render(path string) string
```

### Render paths (every list is paged, 25 rows, `/<n>` from 1)

coalseal: `""`, `import`, `account/<addr>`, `sealed[/n]`, `events[/n]`, `commit/<hex>`, `ai`. coalvault: `""`, `account/<addr>`, `outflow/<id>`, `thieves[/n]`, `outflows[/n]`, `accounts[/n]`, `ai`, `ai/account/<addr>`. coaltips: `""`, `account/<addr>`. Unknown paths return a "Not found" page. `ai` is JSON: see the key lists in `Render` of each realm (`params` has K, D2, W, N, leaves, proof_bytes; `totals`; `formats`).

### Events

coalseal: `Commit(h,height)`, `Seal(addr,kind,root_sha256,root_keccak256,final_height)`, `Rotate(addr,root_sha256,root_keccak256,epoch)`, `Authorize(addr,leaf,consumer)`. coalvault: `Deposit`, `Request`, `RequestRefused(seq,caller,to,amount,reason)`, `Settle`, `Void`, `Spend(addr,to,amount,leaf)`. coaltips: `Tip`, `Withdraw`.

## 3. Rules (as implemented and tested)

Tiers: 0 `key` (final after K blocks), 1 `xpub` (D2), 2 `ancestor` (D2). Final means `height >= bindHeight + window`; at `final - 1` a replacement still works, at `final` it does not (tested for every tier).

- R1 `SealWithKey` only on an account with no seal. R2 only a strictly higher tier replaces a seal, while it is not final, any commit order. R3 the first binding of tiers 0 and 1 stands; inside tier 2 only a strictly earlier ancestor commit replaces (second review, change A). R4 every replacement restarts the window of the new tier. R5 final is final, the seed included; a final seal refuses every seal call before any commit lookup. R6 `Rotate` (leaf 63, fresh roots only). R7 provisional: blocks normal-key Request, voids at Settle, cannot Authorize. R8 message format below. R9 one commit per tier. R10 no coins from a user call, no echoed input, label by chain. R11 one root set belongs to one address, ever (change B).
- Windows: chain ids `onyx-1`, `dev`, `test`, `test3`, `test4`, `test5`, `staging`, `portal-loop`, `tendermint_test`: K 40, D2 20, W 30. Everything else (mainnet `gnoland-1`): K 21600, D2 1200, W 1200.

## 4. Byte formats

### Signed message (R8)

```
coalseal:authorize:v4:<chain_id>:<coalseal path>:<consumer realm path>:<addr>:<rootSha hex>:<rootKec hex>:<epoch>:<leaf>:<payload>
```

`<rootSha hex>` and `<rootKec hex>` are the lowercase hex of the account's CURRENT roots, `<epoch>` and `<leaf>` decimal. Consumers: `coalvault` payload `spend:<to>:<amount>`; `coaltips` payload `withdraw:<to>:<amount>`. Rotate: consumer = the coalseal path, leaf 63, payload `rotate:<newRootSha hex>:<newRootKec hex>`.

### Commit hashes (one per tier)

```
h_xpub     = sha256("coalseal:commit:v4:xpub:"     || addr_ascii || rootSha32 || rootKec32 || salt32 || sha256(pub33 || chain32))
h_ancestor = sha256("coalseal:commit:v4:ancestor:" || addr_ascii || rootSha32 || rootKec32 || salt32 || k32 || c32)
```

`pub33 || chain32` is the ACCOUNT-level xpub m/44'/118'/a'. The ancestor commit has no account and no index (second review, change A). Call `Commit(h)` with the one for the tier you will reveal, wait 5 blocks. An Escalate needs `h_ancestor`; an xpub reveal needs `h_xpub`.

### One-time keys

Recovery words: 24 words, BIP-39 checksum required, seed = 64-byte BIP-39 seed, empty passphrase. For tree `T` in {`sha256`,`keccak256`}, leaf `L` 0..63, element `e` 0..511 (`e = 2*bit + value`):

```
secret  = HMAC-SHA512(seed, "coalmine/v4/<addr>/<epoch>/<T>/<L>/<e>")[0:32]      (addr = the account address, epoch decimal, L and e decimal; second review, change D)
element = H_T(secret)            H_sha256 = SHA-256, H_keccak256 = Keccak-256 (legacy, 0x01 padding variant as in Ethereum)
pk      = 0x00 || element(0) || ... || element(511)               (16,385 bytes)
leaf    = H_T(pk)
node    = H_T(0x01 || left || right)       6 levels, leaf index L, bit 0 = left
root_T  = the 32-byte root; the two roots are bound separately
```

### Signature and proof

Digest of the tree: `d_T = H_T(message)` (SHA-256 tree uses SHA-256 of the message, Keccak tree uses Keccak-256). For bit `i` = 0..255, MSB first (`bit = (d[i/8] >> (7 - i%8)) & 1`): reveal `secret(2i+bit)`, and the element of the other value `H_T(secret(2i+1-bit))`. Then the six siblings bottom-up.

```
offset      length  content
0           8192    SHA-256 tree: 256 revealed secrets (32 bytes each, bit order)
8192        8192    SHA-256 tree: 256 unrevealed elements
16384       192     SHA-256 tree: 6 Merkle siblings, bottom first
16576       8192    Keccak-256 tree: revealed secrets
24768       8192    Keccak-256 tree: unrevealed elements
32960       192     Keccak-256 tree: siblings
total       33152   transaction argument: standard base64 WITH padding, 44,204 characters
```

Verification rebuilds `pk` (slot `2i+bit` = `H(revealed)`, slot `2i+1-bit` = unrevealed), hashes it, walks the siblings and compares with the stored root. BOTH trees must match. A leaf burns on success only; a failed Authorize changes nothing.

### Worked vector

Recovery words = `abandon` x23 + `art` (public test words), account `g19rl4cm2hmr8afy4kldpxz3fka4jguq0a0u3773`, epoch 0, chain `onyx-1`, leaf 3, consumer `coaltips`, payload `withdraw:g1veex2umgta047h6lta047h6lta047h6lthkk3k:5`. Recomputed after the second-review derivation (change D); the values were produced by the Go derivation functions and the proof verifies with `lamportVerify`. The `rescue authorize` command needs the chain state, so it cannot print this offline.

```
rootSha  0c6547730c2aacfd25afd91ae27b058dd5d3cb2c4dfc3ea9692bb6c0363d25b0
rootKec  98ac95a359741787836add1843047581b20ad4154b1185f4209ccd51c0c47fe7
message  coalseal:authorize:v4:onyx-1:gno.land/r/g1ae4tram78uupm0zteed05hdq88f49sg52t5a26/coalseal:gno.land/r/g1ae4tram78uupm0zteed05hdq88f49sg52t5a26/coaltips:g19rl4cm2hmr8afy4kldpxz3fka4jguq0a0u3773:0c6547730c2aacfd25afd91ae27b058dd5d3cb2c4dfc3ea9692bb6c0363d25b0:98ac95a359741787836add1843047581b20ad4154b1185f4209ccd51c0c47fe7:0:3:withdraw:g1veex2umgta047h6lta047h6lta047h6lthkk3k:5
SHA-256(message)             130970bf13ec1450a016c3b783e220811c78e988bde8d6496a3d3995e7b1b089   first bits 0001 0011
proof length                 33152 bytes; SHA-256(proof) 6c0e18754c6e7299d781cd0160039fc023263ea0728be64e8cd5f17be45037c1
proof[0:32]       (SHA tree, secret for bit 0 = 0)   c6445f162552b9cc6b57bccf255549f6e3a04f764256a9d4bcbaf2ea96f838b9
proof[8192:8224]  (first unrevealed element)          9eeb93141f6b7d3a4eaee174708343ff6e19a3127163dd9251354cc3ca4795b3
proof[16384:16416] (first Merkle sibling, leaf 3)     b0ed2a35fe5fe253493ea9f40b5d64960a1a986eb400d61406094e10ee0579c8
proof[16576:16608] (Keccak tree, first secret)        fd8da90c37132ea0cf009611d499f08190becc472a38752bb687db30d5f0eb54
```

Further vectors with the full proofs (base64) live in `gno/*/vectors_test.gno`, generated by the Go tool and verified by the Gno tests: `lvProofB64` (lamport2, with derivation samples), `tvAuthProofA`, `tvRotProofAB` (leaf 63), `tvAuthProofB`, `tvCommitA`, `tvCommitAncA` (sealcore, coalseal), `tvSpendProof` (coalvault, coaltips). Constants for the account `m/44'/118'/0'/0/2` of the public phrase `abandon x11 about`.

## 5. Gas per call

`gno test` VM gas, one call, develop build (identical under the v1.9.0 build). Excludes package load, store reads and writes, tx size gas. Block cap about 3e9.

| Call | Gas |
|---|---|
| `SealWithKey` | 2.6M (after review) |
| `Commit` | about 1M (4.3M with test setup) |
| `SealWithXpub` | 527M (BIP-32 derivation) |
| `Escalate` | 792M |
| `Authorize` via a consumer (coaltips Withdraw) | 15.3M (Withdraw 15.7M) |
| `coalvault.Spend` | 16.3M |
| `Rotate` | 17.5M |
| `lamport2.Check` alone | 14.0M |
| rejected proof (first tree fails) | about 7M |
| Request / Settle / Deposit | about 1M to 2M |

Target was Authorize under 60M: reached at 15.3M. Where the gas goes: 512 element hashes and two 16 KB leaf hashes are native and cheap (about 2M per tree); the rest is interpreted copy loops. Encodings measured for the same data: hex string in the VM 595M; own tight hex decoder 216M; base64 string 219M; text-hash design 72M per tree; `[]byte` 14M. The expensive calls are SealWithXpub and Escalate, as in v3 (unchanged cryptography). Suggested `-gas-wanted` in the tool: SealWithKey and Commit 30M, SealWithXpub 1.2G, Escalate 1.5G, Rotate/Spend/Withdraw 150M. Re-measure all on Onyx.

## 6. Tests (all PASS)

Counts below are the number of `func Test...` in each package (after the third review); every package passes with `gno test ./<pkg>` from `gno/`. `tools/rescue`: `go test ./...` passes (54 PASS lines on 2026-12-16, 0 FAIL: the tests of the reviews and of `keys` included).

| Package | Tests | What they prove |
|---|---|---|
| `p/lamport2` | 10 | round trip; every region of the proof is covered; both trees required; malformed input never panics; Go-made proof verifies; HMAC key derivation (with address and epoch in the domain) equals the Go tool |
| `p/bip32proof` | 33 | unchanged by the second review |
| `r/coalcanary3` | 2 | unchanged by the second review |
| `p/sealcore` | 40 (third review: six new in third_test.gno: the three squat attacks reversed, only final holders block, own past roots refused, two holders cannot use each other's signatures) | R1 to R8; boundary heights final-1 and final for every tier; first binding of a tier stands; rule A (tier-2 replacement only by a strictly earlier ancestor commit) and rule B (one root set, one address) in rules2_test.gno; at most two replacements; the review's attacks reversed (pre-dated commit after the owner's Escalate, ladder of commits, copied k and c, commit for another tier or secret); rotation (final only, leaf 63 only, fresh roots only, rotate back and half-old pairs refused, relay by anyone); leaf 63 reserved and NextLeaf never offers it; replay matrix; threats 1, 2, 3, 5, 6, 7, 9; malformed input to every entry; two randomised sequences of 14 episodes x 34 steps against a reference model and rule properties after every step; Go vectors (both commit hashes, messages, proofs) |
| `p/vaultcore4` | 11 | deposit/request/settle rules, void on seal or trip, refusal log, pending cap, spend checks, 600-step random walk with the accounting invariant after every step, render pages, no echoed input |
| `r/coalseal` | 26 + 3 filetests (rules C and the second-review render test added; `CommitInfo` checked in TestGas02Commit) | real cross-realm flows; user call of Authorize refused; threat 2; malformed input to each entry; rotation by leaf 63; no coins accepted on every write; render attacks of the review (nothing echoed); Escalate warning on every page; three filetests with a consumer that ignores everything and even tries `recover()` (threat 8) |
| `r/coalvault` | 21 | threats 1, 2, 8, 9 through the vault; rule C (no coins from a user call, allowed from a realm); refusal logged without abort, malformed requests not logged; spend with relay, replay, wrong destination/amount/leaf; no coins accepted; label by chain; render attacks; accounting invariant after every test |
| `r/coaltips` | 11 | rule C (as above); final seal needed to tip; withdraw, wrong signature/destination/amount, replay; no coins on Withdraw; render attack |
| `tools/rescue` (Go) | 54 PASS lines (go test -v; third review: no secret before an aged commit, Rotate simulated, ledger with two writers and lock) | derivation, recovery words with checksum, both trees, sign/verify/tamper, every command's arguments and tx files (two commits, rotate with leaf 63, leaf 63 refused elsewhere), guided mode, send bytes equal gno's own `vm.MsgCall` encoding, committed vectors equal what the tool writes now |

Run per package from `gno/`: `gno test -v ./p/lamport2` (and the others). The randomised sealcore test takes about 20 s. Mutation checks done by hand: allowing a same-tier replacement, dropping the leaf 63 refusal, dropping the root history, or accepting an xpub commit for Escalate each fail the tests.

## 7. Storage

Deposit is 100 ugnot per byte. Measured on mainnet afterwards: see [MAINNET.md](MAINNET.md) and the README cost table. The estimate written before deployment follows. Source bytes deployed: lamport2 4,862; sealcore 26,741; vaultcore4 35,296 (3 files); coalseal 20,692; coalvault 9,346; coaltips 4,664; total 101,601 B (tests, README and vectors are not deployed). In v3 the measured storage delta was about 0.8 of the source size, so the expected deposit is about 8 GNOT for the six packages (estimate). A filetest that seals one account from a realm reports +4,904 B of realm state for the first seal (binding, event, avl nodes), about 0.49 GNOT; a later seal costs less. Set `-max-deposit` generously and measure with gnodev before mainnet.

## 8. Tool (`tools/rescue`)

Commands, stdin rules and the JSON keys are in `tools/rescue/README.md`. For the website: `seal-key --json` prints `root_sha`, `root_kec`; `commit --json` prints `address, root_sha, root_kec, salt, h, call, args_json`; `seal-xpub` and `escalate` print `address, h, call, args_json`; `authorize --json` prints `message, proof_base64`. Spend and rotate write an unsigned tx file (proof as base64 argument; too long for a browser wallet, hence the tool signs and sends the guided "move coins"). Reproducible builds: `tools/rescue/README.md`. Regenerate vectors: `cd tools/rescue && go run . vectors --repo ../..`.

Second-review changes to the tool (change E): `roots --addr` and `seal-key --addr` (seal-key only at epoch 0); the Lamport domain carries the address and the epoch; before signing, the tool reads the chain (sealed and final, epoch equal to `--epoch`, words rebuild the chain roots, leaf not used on chain); a ledger file `saltDir()/coalmine-ledger-<fp>.json` records each leaf and the exact message it signed, and refuses a second, different message for the same leaf; leaf 63 is signed only by `rotate`; a retry resends the exact saved signed bytes (`resend`); Escalate is simulated before broadcast and gas comes from the simulation with a margin, printing `gas_simulated` and `gas_suggested`; a warning names a second account that uses the same words; rotate refuses roots bound to any account (`RootUsed`). The tool's `README.md` was not checked against these commands in this pass.

## 9. Known limits

1. `[]byte` arguments are unverified on a live v1.9.0 chain (decision 1). 2. A thief with only the key who seals first wins if the owner does not answer within K blocks (threat 6, by design). 3. `SealWithKey` seals the account that sends it; a sweeper that drains the leaked account of gas can block the owner's own transaction (fund it first). 4. `Escalate` exposes the hardened m/44'/118' key and every Cosmos-family account of the seed. 5. 63 usable one-time keys per root pair (the 64th is reserved for Rotate, so a rotation is always possible). Recovery words are single use: a rotation needs brand-new words. 6. Voided request funds return to the free balance at `Settle`, so someone must call it. 7. Hall of Thieves, commits and events grow with use, paid by the callers; lists are paged. 8. Session-key refusal is not exercised by the harness end to end (decision 13). 9. Gas and storage figures come from the test VM, not a chain. 10. Tier 2 (ancestor) is no longer capped at two replacements (change A): each replacement must come from a strictly earlier ancestor commit and restarts the window, so the total is bounded by the commits made, not by a constant. Recheck the lock-out figures in SPEC_V4.md before mainnet.
