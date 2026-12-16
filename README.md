# Coalmine

**If your key leaks, sealed coins stay. If a thief seals your account first, your seed phrase takes the account back.**

Put coins in the Coalmine vault and seal your gno.land account to a second set of keys that a quantum computer cannot break. After the seal, the account's ordinary private key moves nothing in any realm that asks the registry: the request is refused and the caller is written into the Hall of Thieves. Coins leave only on a one-time, hash-based signature.

Sealing is **one transaction from your wallet**, plus 24 new recovery words to write down. Your seed phrase is not used, shown or typed anywhere. It stays in the drawer as the court of appeal, for the day someone else seals your account before you do.

Live on **gno.land mainnet** (`gnoland-1`) and on the Onyx testnet.

| | |
|---|---|
| App | https://coalmine-drab.vercel.app |
| Try it with no wallet, about 5 minutes | https://coalmine-drab.vercel.app/practice |
| Page for judges | https://coalmine-drab.vercel.app/judges |
| Check every claim | [JUDGES.md](JUDGES.md), and `node tools/verify/verify.mjs` (Node 18+, no install, read-only; `--net onyx` for testnet) |
| Threat model and limits | [SECURITY.md](SECURITY.md) |
| Use it from your own realm (guide, tested example, paste-to-your-AI prompt) | [INTEGRATE.md](INTEGRATE.md) |
| Mutation testing: 623 mutants, 579 killed, 0 unexplained survivors | [tools/mutate/README.md](tools/mutate/README.md) |
| Registry on mainnet | https://gno.land/r/g1ae4tram78uupm0zteed05hdq88f49sg52t5a26/coalseal |
| Vault on mainnet | https://gno.land/r/g1ae4tram78uupm0zteed05hdq88f49sg52t5a26/coalvault |

## The first thing to check: a thief went first, and got nothing

Mainnet, 16 December 2026, 1.5 real GNOT at stake. The theft was stopped inside one minute; the coins left for a safe address once the owner's seal was final. Both roles were ours; the account [`g14fvejyq9vt8fgmkm4z2anc7tzy4adztdewyjrf`](https://gno.land/r/g1ae4tram78uupm0zteed05hdq88f49sg52t5a26/coalvault:account/g14fvejyq9vt8fgmkm4z2anc7tzy4adztdewyjrf), its key and the transactions are real.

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

## Why this exists

gno.land's [LAWS.md](https://github.com/gnolang/gno/blob/master/docs/LAWS.md) has an advisory roadmap for a quantum break. Its first item:

> "Determine a protocol to register each account with two Merkle tree hash commits of at least 64 distinct Lamport signature public keys with one commit using only the sha256 hash function and the other commit using a different hash function family such as sha3 (Quantum Recovery Commit) that can be used to securely register/sign-for at least 64 new arbitrary (e.g. quantum-proof) public key bytes of any length determined in the future"

Coalmine is a working candidate for that protocol, both halves of it (shared with the Gno team in [gnolang/gno#6642](https://github.com/gnolang/gno/issues/6642)):

- **`coalseal` is the commit**: 64 one-time Lamport keys per account, under a SHA-256 root and a Keccak-256 root, readable by any realm.
- **`coalkeys` is the register/sign-for**: one one-time key signs in up to 128 new public keys of any length. On mainnet, 64 test keys, half of them ML-DSA-65 sized, took one signature and 1.38 GNOT of storage deposit (block 2,323,203, tx `4zVyOmtpdwJmbLUTcb3/gUI4rvMWO5TE5FilH4pBE/w=`).

It also answers a question the roadmap leaves open: **if registering only needs the current key, what stops a thief who has that key from registering first?** The roadmap's neighbour, [PR #6537](https://github.com/gnolang/gno/pull/6537), points at the answer: "account safety comes from a seed-based recovery fork, not a new key type."

## How it works

| You want to | You do | Final after (mainnet) |
|---|---|---|
| Seal a healthy account | `SealWithKey`, one click. 24 new recovery words are made on your device | about 24 hours |
| Undo a thief's seal | `Commit`, then `SealWithXpub`: a proof derived from your seed phrase | about 80 minutes |
| Undo it when the thief drains the account's gas | `Escalate`, sent from any other wallet | about 80 minutes |
| Take coins out | `Spend` with a one-time key, to any address | at once |
| Register new, quantum-proof public keys | `coalkeys.Register`, up to 128 per signature | at once |
| Get a fresh set of 64 keys | `Rotate` | at once |

Only a **stronger** proof replaces a seal that is not final: key, then seed, then seed root. A thief with the key alone stays on the lowest step. Once a seal is final nothing replaces it except the owner's own `Rotate`.

What the vault does while this is going on:

- A sealed account's ordinary key is refused from the first block, even before the seal is final. **Until the seal is final nobody can withdraw, the owner included**, so after a one-click seal the coins rest for about 24 hours.
- An account that never sealed still has a delay on withdrawals (about 80 minutes on mainnet). Seal inside it and the thief's pending request is void.
- `coalcanary3` is an account whose key nobody can know. It holds a 10 GNOT bounty on mainnet (block 2,334,182, tx `xFoYGYbgyErC2rtBIibYdB/OzzBoYTeKNPTSmxawTR8=`) and anyone can add to it. If someone ever signs for it, the curve is broken and the vault locks itself.

## Closest projects

| | What it does | Signed by / how you recover | If a thief with the key acts first |
|---|---|---|---|
| [RootLatch](https://github.com/HuydZzz/RootLatch) | registers two roots over 64 Lamport keys | the account's current key | its README describes no way back |
| [Sequoia](https://github.com/UranusLin/sequoia) | registers SLH-DSA identities | the account's current key (it also has identities with no account) | its README describes no way back |
| [Lockr](https://github.com/Fanreza/lockr) | passkey smart accounts | recovery by trusted guardians after a 24 h timelock | not examined here |
| [Cachet](https://github.com/mrnetwork0001/cachet) | sends GNOT to an email address | email-triggered recovery vault with a 1 to 30 day delay | not examined here |
| **Coalmine** | registers two roots over 64 Lamport keys on an account you already have | the account's current key, and the seed phrase as the appeal | the thief's seal is provisional, and the seed phrase replaces it |

Lockr and Cachet start from different accounts (a passkey account, an email address) and recover through people or an inbox; Coalmine seals the ordinary account and recovers from the seed phrase alone. We did not run their code.

**Why Lamport and not SLH-DSA?** Lamport signatures are hash-only, so a realm can verify one in pure Gno with `sha256` and `keccak` today, the registry can count each one-time key as used, and the signed message can name the chain, realm, account and key number. SLH-DSA is a fine scheme and is not what this project verifies on chain; `coalkeys` registers public keys of any scheme under a seal so the two can sit side by side.

Their keys could live next to ours: `coalkeys` registers a public key of any scheme under a seal.

## Use it from your realm

Ask one question, or let the registry check the signature. [`coaltips`](gno/r/coaltips/coaltips.gno), 132 lines, is a complete example and inherits every seal users already made.

```go
import "gno.land/r/g1ae4tram78uupm0zteed05hdq88f49sg52t5a26/coalseal"

// refuse the ordinary key of a sealed account
if coalseal.IsBound(caller) { panic("sealed: use a one-time key") }

// or accept a one-time key. Panics unless the proof is valid, so a forgotten check cannot pay anyone.
coalseal.Authorize(cross(cur), addr, leaf, "withdraw:"+to.String()+":"+amount, proof)
```

The signed message names the chain, the registry, the calling realm, the account, both roots, the rotation, the key number and the payload. A signature for one realm is useless in another, and each key works once.

## Realms and packages

Namespace `g1ae4tram78uupm0zteed05hdq88f49sg52t5a26`, same names on both chains.

| Path | Role |
|---|---|
| [`r/…/coalseal`](gno/r/coalseal) | The registry: SealWithKey, Commit, SealWithXpub, Escalate, Rotate, Authorize. Holds no coins, has no owner |
| [`r/…/coalvault`](gno/r/coalvault) | The vault: Deposit, Request, Settle, Spend, Hall of Thieves |
| [`r/…/coaltips`](gno/r/coaltips) | A tip jar, the smallest consumer |
| [`r/…/coalkeys`](gno/r/coalkeys) | New public keys of any scheme, signed in by a seal |
| [`r/…/coalcanary3`](gno/r/coalcanary3) | The canary |
| [`p/…/sealcore`](gno/p/sealcore), [`vaultcore4`](gno/p/vaultcore4) | Seal rules and vault state machine, testable without a chain |
| [`p/…/bip32proof`](gno/p/bip32proof), [`lamport2`](gno/p/lamport2) | secp256k1, BIP-32, HMAC-SHA512 and dual-tree Lamport in pure Gno |

There is no admin key, no upgrade switch and no pause.

## Cost, measured

| Call | Gas | Storage deposit |
|---|---|---|
| SealWithKey | 10M to 24M | 1.2 to 1.6 GNOT |
| SealWithXpub | 538M to 568M | 1.25 GNOT |
| Escalate | 812M to 818M | 1.25 GNOT |
| Spend | 31M to 33M | 0.35 GNOT |
| Rotate | 36M | 1.7 GNOT |
| Register 1 / 64 / 128 keys | 30M / 223M / 419M | 0.45 / 1.26 / 2.2 GNOT |

At 1 ugnot per 1,000 gas a seal costs about 0.02 GNOT in fees. The deposit is the chain's price for the bytes it stores. A seal stores about 15,700 bytes and nothing removes a seal, so treat the deposit as spent (the `coalseal` page on chain calls it "refundable-style" and "a few hundred bytes"; that text is wrong and, on mainnet, permanent).

## If your key leaks: what to do

1. **Your account is sealed and final:** nothing to do for the sealed coins. Move what is left in the wallet.
2. **Not sealed yet, and the account still has gas:** seal now (`SealWithKey`), then answer any thief's seal with `SealWithXpub` from the account itself. Send both right away; a sweeper bot may empty the account.
3. **The thief keeps the account empty:** from any other wallet, send `Commit`, then `Escalate` a few blocks later. The account itself sends nothing. This publishes the parent key of every Cosmos-type account of that seed, so move all of them afterwards. Tested on mainnet, account 4 in [gno/MAINNET.md](gno/MAINNET.md).
4. **Either way, act within about 24 hours** of the thief's seal. [tools/watch](tools/watch) can push the alert to your phone.

## Limits you should know

- **Watch your account until your seal is final.** A thief's seal that you leave alone for 24 hours becomes final too. Get a push on your phone when anything changes: [tools/watch](tools/watch) (ntfy, a scheduled GitHub workflow, no account with us), or the watch panel on the site.
- **It guards coins held in realms that ask the registry**, not coins left in the wallet.
- **A seed phrase that leaks before your seal is final defeats it.** After the seal is final, a leaked seed changes nothing for the sealed coins.
- **The seed proof reveals something.** `SealWithXpub` publishes the account's extended public key. Together with one leaked key, that opens the other addresses of the same wallet account, so move those first. `Escalate` reveals the parent key of all Cosmos-type accounts of that seed, so move everything afterwards. A normal one-click seal reveals neither.
- **Never export or share your account's extended public key (xpub).** Some wallets offer it as a harmless watch-only export. Here it is part of the appeal: a thief who has both your ordinary key and your xpub can make the same seed proof you can.
- **Lose the 24 recovery words and a final seal cannot be spent.** Nobody can reset it, including us.
- **Not audited by a third party.** Three adversarial reviews during the build found real holes; each one is fixed and kept as a test ([gno/BUILD_V4.md](gno/BUILD_V4.md)).

## Run and test

```
for d in gno/p/lamport2 gno/p/bip32proof gno/p/sealcore gno/p/vaultcore4 gno/r/coalseal gno/r/coalvault gno/r/coaltips gno/r/coalkeys gno/r/coalcanary3; do (cd $d && gno test .); done
cd tools/rescue && go test ./...
cd web && npm ci && npm test && npm run build
cd relayer && npm ci && npm test
```

`tools/rescue` is an independent Go implementation of the same signatures: the Gno tests verify its output, and the browser code is checked byte for byte against it. It also runs the whole flow from a terminal, offline until it sends.

The site makes your recovery words in the browser. If you would rather not, download the single-file [offline page](web/public/coalmine-offline.html), disconnect, and use that. The relayer only funds throwaway accounts for the practice run and refuses mainnet.

Earlier versions (`coalqrc`, `coalmine3`, `coaltipjar`) are still on chain and superseded. New users should use the realms above.

## Who built it, and the history

Built by DEVMO ([mohamedwael201193](https://github.com/mohamedwael201193)) for the Gnome Tavern hackathon. The design decisions, mainnet runs and submission are DEVMO's; AI coding assistants helped write and review code and docs, and some early commits carry an assistant as author. This repository starts on 15 December 2026 with commits that bring in work done earlier in the hackathon window in a local copy, whose history was not kept. Superseded versions v1 to v3 are in [legacy/](legacy/); v3 is still on chain.

## License

MIT, see [LICENSE](LICENSE).
