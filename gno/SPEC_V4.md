# Coalmine v4 design

## Why v4
v3 is sound but has five real weaknesses, found by an outside review:
1. Every seal publishes the account xpub. With one leaked child key, that opens every account of the seed.
2. Sealing needs the wallet seed, an offline tool, two transactions and a wait.
3. A Lamport spend costs about 270M gas. A comparable gno.land project reports under 30M.
4. 64 one-time keys and no way to renew them.
5. `coalqrc.Authorize` returns an error, so a consumer that ignores it pays out with no valid signature.

## The idea
**One click to seal. The seed is the court of appeal.**
A normal seal is one transaction from the wallet. It reveals nothing about the seed. Only when someone else sealed first does the owner prove the seed, and that proof overturns the hostile seal. First come, first served, with a remedy for the case where the thief came first.

## Changes after third review
- R11 is narrower (HIGH finding, root squatting): a root is refused for an address only when another address holds it in a FINAL binding, or when a Rotate retired it. A provisional holder elsewhere blocks nothing, because roots are public in every pending seal, Escalate or Rotate and a copy by a stranger must not be able to burn them. The check runs at seal time and at Rotate. An account's own past roots stay refused at Rotate (R6).
- Two addresses that hold the same roots cannot use each other's one-time signatures: the signed message contains the address and the epoch (R8), so a proof for one address does not open the digest of the other, and the copy has no secret keys. Two final holders of the same roots are allowed on purpose (refusing at Authorize would let a squatter lock the owner out).
- New read: `coalseal.CommitInfo(hHex) (found bool, recordedAt, readyAt, now int64)`. The rescue tool reads it before it sends k and c anywhere, and simulates Rotate before it prints it. Details and the answer in full: `BUILD_V4.md`, "Changes after third review".

## Seal tiers
| Tier | Kind | Who | Evidence | Becomes final after |
|---|---|---|---|---|
| 0 | `key` | the account itself, master key only, never a session key | signs the transaction | K blocks |
| 1 | `xpub` | the account itself | account xpub that derives the address, aged xpub commit | D2 blocks |
| 2 | `ancestor` | any caller | hardened m/44'/118' key, aged ancestor commit that binds that key | D2 blocks |

Windows: Onyx and local chains K = 40, D2 = 20, W = 30. Every other chain id, mainnet included: K = 21,600 (about 24 h), D2 = 1,200 (about 80 min), W = 1,200.

## Rules
R1. `SealWithKey(rootSha, rootKec)` works only when the account has no binding. It never replaces anything.
R2. Only a strictly higher tier replaces a binding, and only while that binding is not final, whatever the commit order.
R3. Tiers 0 and 1: the first binding stands. A lower or equal tier never replaces anything. Tier 2 (ancestor) is the exception: inside tier 2 only a STRICTLY EARLIER ancestor commit replaces a non-final ancestor binding. A tie or a later commit is refused. R4 still restarts the window on each replacement. (Second review: the first-wins rule for tier 2 let a watcher who sealed tier 2 first keep the account against the owner's corrected retry, so the earlier commit now takes it. The first-wins rule for tiers 0 and 1 is unchanged.)
R4. Every replacement restarts the window of the new tier, so a higher proof always has D2 blocks to answer.
R5. After a binding is final nothing replaces it, the seed included. A seed that leaks later cannot overturn it.
R6. `Rotate(newRootSha, newRootKec, proof)` needs a one-time signature of leaf 63 under the current FINAL roots. Leaf 63 is reserved for it: Authorize refuses it and NextLeaf never offers it, so a rotation is always possible. The new roots must never have been used by this account, in either tree. They are final at once, the leaf map is cleared, the tier and the original heights are kept. Anyone may relay a Rotate, session keys included: the signature is the authority.
R7. A provisional binding already blocks curve-key `Request`, voids pending requests at `Settle`, and cannot spend. Spending needs a final binding.
R8. Every signed message contains the chain id, the registry path, the consumer realm path, the address, the current rootSha and rootKec, the rotation epoch and the leaf.
R9. Commits are per tier. The xpub commit binds the xpub. The ancestor commit binds the ancestor secret itself (k, c, addr, roots, salt; the account and index are NOT in it, second review), so nobody can pre-commit for tier 2 without already knowing it, and one commit no longer serves both paths.
R10. Calls that take no coins abort when coins are attached, when the call comes straight from a user. A realm that calls in may forward coins (rule C, second review). No page contains raw user input. A vault is labelled by chain id. A signature from before a rotation is useless after it.
R11. A root belongs to the address that holds it in a FINAL binding, and to no other address ever after (third review; before it, any binding counted). A seal, an Escalate or a Rotate is refused when another address holds one of its roots in a final binding, or when a Rotate retired the root. A provisional binding of another address blocks nothing. Each address keeps its own history, so rotating back to its own old roots is still refused by R6. `RootUsed(root)` reports any binding, provisional ones included.

## One-time signatures
Two independent trees of 64 Lamport keys, as LAWS.md lines 98-104 describe them: one uses SHA-256 only for elements, leaves, nodes and the message digest, the other Keccak-256 only. An authorization carries one signature per tree for the same leaf index, and both must verify. Breaking one hash function is not enough.
Target: `Authorize` under 60M gas. Use the native `crypto/sha256` and `crypto/keccak256`, hash long buffers once, and choose an argument encoding that is cheap to decode in the VM. Measure before choosing.
Key derivation is domain separated: `HMAC-SHA512(seed, "coalmine/v4/<addr>/<epoch>/<sha256|keccak256>/<leaf>/<element>")` truncated to 32 bytes, where `<addr>` is the account address, `<epoch>` the rotation epoch (0 for the first roots, c.epoch+1 for the roots of a Rotate), and seed is the 64-byte BIP-39 seed of the RECOVERY WORDS. (Second review: the address and the epoch are in the domain, so one set of words gives different keys per account and per rotation.) These are 24 new words that have nothing to do with the wallet's seed phrase.

## API
Registry realm `coalseal`:
- `SealWithKey(cur, rootSha, rootKec string)`
- `Commit(cur, hHex string)`
- `SealWithXpub(cur, addr address, pub, chain string, index int64, rootSha, rootKec, salt string)`
- `Escalate(cur, addr address, k, c string, account, index int64, rootSha, rootKec, salt string)`
- Commit hashes (R9): xpub `sha256("coalseal:commit:v4:xpub:" || addr || rootSha || rootKec || salt || sha256(pub33 || chain32))`; ancestor `sha256("coalseal:commit:v4:ancestor:" || addr || rootSha || rootKec || salt || k32 || c32)` (no account, no index; second review).
- `Rotate(cur, addr address, newRootSha, newRootKec string, leaf int64, proof []byte)`
- `Authorize(cur, addr address, leaf int64, payload string, proof []byte)`: realm callers only. PANICS unless the signature is valid, so ignoring a result cannot pay anyone. No return value.
- Reads: `IsSealed` (final), `IsBound`, `SealInfo`, `Roots`, `LeafMask`, `NextLeaf`, `Windows`.

Vault realm `coalvault`: `Deposit`, `DepositTo`, `Request`, `Settle`, `Spend(addr, to, amount, leaf, proof)`, where any caller may submit a spend because the signature is the authority. It keeps v3's behaviour otherwise: refused requests are logged and pay nothing, the bank balance covers every liability after each write, at most 8 pending requests, and the canary trip at `coalcanary3` is honoured. No `Attempt` and no drill mode.

Tip jar realm `coaltips`: the smallest useful consumer, one `Authorize` call.

Packages: `p/A/lamport2` (signatures), `p/A/sealcore` (tiers, rules, rotation), `p/A/vaultcore4` (vault state machine). Reuse `p/A/bip32proof` and `r/A/coalcanary3`, which are live on both networks.

Every Render page is written for a person who has never heard of any of this: what it is, what to do, what it costs, what can go wrong. Keep the `ai` JSON page and paginate every list.

## Threat table to prove with tests
| # | Attack | Expected |
|---|---|---|
| 1 | Thief with the key, owner already sealed (provisional or final) | cannot seal, Request refused and logged, nothing moves |
| 2 | Thief with the key seals first | owner overturns with an xpub proof, or with an ancestor proof from any wallet, inside the window |
| 3 | Thief with the key and the xpub (even with a pre-dated commit) | overturned by an ancestor proof inside D2; a thief's ancestor binding is replaced only by a strictly earlier ancestor commit (R3) |
| 10 | Watcher seals tier 2 first with roots of the owner's, then the owner retries with an earlier commit (second review) | the earlier commit replaces the watcher inside the window; a tie or later commit is refused |
| 11 | The same roots (words) sealed on many accounts (second review) | once one account holds the roots in a final seal, every other account is refused (R11, third review) |
| 13 | A stranger copies the roots of a pending seal, Escalate or Rotate and seals them first from a fresh address (third review) | the victim's call still lands: a provisional holder blocks nothing (R11); the copy cannot sign for the owner (R8) |
| 12 | A realm calls in with coins (second review) | allowed; a user call with coins is refused (R10, rule C) |
| 4 | Thief replays any signature | refused: used leaf, other consumer, other payload, other chain, before rotation |
| 5 | Seed leaks after the seal is final | nothing changes |
| 6 | Owner never notices a hostile key seal for K blocks | the thief wins; documented, not hidden |
| 7 | Session key tries to seal or request | refused (a session key may relay a Rotate: the signature is the authority) |
| 8 | Consumer realm forgets to check a result | impossible, Authorize panics |
| 9 | Sealed provisionally by a thief to lock the owner's coins | coins cannot leave while provisional, and R2 applies |
