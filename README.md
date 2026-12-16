# Coalmine

**The quantum recovery fork, without the fork.**

Coalmine lets a gno.land account bind itself to its **seed**, today, through a public registry realm (`coalqrc`). After the seal, a valid signature from the account's own secp256k1 key moves nothing in any vault that asks the registry: the transaction succeeds, the vault returns 0, and the caller is written into the Hall of Thieves. Coins leave only on a one-time Lamport signature, which is hash-based and does not depend on the curve.

Status: **live on gno.land mainnet (`gnoland-1`) and on the Onyx testnet (`onyx-1`)**. Mainnet registry: https://gno.land/r/g1ae4tram78uupm0zteed05hdq88f49sg52t5a26/coalqrc, all paths in [gno/MAINNET.md](gno/MAINNET.md). The recorded theft and rescue runs below are Onyx transactions.

Live app: https://coalmine-drab.vercel.app · Judge page: https://coalmine-drab.vercel.app/judges · No-wallet theft drill: https://coalmine-drab.vercel.app/try

## The first thing to open

Two transactions on Onyx, with real addresses ([gno/V3_LIVE_TEST.md](gno/V3_LIVE_TEST.md)):

1. **A sealed account's own key, refused.** `g1wgnj7w4lezcp522xneyw69fdtzcyfhkf4nf3ys` committed (block 1,870,931) and sealed (block 1,870,942) in `coalqrc`. At block 1,870,965 the same key sent `coalmine3.Request` for 1.5 GNOT. The transaction succeeded, the free balance stayed at 2 GNOT, and the Hall of Thieves reads `valid key, refused: account sealed`. Tx `Oq8ss4Jmy+QBrHrCsMQftOkA1UbaDVnH41ZoujHohpo=`.
2. **A thief's request, voided by a late seal.** The published key of `g1le2tcvyksts9atr37rm0y5drnftheuatevemzq` opened outflow #2 for 1 GNOT on `coalmine3` (block 1,870,999, tx `z9/nC9GkuNIvPY4dOcnXGmUedUFIg/XlAoz8/vkCSg8=`). The seed holder, who had never sealed, committed and sealed. `Settle(2)` at block 1,871,017 closed it as `void: account sealed in coalqrc`, 12 blocks before it would have paid. Tx `yCYUz4iAknh19x4DK1vjI0JONZR77+YjRteK2apCBQM=`.

Read both from the node yourself:

```
gnokey query vm/qrender -data "gno.land/r/g1ae4tram78uupm0zteed05hdq88f49sg52t5a26/coalmine3:thieves" -remote https://rpc.onyx.testnets.gno.land:443
gnokey query vm/qrender -data "gno.land/r/g1ae4tram78uupm0zteed05hdq88f49sg52t5a26/coalmine3:outflow/2" -remote https://rpc.onyx.testnets.gno.land:443
gnokey query vm/qrender -data "gno.land/r/g1ae4tram78uupm0zteed05hdq88f49sg52t5a26/coalqrc:rescues" -remote https://rpc.onyx.testnets.gno.land:443
```

## Why this exists

gno.land already wrote down how accounts should survive a quantum break. From [LAWS.md](https://github.com/gnolang/gno/blob/master/docs/LAWS.md):

> "Determine a protocol to register each account with two Merkle tree hash commits of at least 64 distinct Lamport signature public keys with one commit using only the sha256 hash function and the other commit using a different hash function family such as sha3 (Quantum Recovery Commit)…"

> "When warranted by a demonstrated quantum threat, GovDAO by Supermajority Decision may disable the re-use of public keys for all user transactions and freeze accounts that do not yet have a Quantum Recovery Commit."

The freeze tool is no longer hypothetical: the v1.9.0 chain upgrade ([issue #6633](https://github.com/gnolang/gno/issues/6633)) "lets governance freeze accounts (`auth:p:frozen_addrs`)". And the direction for account safety is set. In [PR #6537](https://github.com/gnolang/gno/pull/6537), the ML-DSA-65 draft, its author writes: "Parked as draft, per Jae's post of 2026-12-05: account safety comes from a seed-based recovery fork, not a new key type."

A seed-based recovery fork needs, for every account, a record of what the seed holder committed to before the break. `coalqrc` is that record, usable now: 64 Lamport keys under a SHA-256 root and a Keccak-256 root, bound to the seed, readable by any realm, and answerable with one call (`coalqrc.IsSealed(addr)`) that a freeze process could check first.

## Two tracks

**Seal: you are safe, stay safe.**
1. `coalqrc.Commit(h)`: one hash from your seed, it reveals nothing.
2. `coalqrc.Seal(...)` at least 5 blocks later, sent by the account itself, with the account xpub (`m/44'/118'/a'`) that derives the address. Provisional for D2 blocks (20 on Onyx, 1,200 on mainnet), then final.
3. From then on `Request` with the curve key is refused and logged in every vault that asks `coalqrc`. Spends need a Lamport signature.

**Rescue: leaked, and never sealed.**
1. The thief's `Request` waits out the settle delay W (30 blocks on Onyx, 1,200 on mainnet).
2. Inside that window the seed holder commits and seals, or, if a sweeper is draining the account's gas, calls `Escalate` from any wallet with the hardened `m/44'/118'` proof.
3. `Settle` voids the thief's request. Coins move with `SpendLamport`, which the curve key cannot produce.

`Escalate` reveals the coin-type-118 private extended key: every Cosmos-family account of that seed is exposed, so you move everything to a new seed afterwards. Seal whenever you can.

## Bound to the seed, not to the key

| | Registers with | If the key already leaked |
|---|---|---|
| Sequoia (SLH-DSA identities) | a transaction from the account's current key | whoever registers first is protected, and that can be the thief |
| RootLatch (Lamport recovery key) | a transaction from the account's current key | whoever registers first is protected, and that can be the thief |
| **Coalmine (`coalqrc`)** | a proof from the seed: the account xpub, or the hardened `m/44'/118'` ancestor | a thief with only this account's key cannot seal; the earliest valid commit wins; an ancestor proof overrides an xpub seal inside D2 |

Priority rules are tested in `gno/p/qrc` (12 tests) and ran on Onyx (step 3h of the live test: Escalate replaced an xpub seal inside D2).

## Use it from your realm

`coaltipjar` is a second consumer, 122 lines of Gno with no seal logic of its own. It inherits every seal users already made:

```go
import "gno.land/r/g1ae4tram78uupm0zteed05hdq88f49sg52t5a26/coalqrc"

if !coalqrc.IsSealed(to) { panic("seal your account first") }

if err := coalqrc.Authorize(cross(cur), addr, leaf, "withdraw:"+to+":"+amount,
    sigHex, otherHex, pathShaHex, pathKecHex); err != nil {
    panic(err)
}
```

The signed message is bound to chain, registry, consumer realm, address, leaf and payload. A failed check burns nothing; a replay is refused, also across consumers. Recorded on Onyx: a tip to a sealed account, a 0.6 GNOT Lamport withdrawal (`rezyvyNBC1d6J2w9MIgxq2TwPDDCT9w6AdEuR3aq8yE=`), its replay refused, a tampered amount refused without burning the leaf, and a tip to an unsealed account refused.

## On chain (Onyx, namespace `g1ae4tram78uupm0zteed05hdq88f49sg52t5a26`)

| Path | Role | gnoweb |
|---|---|---|
| `r/<ns>/coalqrc` | The registry: Commit, Seal, Escalate, Authorize, IsSealed, SealInfo | [open](https://onyx.testnets.gno.land/r/g1ae4tram78uupm0zteed05hdq88f49sg52t5a26/coalqrc), [rescues](https://onyx.testnets.gno.land/r/g1ae4tram78uupm0zteed05hdq88f49sg52t5a26/coalqrc:rescues), [import](https://onyx.testnets.gno.land/r/g1ae4tram78uupm0zteed05hdq88f49sg52t5a26/coalqrc:import) |
| `r/<ns>/coalmine3` | Production vault. Asks coalqrc and coalcanary3 | [open](https://onyx.testnets.gno.land/r/g1ae4tram78uupm0zteed05hdq88f49sg52t5a26/coalmine3), [thieves](https://onyx.testnets.gno.land/r/g1ae4tram78uupm0zteed05hdq88f49sg52t5a26/coalmine3:thieves) |
| `r/<ns>/coaldrill3` | Drill vault, tripped at deploy, publishes a throwaway private key | [open](https://onyx.testnets.gno.land/r/g1ae4tram78uupm0zteed05hdq88f49sg52t5a26/coaldrill3), [thieves](https://onyx.testnets.gno.land/r/g1ae4tram78uupm0zteed05hdq88f49sg52t5a26/coaldrill3:thieves) |
| `r/<ns>/coalcanary3` | Bounty on a hash-derived (NUMS) secp256k1 key; a signature for it trips coalmine3 | [open](https://onyx.testnets.gno.land/r/g1ae4tram78uupm0zteed05hdq88f49sg52t5a26/coalcanary3) |
| `r/<ns>/coaltipjar` | Second consumer of coalqrc | [open](https://onyx.testnets.gno.land/r/g1ae4tram78uupm0zteed05hdq88f49sg52t5a26/coaltipjar) |
| `p/<ns>/qrc`, `p/<ns>/coalcore3` | Seal rules and the vault state machine | |
| `p/<ns>/bip32proof`, `p/<ns>/lamport` | Pure-Gno SHA-512, HMAC, secp256k1, BIP-32, ECDSA; dual-root Lamport | |

Every step of the live run, with block, gas and tx hash: [gno/V3_LIVE_TEST.md](gno/V3_LIVE_TEST.md). Design, API and tests: [gno/BUILD_V3.md](gno/BUILD_V3.md).

## Honest limits

- **A thief with the key and the account xpub can win against this version.** A review on 2026-12-16 showed that such a thief can commit early, wait for the owner to `Escalate`, copy the revealed ancestor key and take over the seal. Nobody has sealed or deposited on mainnet, and the web app has paused mainnet sending. The next version removes the rule that allowed it.
- **Mainnet is new.** The realms are deployed there, but the full seal and rescue runs recorded here are from Onyx. The practice drill (`coaldrill3`) is testnet only.
- **A refused Request is not free.** It pays its own gas (10.6M to 12.5M) and about 0.1 GNOT of storage deposit for the Hall row. A key with less than that gets an aborted transaction, not a row.
- **A sweeper can block your Seal.** Seal must come from the account itself. The fallback is Escalate, with the coin-type-118 exposure above.
- **Sealing links the accounts of one seed.** `Seal` publishes the account xpub with its chain code. In BIP-32, that plus any one child private key gives the account private key, so every address `m/44'/118'/a'/0/i`. After a seal, one leaked key opens all accounts made from that seed, and the thief could seal them too. Seal an account whose seed has no others, or empty the others first. This matters most after a leak, because the thief already holds one key.
- **A leaked seed phrase defeats it.** The seed is the root of authority. Coalmine answers a leaked or broken key, not a leaked seed.
- **It guards coins in vaults that ask `coalqrc`.** Coins left in the wallet itself are not protected.
- **Key plus xpub.** A thief holding both the curve key and the account xpub can seal first with their own roots. The seed holder wins only with Escalate inside D2, so run a watcher.
- **Unsealed and unwatched loses.** A thief's Request on an unsealed account pays after W blocks unless the seed holder seals inside the window. Voided funds come back to the free balance on the next `Settle(id)`.
- **64 leaves, shared, no rotation.** One seal gives 64 one-time keys for all consumers together.
- **Heavy, CLI-only spends.** Measured on Onyx: Seal 541M to 552M gas, Escalate 804M, a Lamport spend 277M to 282M with about 34 KB of arguments, so spends are signed and sent by the guided rescue tool (or gnokey), not the browser. At Onyx's 1 ugnot per 1,000 gas that is about 0.55, 0.8 and 0.3 GNOT.
- **Relayed drill attempts share one caller.** `/try` submits through a small relayer, so those Hall rows show the relayer's address. Wallet users appear under their own.
- **Not audited.** Hand-written secp256k1, BIP-32 and Lamport code in Gno, tested against official vectors and gnokey output.

## The web app

`/app` has real buttons for every on-chain step a browser can make: Deposit, Request, Settle (with the list of your pending requests and a one-click void after a seal), Commit, Seal, Escalate (behind a red warning you must tick), and Tip. Seal and Escalate take the JSON that the guided rescue tool copies for you on your own machine; the site never asks for a seed. `SpendLamport` and tip jar `Withdraw` are disabled in the browser with the reason, and the same tool sends them in one guided step. Every figure is tagged LIVE (read now) or RECORDED (from the live test, with its tx).

## Run and test

Gno, per package directory:

```
for d in gno/p/lamport gno/p/bip32proof gno/p/qrc gno/p/coalcore3 gno/r/coalqrc gno/r/coalcanary3 gno/r/coalmine3 gno/r/coaldrill3 gno/r/coaltipjar; do (cd $d && gno test -v .); done
```

Last recorded: qrc 12, coalcore3 12, coalqrc 10, coalcanary3 2, coalmine3 18, coaldrill3 13, coaltipjar 6, bip32proof 33, lamport 12, all pass.

Rescue CLI (offline Go, seed from stdin only, never printed):

```
cd tools/rescue && go test ./...
go run . commit --account 0 --index 0 --json              # paste the output into /app/seal
go run . seal --account 0 --index 0 --salt <hex> --json   # paste into the Seal step
go run . spend --consumer coalmine3 --to <g1...> --amount 1000000 --leaf 0 --out spend.json
```

Add `--chain-id gnoland-1 --remote https://rpc.gno.land:443` for mainnet.

Web:

```
cd web && npm install
npm run dev      # port 5180
npm run test     # vitest
npm run build
```

Relayer: see [relayer/README.md](relayer/README.md). It refuses `gnoland-1`.

## Repo layout

```
gno/p/qrc, gno/r/coalqrc      the registry (v3)
gno/p/coalcore3               vault state machine (v3)
gno/r/coalmine3, coaldrill3   vaults (v3)
gno/r/coalcanary3             canary (v3)
gno/r/coaltipjar              second consumer
gno/p/bip32proof, lamport     crypto packages
gno/*/coalmine, coaldrill, coalcanary, coalcore   v2, still deployed, superseded
tools/rescue                  Guided rescue tool (double-click) + Go CLI: derive, commit, seal, escalate, authorize, spend, attempt
relayer/                      gas relayer for /try
web/                          React 18 + Vite + TypeScript app
```

## License

MIT, see [LICENSE](LICENSE).
