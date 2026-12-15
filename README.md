# Coalmine

**My key is public. My coins are not.**

Coalmine is a Gno.land vault that stays safe after its owner's secp256k1 key has leaked, or has been broken by a quantum computer. Ownership of funds is moved from the curve key to a proof of the *seed* behind it (BIP-32 ancestor) and to hash-based Lamport one-time signatures. In the production vault a leaked curve key can still request a withdrawal, but it only pays after the W-block clearing window and the seed holder can veto it by claiming first (or the canary trips and voids everything); in the tripped drill vault it can never move coins. The realms are written in Gno, hold real state, and run on the Onyx testnet today.

Status: **testnet live, mainnet pending.** Nothing in this repository claims a mainnet deployment (see [Networks](#networks)).

## Try it in 30 seconds (no wallet)

1. Open **https://coalmine-drab.vercel.app/try**
2. The page reads the *published* private key of the drill account from the `coaldrill` realm. Anyone can see it. That is the point of the drill.
3. Press sign, then send. Your browser signs a withdrawal with that leaked key, and a small relayer pays gas to submit it to `coaldrill.Attempt`.
4. The realm checks the signature on chain, finds that it is valid, and answers **`valid key, refused`**. No coins move. The attempt is written to the Hall of Thieves: https://onyx.testnets.gno.land/r/g1ae4tram78uupm0zteed05hdq88f49sg52t5a26/coaldrill:thieves

A real relayed Attempt from `/try` is already recorded: block 1,869,358, tx `88DE956BFB10FBB23FBA3889D01C614F16077BFA3FE656FD5D962FD8FB8A7A73`, verdict `valid key, refused`, about 7 s end to end (the relayer's `/status` reports the same `lastTx`).

Other pages: `/app` (dashboard, wallet actions), `/judges` (live receipt, gnokey/curl commands, source links).

The relayer is a convenience for people without a wallet. The realms do not depend on it (see [Security model](#security-model-and-honest-limits)).

## What is real on chain (Onyx testnet, `onyx-1`)

Namespace `g1ae4tram78uupm0zteed05hdq88f49sg52t5a26`. All enabled and answering on gnoweb.

| Path | Kind | What it does | gnoweb |
|---|---|---|---|
| `gno.land/r/<ns>/coalmine` | realm | Production vault. Trip is read from the canary. Currently not tripped. | [open](https://onyx.testnets.gno.land/r/g1ae4tram78uupm0zteed05hdq88f49sg52t5a26/coalmine) |
| `gno.land/r/<ns>/coaldrill` | realm | Same code, labelled DRILL, tripped since deploy (height 1869233). Publishes a throwaway private key on purpose. Hall of Thieves lives here. | [open](https://onyx.testnets.gno.land/r/g1ae4tram78uupm0zteed05hdq88f49sg52t5a26/coaldrill), [thieves](https://onyx.testnets.gno.land/r/g1ae4tram78uupm0zteed05hdq88f49sg52t5a26/coaldrill:thieves), [rescues](https://onyx.testnets.gno.land/r/g1ae4tram78uupm0zteed05hdq88f49sg52t5a26/coaldrill:rescues) |
| `gno.land/r/<ns>/coalcanary` | realm | Challenge key S1: a secp256k1 account whose public key is derived from a hash (NUMS), with a bounty in escrow. If anyone ever signs as S1, the curve is broken in practice and every vault trips. Recipe re-checkable on chain (`VerifyRecipe()`). | [open](https://onyx.testnets.gno.land/r/g1ae4tram78uupm0zteed05hdq88f49sg52t5a26/coalcanary) |
| `gno.land/p/<ns>/bip32proof` | package | SHA-512, HMAC, secp256k1, BIP-32 public derivation and hardened ancestor check, ECDSA verify. Pure Gno. | [open](https://onyx.testnets.gno.land/p/g1ae4tram78uupm0zteed05hdq88f49sg52t5a26/bip32proof) |
| `gno.land/p/<ns>/lamport` | package | Dual-root (SHA-256 and Keccak-256) Lamport one-time signatures, 64 leaves. | [open](https://onyx.testnets.gno.land/p/g1ae4tram78uupm0zteed05hdq88f49sg52t5a26/lamport) |
| `gno.land/p/<ns>/coalcore` | package | The vault state machine (deposit, request, settle, commit, claim, escalate, spend, attempt) and Markdown/JSON rendering. Realms hold the coins; this holds the rules. | [open](https://onyx.testnets.gno.land/p/g1ae4tram78uupm0zteed05hdq88f49sg52t5a26/coalcore) |

Package and deploy transactions with heights and hashes: [gno/DEPLOY_V2.md](gno/DEPLOY_V2.md). Every realm page renders live numbers; each is tagged LIVE or RECORDED in the web app.

## How it works

```mermaid
flowchart LR
  A[Owner funds vault<br/>Deposit] --> B[Request withdraw<br/>clearing window W]
  B -->|W passes, not voided| C[Settle pays]
  K[Leaked or quantum-broken<br/>curve key] -.->|Attempt: valid key| H[Hall of Thieves<br/>refused, logged]
  O[Owner reveals proof<br/>Commit then Claim xpub] --> P[Provisional binding<br/>dispute window D2]
  P -->|Escalate: ancestor proof| Q[Ancestor binding wins]
  P -->|D2 passes| F[Final binding<br/>Lamport root]
  Q --> F
  F --> S[SpendLamport<br/>one leaf per spend]
  Cn[Canary S1 sings] -->|trip| B
  Cn -.->|voids all unsettled| B
```

- **Proof escalation.** Ownership can be shown at two strengths. An *account-level xpub* (`m/44'/118'/a'`, public) proves the address came from that seed branch. An *ancestor reveal* (the coin-level `m/44'/118'` extended private key, hardened step to `a'`) is stronger: it also derives the xpub, so it can override any xpub-only claim during the dispute window. A thief with only the leaked curve key cannot produce either, so the owner can still win the dispute within the window.
- **Clearing window.** `Request` reserves funds; `Settle` pays only after W blocks (testnet 30, about 105 s; `gnoland-1` 1200, about 70 min), and only if the account was not bound and the vault was not tripped meanwhile. A claim voids all pending requests of that address.
- **Commit-reveal claims.** `Commit(h)` with `h = sha256(addr || root32 || salt32 || sha256(pub33 || chain32))`, then `Claim`/`Escalate` at least N=5 blocks later. Mempool front-running of a reveal does not steal the claim: the earlier commit wins, and an ancestor proof beats an xpub-only one.
- **Lamport custody.** A bound account moves coins only with `SpendLamport`: a dual-root Lamport signature over `coalmine:lamport:<chain>:<realm>:<addr>:<to>:<amount>:<leaf>`. One leaf per spend; reuse is refused. This part is hash-based, so it does not rely on the curve.
- **Canary.** `coalcanary` escrows a bounty at an unspendable-by-design secp256k1 key (NUMS). The production vault copies its trip height; after a trip all unsettled requests are voided and claims need no two-factor.
- **Drill vault.** `coaldrill` is the same code, tripped from deploy, with one account whose private key is public. It lets anyone rehearse a theft, and the rescue (Escalate), on live testnet state at no risk.
- **Hall of Thieves.** `Attempt(addr, to, amount, nonce, sig64)` accepts an ECDSA signature by a published key, records the caller, height and verdict (`valid key, refused` / `bad signature` / ...), and never moves coins.

## Security model and honest limits

What the contract guarantees (all covered by `gno test`, see below): bank balance >= sum of balances plus pending after every write; no coins leave except `Settle` on an unbound account on an untripped vault, or `SpendLamport` on a final binding; `Attempt` never pays and never aborts on bad input.

What it does not guarantee. These are from the build reports; read them before you build on this.

- **D2 is short.** The dispute window is 20 blocks (about 70 s). It is the owner's whole chance to override a hostile provisional binding. In practice a watcher is needed. Pre-trip, an xpub holder who also has the curve key can bind; only an ancestor escalation within D2 beats it.
- **Session-key paths are untested.** Refusals for session-signed calls (Deposit, Request, pre-trip Claim, Publish) are coded but the test harness cannot set a session. `GetSessionInfo` on `gnoland-1` was not verified.
- **Relayer address is shared.** `Attempt` records the transaction caller. Every relayed attempt therefore shows the relayer address on chain; the browser's own thief address is only in the tx memo and the relayer's reply. Wallet users call `Attempt` themselves and show under their own address.
- **Coin type 118 is shared with Cosmos.** An address match proves derivation from a key, not which chain the funds lived on. Revealing an ancestor key (`VerifyAncestor`) publishes a private key: use it only for funds you have already moved or will burn.
- **Binding is per address.** Sibling accounts under one seed must each be claimed.
- **Native wallet GNOT is not protected.** Only funds deposited into the vault are.
- **Cost of Attempt.** About 1.5 billion gas (about half of a 3G block); no rate limit in the realm; Hall of Thieves storage grows with use. The relayer rate-limits and spends about 1.5 to 1.8 GNOT per attempt on Onyx.
- **SpendLamport is CLI-only.** Its arguments are about 34 KB of hex, which exceeds the Windows command-line limit for `gnokey maketx call`. `tools/rescue spend` writes a signed-ready tx JSON instead.
- **Not audited.** Hand-written secp256k1 and BIP-32 in Gno, tested against official vectors and gnokey output, but no third-party review.
- **No external dependency.** The realms import only on-chain `p/` and `r/` packages and Gno stdlib. They run without the relayer or the web app; both are optional clients.

Full lists: [gno/r/BUILD_REPORT.md](gno/r/BUILD_REPORT.md) (known limits 1 to 12), [gno/p/BUILD_REPORT.md](gno/p/BUILD_REPORT.md), [relayer/README.md](relayer/README.md).

## Gas per call

Measured with the `gno test` GAS line (excludes package load and storage deposit). Block cap is about 3e9.

| Call | Gas |
|---|---|
| Deposit | 1.1M |
| Request | 1.5M |
| Commit | 1.7M |
| Settle (pays) | 1.1M |
| Claim (xpub) | 526.9M |
| Escalate (ancestor) | 774.4M |
| SpendLamport (incl. hex decode of about 34 KB args) | 268M |
| Attempt, published key, valid sig (`gno test`) | 1,480.2M |
| Attempt on Onyx (real tx via relayer) | 1,495,676,890 |
| Attempt, wrong key | 1,475.3M |
| `VerifyXpub` / `VerifyAncestor` / `VerifyECDSA` | 524.0M / 771.7M / 1,485.2M |

Deploy storage (local chain): bip32proof 96.8 KB, coalcore 28.9 KB, coalcanary 17.2 KB, coalmine 31.0 KB, coaldrill 31.5 KB. Onyx storage price is 100 ugnot per byte. Sources: [gno/DEPLOY_V2.md](gno/DEPLOY_V2.md), [gno/r/BUILD_REPORT.md](gno/r/BUILD_REPORT.md).

## Import the packages

`bip32proof`, `lamport` and `coalcore` are reusable `p/` packages. Any realm can verify a BIP-32 ownership proof or a Lamport signature without re-implementing them:

```go
import (
	"gno.land/p/g1ae4tram78uupm0zteed05hdq88f49sg52t5a26/bip32proof"
	"gno.land/p/g1ae4tram78uupm0zteed05hdq88f49sg52t5a26/lamport"
)

func ProveOwner(cur realm, addr address, pub33, chain32 []byte, index uint32) bool {
	return bip32proof.VerifyXpub(pub33, chain32, index, addr) == nil // account xpub -> /0/index -> addr
}

func OneTimeOK(msg []byte, leaf uint8, sig, other, pathSha, pathKec, rootSha, rootKec []byte) bool {
	return lamport.Verify(msg, leaf, sig, other, pathSha, pathKec, rootSha, rootKec)
}
```

Also exported: `bip32proof.VerifyAncestor`, `AccountXpubFromAncestor`, `VerifyECDSA`, `AddressFromPub`; `lamport.Check` (returns the failing step). API docs: [gno/p/bip32proof/README.md](gno/p/bip32proof/README.md), [gno/p/lamport/README.md](gno/p/lamport/README.md). The vault rules in `coalcore` are also importable if you want your own realm with different parameters.

## Networks

| Network | Chain | Status | Where |
|---|---|---|---|
| Onyx testnet | `onyx-1` | **Live** | Paths and links in the table above; tx list in [gno/DEPLOY_V2.md](gno/DEPLOY_V2.md) |
| Gno.land mainnet | `gnoland-1` | **Pending** | Not deployed. The deployer has no mainnet GNOT yet. Paths will be the same under namespace `g1ae4tram78uupm0zteed05hdq88f49sg52t5a26`. This README will be updated with the link when it is live. |

The web app has a testnet/mainnet switch; on mainnet it shows "not deployed yet" until the realms exist there.

## Repo layout

```
gno/p/bip32proof   BIP-32 / secp256k1 / ECDSA proofs (Gno package)
gno/p/lamport      dual-root Lamport verifier (Gno package)
gno/p/coalcore     vault state machine + render (Gno package)
gno/r/coalcanary   challenge key + escrow (realm)
gno/r/coalmine     production vault (realm)
gno/r/coaldrill    drill vault, same code (realm)
gno/DEPLOY_V2.md   v2 deploy report, gas, tx hashes
tools/rescue       Go CLI: derive, lamport-keygen, commit, claim, escalate, spend, attempt
tools/gen, vaultgen  Go generators for test vectors and the G window table
relayer/           Node 20 + TypeScript gas relayer for Attempt (Render)
web/               React 18 + Vite + TypeScript + Tailwind app (Vercel)
SPEC.md            build contract
research/          deploy facts
```

## Run and test

Gno (toolchain `gno` v1.8.1-rc.1; each command per package directory):

```
cd gno/p/bip32proof && gno test -v .
cd gno/p/lamport    && gno test -v .
cd gno/p/coalcore   && gno test -v .      # ~22 s
cd gno/r/coalcanary && gno test -v .
cd gno/r/coalmine   && gno test -v .
cd gno/r/coaldrill  && gno test -v .
```

Last recorded results: bip32proof 33/33, lamport 12/12, coalcore 22/22, coalcanary 2/2, coalmine 19/19, coaldrill 12/12. On Windows, `gno test` may need the `p/nt/avl/v0` workaround in [gno/r/BUILD_REPORT.md](gno/r/BUILD_REPORT.md) (limit 11).

Web:

```
cd web && npm install
npm run dev         # port 5180
npm run test        # vitest, 51 tests
npm run build       # tsc -b && vite build
```

Env in `web/.env.example`: `VITE_RELAYER_URL`, `VITE_RPC_TESTNET`, `VITE_RPC_MAINNET`, `VITE_NAMESPACE`.

Relayer (needs `RELAYER_MNEMONIC` of a throwaway Onyx key; refuses `gnoland-1`):

```
cd relayer && npm install
npm test            # 13 tests, fake chain
npm run build && npm start
```

Rescue CLI (offline Go; seed from stdin only, never printed):

```
cd tools/rescue && GOFLAGS=-mod=mod GOPROXY=off go test ./...
go run . derive --account 0 --index 0
go run . attempt --addr <g1...> --to <g1...> --amount 1000000 --nonce 1 --priv <hex> --json
```

## License

MIT, see [LICENSE](LICENSE).
