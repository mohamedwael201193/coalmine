# Coalmine v4 build

Status: source, tests and the Go tool are done and committed on branch `v4` (worktree `coalmine-v4`). NOT deployed. v3 directories are untouched (they are live). Namespace `A = g1ae4tram78uupm0zteed05hdq88f49sg52t5a26`. Toolchain: `gno` built from the `develop` source (v1.8.1 base); every package also passes with a `gno` built from tag v1.9.0 (`go install github.com/gnolang/gno/gnovm/cmd/gno@v1.9.0`), `gno lint` is clean.

Design: `gno/SPEC_V4.md`. This file is the contract the website builds against.

## 0. Decisions where the design was open (read first)

| # | Point | Choice and reason |
|---|---|---|
| 1 | Proof argument type | `proof []byte`, passed as standard base64 in a transaction. The spec said `proof string`. Measured: a hex string decoded in the VM costs 595M gas (own tight decoder 216M), a base64 string through `encoding/base64` 219M, a text-hash string format with hex-encoding of revealed elements about 72M for one tree (about 145M for two). A `[]byte` argument is decoded by the node before the VM runs: Authorize costs 15M. Risk: the node must support `[]byte` call arguments. It does in the gno source used here (`convertArgToGno`, base64) and the code is old upstream, but it was NOT verified against a running v1.9.0 chain. First deploy step on Onyx: call `coaltips.Withdraw` once. If the node refuses `[]byte`, the only fallback is a string format costing about 150M+, with the design changed. |
| 2 | Message includes a rotation epoch | The spec lists chain, registry, consumer, address, rootSha, leaf. Rotating A to B and back to A clears the leaf map, so a spend signature made under A before the rotations would be valid again, and money could be paid twice. The message therefore also carries `epoch` (number of rotations of that seal). Old signatures die at every rotation, even to the same roots. |
| 3 | Rotate | Both new roots must differ from the current ones (either equal is refused). The new roots must be signed in the payload, so a relayer cannot swap them. A session key is refused (threat 7) even though the signature is the authority. |
| 4 | Recovery words checksum | `tm2` `bip39.IsMnemonicValid` only checks word count and word list, not the checksum. A mistyped word that is still a real word would give other keys and a seal nobody can sign. The Go tool enforces the BIP-39 checksum on recovery words. The website must never accept words without it. |
| 5 | Authorize and Rotate need a FINAL seal | Provisional seals cannot spend or rotate (R7). |
| 6 | Who may send what | `SealWithKey`, `SealWithXpub`, `Rotate`: master key only (session refused). `SealWithKey`/`SealWithXpub` also need caller == account. `Escalate` and `Commit`: any caller, session keys too (the proof is the deed). |
| 7 | R1 | Any existing binding, provisional or final, any tier, blocks `SealWithKey`. |
| 8 | Same roots, higher tier | Allowed while not final (upgrades the tier, restarts the window, keeps the leaf map). Same tier and same roots is refused. |
| 9 | Hex arguments | Exactly the right length, either case, no `0x`, no spaces. Stored lowercase. |
| 10 | Vault with a provisional seal | A normal-key `Request` is refused and logged with a distinct reason (`seal not final yet`); `Settle` voids pending requests at once; `Spend` aborts (no final seal). The vault keeps working on a tripped canary: `Spend` is still allowed. |
| 11 | Commit hash | Gained the prefix `coalseal:commit:v4:`. One commit still serves both SealWithXpub and Escalate (same digest). |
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
func Rotate(cur realm, addr address, newRootSha, newRootKec string, leaf int64, proof []byte)
func Authorize(cur realm, addr address, leaf int64, payload string, proof []byte) // realm callers only; PANICS unless valid; no return value

func IsSealed(addr address) bool                     // FINAL seal
func IsBound(addr address) bool                      // any seal
func SealInfo(addr address) (kind string, bindHeight, finalHeight int64, final bool) // kind "key"|"xpub"|"ancestor"; ("",0,0,false) if none
func Roots(addr address) (string, string)            // sha, kec hex; "" "" if none
func Epoch(addr address) int64                       // rotations so far
func LeafMask(addr address) uint64                   // bit i set = leaf i used
func LeafUsed(addr address, leaf int64) bool
func NextLeaf(addr address) int64                    // lowest unused leaf, -1 if none or unsealed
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

- R1 `SealWithKey` only on an account with no seal. R2 a tier 1 or 2 proof replaces any lower tier while not final, any commit order. R3 same tier: strictly earlier commit wins, a tie keeps the existing, a lower tier never replaces a higher one. R4 every replacement restarts the window of the new tier. R5 final is final, the seed included. R6 `Rotate`. R7 provisional: blocks normal-key Request, voids at Settle, cannot Authorize. R8 message format below.
- Windows: chain ids `onyx-1`, `dev`, `test`, `test3`, `test4`, `test5`, `staging`, `portal-loop`, `tendermint_test`: K 40, D2 20, W 30. Everything else (mainnet `gnoland-1`): K 21600, D2 1200, W 1200.

## 4. Byte formats

### Signed message (R8)

```
coalseal:authorize:v4:<chain_id>:<coalseal path>:<consumer realm path>:<addr>:<rootSha hex>:<epoch>:<leaf>:<payload>
```

`<rootSha hex>` is the lowercase hex of the account's CURRENT SHA-256 root, `<epoch>` and `<leaf>` decimal. Consumers: `coalvault` payload `spend:<to>:<amount>`; `coaltips` payload `withdraw:<to>:<amount>`. Rotate: consumer = the coalseal path, payload `rotate:<newRootSha hex>:<newRootKec hex>`.

### Commit hash

`h = sha256("coalseal:commit:v4:" || addr_ascii || rootSha32 || rootKec32 || salt32 || sha256(pub33 || chain32))`, with `pub33 || chain32` the ACCOUNT-level xpub m/44'/118'/a'. An Escalate reveal uses the xpub derived from the coin-level key, so the same commit works for either.

### One-time keys

Recovery words: 24 words, BIP-39 checksum required, seed = 64-byte BIP-39 seed, empty passphrase. For tree `T` in {`sha256`,`keccak256`}, leaf `L` 0..63, element `e` 0..511 (`e = 2*bit + value`):

```
secret  = HMAC-SHA512(seed, "coalmine/v4/<T>/<L>/<e>")[0:32]      (decimal L and e)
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

Produced by the Go tool: recovery words = `abandon` x23 + `art` (public test words), `rescue authorize --addr g19rl4cm2hmr8afy4kldpxz3fka4jguq0a0u3773 --consumer coaltips --payload withdraw:g1veex2umgta047h6lta047h6lta047h6lthkk3k:5 --leaf 3 --epoch 0` (chain `onyx-1`).

```
rootSha  e6326a66cdec520b5bcfcddac7effdabe6e032de1fa31119068f45a18c4b7ad0
rootKec  a3b404ef82fcd93c39ff7b79318441f02e22181591516aa9440fdf0c759853b9
message  coalseal:authorize:v4:onyx-1:gno.land/r/g1ae4tram78uupm0zteed05hdq88f49sg52t5a26/coalseal:gno.land/r/g1ae4tram78uupm0zteed05hdq88f49sg52t5a26/coaltips:g19rl4cm2hmr8afy4kldpxz3fka4jguq0a0u3773:e6326a66cdec520b5bcfcddac7effdabe6e032de1fa31119068f45a18c4b7ad0:0:3:withdraw:g1veex2umgta047h6lta047h6lta047h6lthkk3k:5
SHA-256(message)             674a4b082ff7105fe316738b1ad83b5f52bfa4cc45f3895a9bb9fa3e40056cc7   first bits 0110 0111
proof length                 33152 bytes; SHA-256(proof) 0140348e06d5ed3712934b86600f60e9cc65ef4c512f4637cb5420e0fd394f46
proof[0:32]       (SHA tree, secret for bit 0 = 0)   af4cc802f474cbdcdbda855bed7680bef92f60b0cb38d72356c581da28b40e1e
proof[8192:8224]  (first unrevealed element)          8f8ae767e4994c9b1a06784645d74883a6da9726d7c296827b1f854306474a3f
proof[16384:16416] (first Merkle sibling, leaf 3)     491ed869b3aabae91cf82af27be81f27b019a5858942222f975df82c43760eec
proof[16576:16608] (Keccak tree, first secret)        5917d3fde520c69eb8c61a04b703140d51de807e7c773cf3c15c403fc9df00b7
```

Further vectors with the full proofs (base64) live in `gno/*/vectors_test.gno`, generated by the Go tool and verified by the Gno tests: `lvProofB64` (lamport2, with derivation samples), `tvAuthProofA`, `tvRotProofAB`, `tvAuthProofB` (sealcore, coalseal), `tvSpendProof` (coalvault, coaltips). Constants for the account `m/44'/118'/0'/0/2` of the public phrase `abandon x11 about`.

## 5. Gas per call

`gno test` VM gas, one call, develop build (identical under the v1.9.0 build). Excludes package load, store reads and writes, tx size gas. Block cap about 3e9.

| Call | Gas |
|---|---|
| `SealWithKey` | 2.6M |
| `Commit` | about 1M (4.3M with test setup) |
| `SealWithXpub` | 527M (BIP-32 derivation) |
| `Escalate` | 792M |
| `Authorize` via a consumer (coaltips Withdraw) | 15.2M (Withdraw 15.7M) |
| `coalvault.Spend` | 16.3M |
| `Rotate` | 17.3M |
| `lamport2.Check` alone | 14.0M |
| rejected proof (first tree fails) | about 7M |
| Request / Settle / Deposit | about 1M to 2M |

Target was Authorize under 60M: reached at 15.2M. Where the gas goes: 512 element hashes and two 16 KB leaf hashes are native and cheap (about 2M per tree); the rest is interpreted copy loops. Encodings measured for the same data: hex string in the VM 595M; own tight hex decoder 216M; base64 string 219M; text-hash design 72M per tree; `[]byte` 14M. The expensive calls are SealWithXpub and Escalate, as in v3 (unchanged cryptography). Suggested `-gas-wanted` in the tool: SealWithKey and Commit 30M, SealWithXpub 1.2G, Escalate 1.5G, Rotate/Spend/Withdraw 150M. Re-measure all on Onyx.

## 6. Tests (all PASS)

| Package | Tests | What they prove |
|---|---|---|
| `p/lamport2` | 10 | round trip; every region of the proof is covered (bit flips at 18 offsets); both trees required (halves zeroed, swapped, mixed with another key); malformed input never panics (leaf -1/64, nil, short, long, roots); Go-made proof verifies; HMAC key derivation equals the Go tool |
| `p/sealcore` | 25 | R1 to R8; boundary heights final-1 and final for every tier; rotation (final only, session refused, swapped roots refused, replay, rotate back does not revive old signatures); replay matrix (other consumer, payload, leaf, chain, registry, account, tamper, lengths); threats 1, 2, 3, 5, 6, 7, 9; malformed input to every entry; events and paging; two randomised sequences of 14 episodes x 34 steps checked against a reference model and rule properties after every step; Go vectors |
| `p/vaultcore4` | 10 | deposit/request/settle rules, void on seal or trip, refusal log, pending cap, spend checks, 600-step random walk with the accounting invariant after every step, render pages |
| `r/coalseal` | 21 + 3 filetests | real cross-realm flows; user call of Authorize refused; threat 2 (thief seals, owner overturns); malformed input to each entry; leaf accounting; rotation; render and JSON; three filetests with a consumer that ignores everything and even tries `recover()`: the panic of `Authorize` aborts the transaction (threat 8) |
| `r/coalvault` | 16 | threats 1, 2, 8, 9 through the vault; refused request logged without abort; void on provisional seal; spend with relay, replay, wrong destination/amount/leaf, thief signature; invalid proof moves nothing; canary trip; accounting invariant and bank cover checked after every test |
| `r/coaltips` | 7 | final seal needed to tip; withdraw, wrong signature/destination/amount, replay |
| `tools/rescue` (Go) | 34 | derivation, recovery words, both trees, sign/verify/tamper, every command's arguments and tx files, guided mode, send bytes equal gno's own `vm.MsgCall` encoding, committed vectors equal what the tool writes now |

Run per package from `gno/`: `gno test -v ./p/lamport2` (and the others). The randomised sealcore test takes about 20 s. Mutation checks done by hand: changing R3 to `>` or finality to `>` fails the tests.

## 7. Storage

Deposit is 100 ugnot per byte. NOT measured on a node. Source bytes deployed: lamport2 4,862; sealcore 26,741; vaultcore4 35,296 (3 files); coalseal 20,692; coalvault 9,346; coaltips 4,664; total 101,601 B (tests, README and vectors are not deployed). In v3 the measured storage delta was about 0.8 of the source size, so the expected deposit is about 8 GNOT for the six packages (estimate). A filetest that seals one account from a realm reports +4,904 B of realm state for the first seal (binding, event, avl nodes), about 0.49 GNOT; a later seal costs less. Set `-max-deposit` generously and measure with gnodev before mainnet.

## 8. Tool (`tools/rescue`)

Commands, stdin rules and the JSON keys are in `tools/rescue/README.md`. For the website: `seal-key --json` prints `root_sha`, `root_kec`; `commit --json` prints `address, root_sha, root_kec, salt, h, call, args_json`; `seal-xpub` and `escalate` print `address, h, call, args_json`; `authorize --json` prints `message, proof_base64`. Spend and rotate write an unsigned tx file (proof as base64 argument; too long for a browser wallet, hence the tool signs and sends the guided "move coins"). Reproducible builds: `tools/rescue/README.md`. Regenerate vectors: `cd tools/rescue && go run . vectors --repo ../..`.

## 9. Known limits

1. `[]byte` arguments are unverified on a live v1.9.0 chain (decision 1). 2. A thief with only the key who seals first wins if the owner does not answer within K blocks (threat 6, by design). 3. `SealWithKey` seals the account that sends it; a sweeper that drains the leaked account of gas can block the owner's own transaction (fund it first). 4. `Escalate` exposes the hardened m/44'/118' key and every Cosmos-family account of the seed. 5. 64 one-time keys per root pair; `Rotate` needs one unused key, so rotate before the last one. 6. Voided request funds return to the free balance at `Settle`, so someone must call it. 7. Hall of Thieves, commits and events grow with use, paid by the callers; lists are paged. 8. Session-key refusal is not exercised by the harness end to end (decision 13). 9. Gas and storage figures come from the test VM, not a chain.
