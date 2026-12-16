# Coalmine — build spec (shared contract for all builders)

Tagline: "My key is public. My coins are not."
Design source: D:\route\QORE\gnome_tavern\research\DESIGN_COALMINE_V7.md (read the V7.1 section at the end).
Toolchain: D:\route\gnotools\bin\gno.exe / gnokey.exe (v1.8.1-rc.1). Mainnet runs v1.8.1.
Owner address (deployer, testnet + mainnet): g1ae4tram78uupm0zteed05hdq88f49sg52t5a26 (gnokey key `tavern-test`, home D:\route\gnotools\gnokey-home, password file D:\route\gnotools\.keypass — pass via stdin, NEVER print).

## Package paths (A = g1ae4tram78uupm0zteed05hdq88f49sg52t5a26)
- gno.land/p/A/bip32proof — sha512, hmac, secp256k1 (signed w=4 window table, compact base64 constant), BIP-32, ECDSA verify
- gno.land/p/A/lamport — dual-root Lamport (SHA-256 + Keccak-256), 64 leaves
- gno.land/r/A/coalcanary — challenge keys (S1 NUMS secp256k1 account + escrowed bounty)
- gno.land/r/A/coalmine — production vault (trip = coalcanary)
- gno.land/r/A/coaldrill — same code, labelled DRILL, tripped from deploy height
Repo layout: gno/p/bip32proof, gno/p/lamport, gno/r/coalcanary, gno/r/coalmine, legacy/gno/r/coaldrill (vault code shared by copy-generation script or a common p/ package `legacy/gno/p/coalcore` imported by both realms — preferred: p/A/coalcore holds pure state-machine logic, realms hold coins and state).

## bip32proof API (pure, deterministic; return bool/error, never panic on bad input)
- `VerifyXpub(pub33, chain32 []byte, index uint32, addr address) error` — CKDpub /0/index from the ACCOUNT-level xpub, compare address.
- `VerifyAncestor(k32, c32 []byte, account, index uint32, addr address) error` — coin-level m/44'/118' xprv → hardened account' → /0 → /index → address.
- `AccountXpubFromAncestor(k32, c32 []byte, account uint32) (pub33, chain32 []byte, err error)` — so an ancestor reveal can be matched to an xpub claim.
- `VerifyECDSA(pub33, hash32, sig64 []byte) bool` — secp256k1, low-S not required, r,s in [1,n-1].
- `AddressFromPub(pub33) address`.
Tests: official BIP-32 test vectors 1 and 2 (public derivation parts), NIST SHA-512 vectors, gnokey-matched vectors from probe5/probe8 (public test mnemonic only), all negative cases, gas lines.

## lamport API
- `Verify(msg []byte, leaf uint8, sig [][]byte /*256 preimages*/, pubLeafOther [][]byte, pathSHA, pathKec [][]byte, rootSHA, rootKec []byte) bool` (exact shape may differ; keep ≤ ~17 KB tx). Reuse D:\route\QORE\gnome_tavern\probe3 code.

## vault semantics (state machine)
- Constants (per instance): W settle delay (testnet 30 blocks ≈ 105 s; mainnet 1200 blocks ≈ 70 min), N commit delay (5 blocks), D2 dispute window (20 blocks), MaxPending 8.
- `Deposit(cur realm)` payable ugnot → credit caller. Rejects session-signed calls (runtime.GetSessionInfo isSession).
- `Request(cur realm, to address, amount int64) id` — caller's own funds; status Pending until height ≥ req+W.
- `Settle(cur realm, id)` — anyone; pays `to` if Pending, not void, account not Bound, and (not tripped OR request height < trip height... no: trip voids ALL unsettled) → if tripped, void instead.
- Trip: vault reads tripHeight (0 = none). Production: copies `coalcanary.TripHeight()` (stored int read). Drill: tripHeight = deploy height.
- `Commit(cur realm, h [32]byte)` — h = sha256(addr || root32 || salt32 || secretDigest32) where secretDigest = sha256(pub33||chain32) for xpub claims (the ancestor escalation uses the same digest computed from AccountXpubFromAncestor). Records (h → committer, height). Anyone may commit.
- `Claim(cur realm, addr, pub33, chain32, index, root32, salt32)` — needs a commit ≥ N blocks old matching h; VerifyXpub; pre-trip: caller must be addr (two-factor) and not a session; post-trip: anyone. Effect: account Bound(root) provisionally, final after D2; all Pending of addr voided. If a claim already exists with a different root: the one whose commit is EARLIER wins; ties → the existing.
- `Escalate(cur realm, addr, k32, c32, account, index, root32, salt32)` — during D2 only, VerifyAncestor; beats any xpub-only claim regardless of commit order (requires its own commit ≥ N old).
- `SpendLamport(cur realm, addr, to, amount, nonce, lamport sig...)` — Bound accounts only; one leaf per spend; leaf reuse refused.
- `Attempt(cur realm, addr, to, amount, nonce, sig64)` — anyone ("thief") submits an ECDSA signature by the account's PUBLISHED key over sha256("coalmine:withdraw:"+chainid+":"+addr+":"+to+":"+amount+":"+nonce). Valid signature → recorded as "valid key, refused" in the Hall of Thieves (caller, height, reason); never moves coins; invalid → recorded as "bad signature". Never panics on bad input.
- Published accounts: drill only; `Publish(cur realm, addr, pub33)` by owner of the instance, shows the private key hex given in Render? NO private key on chain from owner tx... the private key of a published drill account IS shown (it's a throwaway drill key derived from a fresh drill mnemonic; the page prints it). Store pubkey + privkey hex for display.
- Render paths: "" (overview: balances, trip status, counts), "account/<addr>", "thieves", "rescues", "ai" (JSON), and `$help` works automatically.
- Invariants: vault bank balance ≥ Σ balances + Σ pending; no coins leave except Settle (unbound, not tripped) or SpendLamport (bound).

## canary
- S1: NUMS point from sha256("coalmine/canary/S1/"+ctr) try-and-increment (x → decompress even y), stored pub33 + derived address; `Fund(cur realm)` payable escrow; `Sing(cur realm)` — if caller == S1 address: record death height, pay escrow to caller, set TripHeight. `TripHeight() int64`, `Demonstrated() bool`.
- Render: S1 address, escrow, NUMS derivation recipe, status.

## Honesty rules
No mock data anywhere. Testnet/mainnet labels explicit. Every number in UI tagged LIVE / RECORDED / ILLUSTRATION.
