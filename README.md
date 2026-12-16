<p align="center">
  <img src="docs/assets/banner.svg" alt="Coalmine: if your key leaks, sealed coins stay." width="100%">
</p>

# Coalmine

**If your key leaks, sealed coins stay. If a thief seals your account first, your seed phrase takes the account back.**

Put coins in the Coalmine vault and seal your gno.land account to a second set of keys that a quantum computer cannot break. After the seal, the account's ordinary private key moves nothing in any realm that asks the registry: the request is refused and the caller is written into the Hall of Thieves. Coins leave only on a one-time, hash-based signature. Sealing is **one transaction from your wallet**, plus 24 new recovery words to write down; your seed phrase is not used, shown or typed anywhere to seal. It stays in the drawer as the court of appeal, for the day someone else seals your account before you do. Live on **gno.land mainnet** (`gnoland-1`) and on the Onyx testnet.

<p align="center">
  <a href="https://github.com/mohamedwael201193/coalmine/actions/workflows/ci.yml"><img alt="ci" src="https://img.shields.io/github/actions/workflow/status/mohamedwael201193/coalmine/ci.yml?label=ci"></a>
  <a href="LICENSE"><img alt="license MIT" src="https://img.shields.io/badge/license-MIT-ffcf33"></a>
  <a href="gno/MAINNET.md"><img alt="mainnet gnoland-1" src="https://img.shields.io/badge/mainnet-gnoland--1-1d7349"></a>
  <img alt="tests 375 passing on 17 Dec" src="https://img.shields.io/badge/tests_(17_Dec)-375_passing-1d7349">
  <img alt="verifier 49 of 49" src="https://img.shields.io/badge/verifier-49_PASS_0_FAIL-1d7349">
  <img alt="no admin key" src="https://img.shields.io/badge/admin_key-none-101214">
  <a href="https://github.com/gnolang/gno/issues/6642"><img alt="gnolang/gno#6642" src="https://img.shields.io/badge/upstream-gnolang%2Fgno%236642-101214"></a>
</p>

## Quick links

| | |
|---|---|
| Live app | https://coalmine-drab.vercel.app |
| Try it with no wallet, about 5 minutes | https://coalmine-drab.vercel.app/practice |
| Page for judges | https://coalmine-drab.vercel.app/judges |
| Check every claim | [JUDGES.md](JUDGES.md) |
| Verifier | [`node tools/verify/verify.mjs`](tools/verify/verify.mjs) (Node 18+, no install, read-only; `--net onyx` for testnet) |
| Threat model and limits | [SECURITY.md](SECURITY.md) |
| Use it from your realm | [INTEGRATE.md](INTEGRATE.md) |
| Mutation testing of the realms | [tools/mutate/README.md](tools/mutate/README.md) |
| Every mainnet transaction, with gas | [gno/MAINNET.md](gno/MAINNET.md) |
| Upstream issue (Quantum Recovery Commit) | [gnolang/gno#6642](https://github.com/gnolang/gno/issues/6642) |
| Registry on mainnet | https://gno.land/r/g1ae4tram78uupm0zteed05hdq88f49sg52t5a26/coalseal |
| Vault on mainnet | https://gno.land/r/g1ae4tram78uupm0zteed05hdq88f49sg52t5a26/coalvault |
| Hall of Thieves on mainnet | https://gno.land/r/g1ae4tram78uupm0zteed05hdq88f49sg52t5a26/coalvault:thieves |

## Contents

1. [Proof in 60 seconds](#proof-in-60-seconds)
2. [Why it matters](#why-it-matters)
3. [How it works](#how-it-works)
4. [Screenshots](#screenshots)
5. [Use it](#use-it)
6. [For realm authors](#for-realm-authors)
7. [Numbers](#numbers)
8. [Run and test locally](#run-and-test-locally)
9. [Security model: design choices and trade-offs](#security-model-design-choices-and-trade-offs)
10. [Closest projects](#closest-projects)
11. [Who built it, and the history](#who-built-it-and-the-history)
12. [License](#license)

## Proof in 60 seconds

```
node tools/verify/verify.mjs
```

Node 18 or newer, nothing to install, read-only. It compares every source file on chain with the file in `gno/` (9 packages), looks up the seven v4 package submissions and the eight v3 ones, replays every transaction in the [mainnet table](gno/MAINNET.md) by hash on `rpc.gno.land`, checks that the thief's destination holds nothing, and renders the vault page. Exit code 1 on any FAIL. Last run, 17 December 2026:

```
SUMMARY mainnet: 49 PASS, 0 FAIL, 0 SKIP
```

### A thief went first, and got nothing

Mainnet, 16 December 2026, 1.5 real GNOT at stake. The theft was stopped inside one minute; the coins left for a safe address once the owner's seal was final. Both roles were ours; the account [`g14fvejyq9vt8fgmkm4z2anc7tzy4adztdewyjrf`](https://gno.land/r/g1ae4tram78uupm0zteed05hdq88f49sg52t5a26/coalvault:account/g14fvejyq9vt8fgmkm4z2anc7tzy4adztdewyjrf), its key and the transactions are real.

![Timeline of account 3 on mainnet: deposit at block 2,321,941, thief request and seal, owner's seed proof, void at 2,321,953, owner takes all 1.5 GNOT at 2,323,155](docs/assets/thief-first.svg)

| Block | What happened | Tx |
|---|---|---|
| 2,321,941 | The owner puts 1.5 GNOT in the vault. The account has no seal yet | `tl3eohxvzZ4v/vByL4KF1OKW6o+kyaf3laLwNYW2seI=` |
| 2,321,942 | The thief, holding the account's real private key, asks for all of it. The vault makes every such request wait | `j2cktEtgIdT1oBVNauzFfE1Ax6+0Nbr9DTYtsSyN6Os=` |
| 2,321,943 | The thief seals the account to the thief's own keys. The signature is valid, so the chain accepts it | `pUnsS/8wzetSgW7pN8GpCcsOwXAObgKwLg8P2na/MdU=` |
| 2,321,944 | The owner commits to a proof of the seed phrase | `4xdIEvqOWf0D1U/z9PO04BLL1023gPrWs6P86HS/7f8=` |
| 2,321,952 | The owner shows the proof. The realm derives the address from it (BIP-32, in Gno) and throws the thief's seal out | `OeX7KXsG1e1OZ0ObXHVFYoFyhST3uVR2OvmkQNgXxbs=` |
| 2,321,953 | The thief's request is closed as [void](https://gno.land/r/g1ae4tram78uupm0zteed05hdq88f49sg52t5a26/coalvault:outflow/1). Nothing was paid | `B2xe8mBp7lKsA+JU9MFMFvFFM4JPxzYxCjPlceIZduc=` |
| 2,323,155 | The owner moves all 1.5 GNOT to a fresh address with a one-time key | `6TbkF4LKntu82EROhKvDKXS7781k0b3Wy6BqtrF+EHo=` |

Three more test accounts (one sealed by its owner first, one rescued with `Escalate` from another wallet, Rotate included) and every other mainnet transaction are in [gno/MAINNET.md](gno/MAINNET.md). 39 testnet transactions, including the attacks we tried, are in [gno/V4_LIVE_TEST.md](gno/V4_LIVE_TEST.md).

## Why it matters

gno.land's [LAWS.md](https://github.com/gnolang/gno/blob/master/docs/LAWS.md) has an advisory roadmap for a quantum break. Its first item:

> "Determine a protocol to register each account with two Merkle tree hash commits of at least 64 distinct Lamport signature public keys with one commit using only the sha256 hash function and the other commit using a different hash function family such as sha3 (Quantum Recovery Commit) that can be used to securely register/sign-for at least 64 new arbitrary (e.g. quantum-proof) public key bytes of any length determined in the future"

Coalmine is a working candidate for that protocol, both halves of it (shared with the Gno team in [gnolang/gno#6642](https://github.com/gnolang/gno/issues/6642)):

- **`coalseal` is the commit**: 64 one-time Lamport keys per account, under a SHA-256 root and a Keccak-256 root, readable by any realm.
- **`coalkeys` is the register/sign-for**: one one-time key signs in up to 128 new public keys of any length. On mainnet, 64 test keys, half of them ML-DSA-65 sized, took one signature and 1.38 GNOT of storage deposit (block 2,323,203, tx `4zVyOmtpdwJmbLUTcb3/gUI4rvMWO5TE5FilH4pBE/w=`).

It also answers a question the roadmap leaves open: **if registering only needs the current key, what stops a thief who has that key from registering first?** The roadmap's neighbour, [PR #6537](https://github.com/gnolang/gno/pull/6537), points at the answer: "account safety comes from a seed-based recovery fork, not a new key type."

**Why Lamport and not SLH-DSA?** Lamport signatures are hash-only, so a realm can verify one in pure Gno with `sha256` and `keccak` today, the registry can count each one-time key as used, and the signed message can name the chain, realm, account and key number. SLH-DSA is a fine scheme and is not what this project verifies on chain; `coalkeys` registers public keys of any scheme under a seal so the two can sit side by side.

## How it works

![How it works: seal in one transaction, the vault refuses the ordinary key and writes the caller into the Hall of Thieves, coins leave only on a one-time hash-based signature, the seed phrase is the court of appeal](docs/assets/how-it-works.svg)

| You want to | You do | Final after (mainnet) |
|---|---|---|
| Seal a healthy account | `SealWithKey`, one click. 24 new recovery words are made on your device | about 24 hours |
| Undo a thief's seal | `Commit`, then `SealWithXpub`: a proof derived from your seed phrase | about 80 minutes |
| Undo it when the thief drains the account's gas | `Escalate`, sent from any other wallet | about 80 minutes |
| Take coins out | `Spend` with a one-time key, to any address | at once |
| Register new, quantum-proof public keys | `coalkeys.Register`, up to 128 per signature | at once |
| Get a fresh set of 64 keys | `Rotate` | at once |

Only a **stronger** proof replaces a seal that is not final: key, then seed, then seed root. A thief with the key alone stays on the lowest step. Once a seal is final nothing replaces it except the owner's own `Rotate`.

### Seal lifecycle

![Seal lifecycle: no seal, provisional key seal, final after 21,600 blocks; or replaced by a seed proof, final after 1,200 blocks; a final seal can be rotated to a new epoch](docs/assets/seal-lifecycle.svg)

What the vault does while this is going on:

- A sealed account's ordinary key is refused from the first block, even before the seal is final. **Until the seal is final nobody can withdraw, the owner included**, so after a one-click seal the coins rest for about 24 hours.
- An account that never sealed still has a delay on withdrawals (about 80 minutes on mainnet). Seal inside it and the thief's pending request is void.
- `coalcanary3` is an account whose key nobody can know. It holds a 10 GNOT bounty on mainnet (block 2,334,182, tx `xFoYGYbgyErC2rtBIibYdB/OzzBoYTeKNPTSmxawTR8=`) and anyone can add to it. If someone ever signs for it, the curve is broken and the vault locks itself. The canary is a public signal, not a shield: it tells everyone, on chain, the moment secp256k1 is broken, and the vault then stops paying out on the ordinary-key path.

### Architecture

![Architecture: p/lamport2, p/bip32proof, p/sealcore and p/vaultcore4 feed r/coalseal and r/coalvault; r/coalvault, r/coaltips and r/coalkeys ask the registry; r/coalcanary3 is the tripwire; web app, rescue tool, relayer, verifier and watch tool are the off-chain clients](docs/assets/architecture.svg)

Namespace `g1ae4tram78uupm0zteed05hdq88f49sg52t5a26`, same names on both chains. There is no admin key, no upgrade switch and no pause.

| Path | Role |
|---|---|
| [`r/…/coalseal`](gno/r/coalseal) | The registry: SealWithKey, Commit, SealWithXpub, Escalate, Rotate, Authorize. Holds no coins, has no owner |
| [`r/…/coalvault`](gno/r/coalvault) | The vault: Deposit, Request, Settle, Spend, Hall of Thieves |
| [`r/…/coaltips`](gno/r/coaltips) | A tip jar, the smallest consumer |
| [`r/…/coalkeys`](gno/r/coalkeys) | New public keys of any scheme, signed in by a seal |
| [`r/…/coalcanary3`](gno/r/coalcanary3) | The canary |
| [`p/…/sealcore`](gno/p/sealcore), [`vaultcore4`](gno/p/vaultcore4) | Seal rules and vault state machine, testable without a chain |
| [`p/…/bip32proof`](gno/p/bip32proof), [`lamport2`](gno/p/lamport2) | secp256k1, BIP-32, HMAC-SHA512 and dual-tree Lamport in pure Gno |

## Screenshots

Taken from the live site on 17 December 2026.

| Home | Practice, no wallet |
|---|---|
| ![Home page](docs/assets/screens/home.webp) | ![Practice page](docs/assets/screens/practice.webp) |
| **For judges** | **Seal your account** |
| ![Judges page with live checks](docs/assets/screens/judges.webp) | ![Seal page in the app](docs/assets/screens/seal.webp) |
| **Hall of Thieves (mainnet)** | **On a phone** |
| ![Hall of Thieves table with two refused requests](docs/assets/screens/thieves.webp) | <img src="docs/assets/screens/phone-home.webp" alt="Home page on a phone" width="190"> <img src="docs/assets/screens/phone-practice.webp" alt="Practice page on a phone" width="190"> |

## Use it

- **Practice with no wallet** (testnet, about 5 minutes): https://coalmine-drab.vercel.app/practice. You play the thief and the owner. The relayer sends a few test GNOT to a throwaway account; it refuses mainnet.
- **Seal with Adena**: https://coalmine-drab.vercel.app/app/seal. One transaction; the site makes your 24 recovery words in the browser. If you would rather not, use the single-file [offline page](web/public/coalmine-offline.html): disconnect, then use that.
- **Rescue** (a thief sealed first): https://coalmine-drab.vercel.app/app/rescue, or the Go tool in [tools/rescue](tools/rescue/README.md), which runs the whole flow from a terminal, offline until it sends. No website, ours included, sees your seed.
- **Renew keys** (`Rotate`): https://coalmine-drab.vercel.app/app/renew
- **Register new public keys** (`coalkeys`): https://coalmine-drab.vercel.app/app/keys
- **Phone alerts**: [tools/watch](tools/watch/README.md) reads your account from the chain and tells you in plain English when it is sealed, re-sealed or refused. Three ways in: a scheduled GitHub workflow pushing to ntfy (works with the tab closed), a cron job on your own computer, or the watch panel on the site. No server of ours, no sign-up.

```
node tools/watch/watch.mjs --addr g1... [--net mainnet|onyx] [--ntfy <topic>] [--state <file>]
```

## For realm authors

Ask one question, or let the registry check the signature. [`coaltips`](gno/r/coaltips/coaltips.gno), 132 lines, is a complete example and inherits every seal users already made. The full guide is [INTEGRATE.md](INTEGRATE.md). A taste, from `Withdraw` in `coaltips`:

```go
	if !to.IsValid() || amount <= 0 {
		panic("Withdraw: valid destination and positive amount required")
	}
	if amount > BalanceOf(addr) {
		panic("Withdraw: insufficient jar balance")
	}
	coalseal.Authorize(cross(cur), addr, leaf, WithdrawPayload(to, amount), proof)
	jars.Set(string(addr), BalanceOf(addr)-amount)
	owed -= amount
```

The signed message names the chain, the registry, the calling realm, the account, both roots, the rotation, the key number and the payload. A signature for one realm is useless in another, and each key works once. To refuse the ordinary key of a sealed account, ask `coalseal.IsBound(caller)`.

## Numbers

### Cost, measured

| Call | Gas | Storage deposit |
|---|---|---|
| SealWithKey | 10M to 24M | 1.2 to 1.6 GNOT |
| SealWithXpub | 538M to 568M | 1.25 GNOT |
| Escalate | 812M to 818M | 1.25 GNOT |
| Spend | 31M to 33M | 0.35 GNOT |
| Rotate | 36M | 1.7 GNOT |
| Register 1 / 64 / 128 keys | 30M / 223M / 419M | 0.45 / 1.26 / 2.2 GNOT |

At 1 ugnot per 1,000 gas a seal costs about 0.02 GNOT in fees. The deposit is the chain's price for the bytes it stores. A seal stores about 15,700 bytes and nothing removes a seal, so treat the deposit as spent (the `coalseal` page on chain calls it "refundable-style" and "a few hundred bytes"; that text is wrong and, on mainnet, permanent).

`coalkeys`, measured on Onyx with one one-time key each ([gno/SPEC_KEYS.md](gno/SPEC_KEYS.md)):

| Call | Gas used | Storage deposit |
|---|---|---|
| Register 1 key | 29.6M | 0.45 GNOT |
| Register 64 keys (32 of them 1,952 bytes long) | 222.6M | 1.26 GNOT |
| Register 128 keys | 418.7M | 2.20 GNOT |
| Revoke the 128-key batch | 109.6M | 0.0007 GNOT |

### Tests, run on 17 December 2026

| Suite | Command | Passed |
|---|---|---|
| Gno, 9 packages | `gno test -v .` in each package, count of `--- PASS` | **217** (plus 4 attack filetests) |
| Go, `tools/rescue` | `go test ./... -v`, count of `--- PASS` | **54** (0 failed) |
| Web | `cd web && npx vitest run` | **104** in 12 files |

Gno, per package: lamport2 12, bip32proof 33, sealcore 49, vaultcore4 22, coalseal 36, coalvault 25, coaltips 11, coalkeys 27, coalcanary3 2. Total across the three suites: 375.

### Mutation testing

Every mutant of six packages was run, none sampled ([tools/mutate/README.md](tools/mutate/README.md)): **623 mutants, 579 killed, 7 do not compile, 34 equivalent (each with a written reason), 3 untestable** (session-key guards that `gno test` cannot create). Score **99.5%** (579 of 582). Zero real survivors: every survivor of the first run got a test.

### On chain

| | |
|---|---|
| Mainnet transactions in the run table | 23 ([gno/MAINNET.md](gno/MAINNET.md)), plus 3 failed `Escalate` attempts that paid their fees and are described there |
| Packages and realms on chain, identical to the repo | 9, file by file (verifier section `source`) |
| Verifier result | `SUMMARY mainnet: 49 PASS, 0 FAIL, 0 SKIP` |
| Canary bounty | 10 GNOT, block 2,334,182 |
| Windows (mainnet) | key seal final after 21,600 blocks (23.4 h at the measured 3.9 s per block); seed proof final after 1,200 blocks (78 min); vault delay 1,200 blocks |
| Testnet transactions, attacks included | 39 ([gno/V4_LIVE_TEST.md](gno/V4_LIVE_TEST.md)) |

## Run and test locally

From the repository root (Gno 1.8.1 and 1.9.0 are what CI uses; the exact steps are in [.github/workflows/ci.yml](.github/workflows/ci.yml)):

```
# Gno: every package, with the test count
for d in gno/p/lamport2 gno/p/bip32proof gno/p/sealcore gno/p/vaultcore4 gno/r/coalseal gno/r/coalvault gno/r/coaltips gno/r/coalkeys gno/r/coalcanary3; do (cd $d && gno test -v . | grep -c -- "--- PASS"); done

# Independent Go implementation of the signatures
cd tools/rescue && go test ./... -v

# Web app
cd web && npm ci && npm test && npm run build
cd web && npm run dev          # local site

# Relayer (testnet practice faucet)
cd relayer && npm ci && npm test

# Check the chain against this repository
node tools/verify/verify.mjs
node tools/verify/verify.mjs --net onyx
```

`tools/rescue` is an independent Go implementation of the same signatures: the Gno tests verify its output, and the browser code is checked byte for byte against it. The relayer only funds throwaway accounts for the practice run and refuses mainnet. Earlier versions (`coalqrc`, `coalmine3`, `coaltipjar`) are still on chain and superseded; new users should use the realms above.

## Security model: design choices and trade-offs

[SECURITY.md](SECURITY.md) has the full threat model. The short version, stated plainly.

**Who can appeal.** Accounts made from a seed phrase on the standard path `m/44'/118'/a'/0/i` (what Adena and gnokey create). An account imported from a raw private key has no seed to prove, so it can seal and spend with one-time keys but cannot use the seed appeal.

**What is protected.** Coins held by a realm that asks the registry `coalseal`: today `coalvault`, `coaltips` and `coalkeys`, and any realm of yours that calls `coalseal.IsBound` or `coalseal.Authorize`. From a holder of your ordinary private key (refused, and written into the Hall of Thieves) and from a future quantum attacker (one-time Lamport signatures need only SHA-256 and Keccak-256). The canary realm locks the vault if anyone ever signs for an account whose key nobody can know.

**No admin key, no pause, no upgrade.** That removes an operator as an attack surface. It also means we cannot fix a bug in deployed code; a fix would be a new realm that users move to.

**Design choices and what each one costs you**

| Choice | Why | What you need to know |
|---|---|---|
| A seal made with the key alone is provisional for about 24 hours (21,600 blocks) | Gives the real owner a window to answer a thief's seal with the seed phrase. This 24 h appeal window is deliberate | A thief's seal that you leave alone for 24 hours becomes final too. **Watch your account until your seal is final**: [tools/watch](tools/watch/README.md) (ntfy, a scheduled GitHub workflow, no account with us), or the watch panel on the site |
| Until a seal is final nobody can withdraw, the owner included | A provisional seal might be the thief's | After a one-click seal your coins rest for about 24 hours |
| Unsealed vault deposits wait about 80 minutes before a request pays (`W = 1200` blocks) | Time to seal and void a thief's request | If you never seal, a thief with your key who asks for your deposit is paid after that delay unless you seal inside it. The app asks you to seal before your first deposit |
| It guards coins held in realms that ask the registry | The seal is a rule inside realms, not a change to the chain | Coins left in your wallet are not protected. Move what you care about into such a realm |
| The seed proof is the appeal | Only the seed holder can derive the account's address from a seed | A seed phrase that leaks before your seal is final defeats it. After the seal is final, a leaked seed changes nothing for the sealed coins |
| The xpub rule | `SealWithXpub` publishes the account's extended public key. `Escalate` publishes the hardened `m/44'/118'` parent private key of every Cosmos-type account of that seed | With one leaked key an xpub opens the other addresses of the same wallet account, so move those first; after `Escalate`, move everything. A normal one-click seal reveals neither. **Never export or share your account's xpub**: some wallets offer it as a harmless watch-only export, but here it is part of the appeal, and a thief who has both your ordinary key and your xpub can make the same seed proof you can |
| One-time keys come from 24 new recovery words | They are independent of the wallet seed | Lose the 24 recovery words and a final seal cannot be spent. Nobody can reset it, us included |
| Storage is paid up front | The chain charges for the bytes it stores | A seal stores about 15.7 KB, costs about 1.2 to 1.6 GNOT of deposit and nothing removes it. The on-chain `coalseal` home text says "a small refundable-style storage deposit for the few hundred bytes it stores"; that is wrong, and the package is immutable on mainnet, so the text stays. This README and the app state the true figures |
| Self-reviewed, not third-party audited | Three adversarial review rounds during the build found real holes; each one is fixed and kept as a test with the attack reversed ([gno/BUILD_V4.md](gno/BUILD_V4.md)) | That is our own process, not an audit. On top of it: mutation testing at 99.5% ([tools/mutate](tools/mutate/README.md)), a 10 GNOT public bounty on the canary, and a read-only verifier anyone can run. Treat mainnet as you would unaudited code |

### If your key leaks: what to do

1. **Your account is sealed and final:** nothing to do for the sealed coins. Move what is left in the wallet.
2. **Not sealed yet, and the account still has gas:** seal now (`SealWithKey`), then answer any thief's seal with `SealWithXpub` from the account itself. Send both right away; a sweeper bot may empty the account.
3. **The thief keeps the account empty:** from any other wallet, send `Commit`, then `Escalate` a few blocks later. The account itself sends nothing. This publishes the parent private key of every Cosmos-type account of that seed, so move all of them afterwards. Tested on mainnet, account 4 in [gno/MAINNET.md](gno/MAINNET.md).
4. **Either way, act within about 24 hours** of the thief's seal. [tools/watch](tools/watch) can push the alert to your phone.

## Closest projects

| | What it does | Signed by / how you recover | If a thief with the key acts first |
|---|---|---|---|
| [RootLatch](https://github.com/HuydZzz/RootLatch) | registers two roots over 64 Lamport keys | the account's current key | its README describes no way back |
| [Sequoia](https://github.com/UranusLin/sequoia) | registers SLH-DSA identities | the account's current key (it also has identities with no account) | its README describes no way back |
| [Lockr](https://github.com/Fanreza/lockr) | passkey smart accounts | recovery by trusted guardians after a 24 h timelock | not examined here |
| [Cachet](https://github.com/mrnetwork0001/cachet) | sends GNOT to an email address | email-triggered recovery vault with a 1 to 30 day delay | not examined here |
| **Coalmine** | registers two roots over 64 Lamport keys on an account you already have | the account's current key, and the seed phrase as the appeal | the thief's seal is provisional, and the seed phrase replaces it |

Lockr and Cachet start from different accounts (a passkey account, an email address) and recover through people or an inbox; Coalmine seals the ordinary account and recovers from the seed phrase alone. We did not run their code. Their keys could live next to ours: `coalkeys` registers a public key of any scheme under a seal.

## Who built it, and the history

Built by DEVMO ([mohamedwael201193](https://github.com/mohamedwael201193)) for the Gnome Tavern hackathon. The design decisions, mainnet runs and submission are DEVMO's; AI coding assistants helped write and review code and docs, and some early commits carry an assistant as author. This repository starts on 15 December 2026 with commits that bring in work done earlier in the hackathon window in a local copy, whose history was not kept. Superseded versions v1 to v3 are in [legacy/](legacy/); v3 is still on chain.

## License

MIT, see [LICENSE](LICENSE).
