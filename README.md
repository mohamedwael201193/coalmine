# Coalmine

**If your key leaks, your coins stay. If a thief locks you out first, your seed phrase takes the account back.**

Coalmine seals a gno.land account to a second set of keys that a quantum computer cannot break. After the seal, the account's ordinary private key moves nothing in any realm that asks the registry: the request is refused and the caller is written into the Hall of Thieves. Coins leave only on a one-time, hash-based signature.

Sealing is **one transaction from your wallet**. Your seed phrase is not used, shown or typed anywhere. It stays in the drawer as the court of appeal, for the day someone else seals your account before you do.

Live on **gno.land mainnet** (`gnoland-1`) and on the Onyx testnet.

| | |
|---|---|
| App | https://coalmine-drab.vercel.app |
| Try it with no wallet, about 2 minutes | https://coalmine-drab.vercel.app/practice |
| Page for judges | https://coalmine-drab.vercel.app/judges |
| Registry on mainnet | https://gno.land/r/g1ae4tram78uupm0zteed05hdq88f49sg52t5a26/coalseal |
| Vault on mainnet | https://gno.land/r/g1ae4tram78uupm0zteed05hdq88f49sg52t5a26/coalvault |

## The first thing to check: a thief got there first, and lost

Four mainnet transactions, 16 December 2026, on a test account of ours (`g10slpt6ytpsmcauvyvcp8hg8krce89uqenj94wr`):

1. **Block 2,321,097.** The "thief" holds the account's real private key and seals the account to the thief's own keys. The chain accepts it: the signature is valid. Tx `aFhQEK7maR+2TP/u59hhN+C0bPi3L6c08OnrhrezdTk=`
2. **Block 2,321,098.** The owner commits to a proof of the seed phrase. Tx `H5vYBKp4hBRsuAe544rc8UA9yR6bDtAcdzpCVKa1tik=`
3. **Block 2,321,108.** The owner shows the proof. The realm derives the address from it on chain (BIP-32, in Gno) and replaces the thief's seal with the owner's. Tx `xxZ63+eaSEGw+QWZfi5bK6ITxoxBEQjr5lJl2hjOlEQ=`
4. **Block 2,321,418.** The thief, still holding the real key, asks the vault for everything. The transaction succeeds, nothing is paid, and the attempt is on the [public list](https://gno.land/r/g1ae4tram78uupm0zteed05hdq88f49sg52t5a26/coalvault:thieves). Tx `2HT+rX1jtwPW2fjav2SXmtWhjUq602gJF4TwwNMtwvY=`

Read the result from the node yourself:

```
gnokey query vm/qrender -data "gno.land/r/g1ae4tram78uupm0zteed05hdq88f49sg52t5a26/coalseal:account/g10slpt6ytpsmcauvyvcp8hg8krce89uqenj94wr" -remote https://rpc.gno.land:443
```

All mainnet transactions are in [gno/MAINNET.md](gno/MAINNET.md). 39 testnet transactions, including every attack we tried, are in [gno/V4_LIVE_TEST.md](gno/V4_LIVE_TEST.md).

## Why this exists

gno.land's own [LAWS.md](https://github.com/gnolang/gno/blob/master/docs/LAWS.md) plans for a quantum break:

> "Determine a protocol to register each account with two Merkle tree hash commits of at least 64 distinct Lamport signature public keys with one commit using only the sha256 hash function and the other commit using a different hash function family such as sha3 (Quantum Recovery Commit)…"

It also lets GovDAO freeze accounts that have no such commit. In [PR #6537](https://github.com/gnolang/gno/pull/6537) the direction is stated: "account safety comes from a seed-based recovery fork, not a new key type."

`coalseal` is that registry, usable now: 64 one-time Lamport keys under a SHA-256 root and a Keccak-256 root, readable by any realm. It also answers the question the plan leaves open: **if registering only needs the current key, what stops a thief who has the key from registering first?**

## How it works

| You want to | You do | Final after (mainnet) |
|---|---|---|
| Seal a healthy account | `SealWithKey`, one click. 24 new recovery words are made on your device | about 24 hours |
| Undo a thief's seal | `Commit`, then `SealWithXpub`: a proof derived from your seed phrase | about 80 minutes |
| Undo it when the thief drains the account's gas | `Escalate`, sent from any other wallet | about 80 minutes |
| Take coins out | `Spend` with a one-time key, to any address | at once |
| Get a fresh set of 64 keys | `Rotate` | at once |

Only a **stronger** proof replaces a seal that is not final: key, then seed, then seed root. A thief with the key alone stays on the lowest step. Once a seal is final nothing replaces it except the owner's own `Rotate`.

What the vault does while this is going on:

- A sealed account's ordinary key is refused from the first block, even before the seal is final.
- An account that never sealed still has a delay on withdrawals (about 80 minutes on mainnet). Seal inside it and the thief's pending request is void.
- `coalcanary3` offers a bounty on a key nobody can know. If someone ever signs for it, the curve is broken and the vault locks itself.

## Compared with a plain recovery key

| | If the key already leaked and the thief registers first |
|---|---|
| A recovery key registered by the account's current key | the thief's registration stands |
| **Coalmine** | the thief's registration is provisional, and the seed phrase overturns it |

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
| [`r/…/coalcanary3`](gno/r/coalcanary3) | The canary |
| [`p/…/sealcore`](gno/p/sealcore), [`vaultcore4`](gno/p/vaultcore4) | Seal rules and vault state machine, testable without a chain |
| [`p/…/bip32proof`](gno/p/bip32proof), [`lamport2`](gno/p/lamport2) | secp256k1, BIP-32, HMAC-SHA512 and dual-tree Lamport in pure Gno |

There is no admin key, no upgrade switch and no pause.

## Cost, measured

| Call | Gas | Storage deposit |
|---|---|---|
| SealWithKey | 10M to 19M | 1.2 to 1.6 GNOT |
| SealWithXpub | 538M to 545M | 1.25 GNOT |
| Escalate | 812M | 1.25 GNOT |
| Spend | 31M to 33M | 0.35 GNOT |
| Rotate | 36M | 1.7 GNOT |

At 1 ugnot per 1,000 gas a seal costs about 0.02 GNOT in fees. The deposit is the chain's price for the bytes it stores.

## Limits you should know

- **Watch your account until your seal is final.** A thief's seal that you leave alone for 24 hours becomes final too.
- **It guards coins held in realms that ask the registry**, not coins left in the wallet.
- **A seed phrase that leaks before your seal is final defeats it.** After the seal is final, a leaked seed changes nothing for the sealed coins.
- **The seed proof reveals something.** `SealWithXpub` publishes the account's extended public key. Together with one leaked key, that opens the other addresses of the same wallet account, so move those first. `Escalate` reveals the parent key of all Cosmos-type accounts of that seed, so move everything afterwards. A normal one-click seal reveals neither.
- **Lose the 24 recovery words and a final seal cannot be spent.** Nobody can reset it, including us.
- **Not audited by a third party.** Three adversarial reviews during the build found real holes; each one is fixed and kept as a test ([gno/BUILD_V4.md](gno/BUILD_V4.md)).

## Run and test

```
for d in gno/p/lamport2 gno/p/bip32proof gno/p/sealcore gno/p/vaultcore4 gno/r/coalseal gno/r/coalvault gno/r/coaltips gno/r/coalcanary3; do (cd $d && gno test .); done
cd tools/rescue && go test ./...
cd web && npm ci && npm test && npm run build
cd relayer && npm ci && npm test
```

`tools/rescue` is an independent Go implementation of the same signatures: the Gno tests verify its output, and the browser code is checked byte for byte against it. It also runs the whole flow from a terminal, offline until it sends.

The site makes your recovery words in the browser. If you would rather not, download the single-file [offline page](web/public/coalmine-offline.html), disconnect, and use that. The relayer only funds throwaway accounts for the practice run and refuses mainnet.

Earlier versions (`coalqrc`, `coalmine3`, `coaltipjar`) are still on chain and superseded. New users should use the realms above.

## License

MIT, see [LICENSE](LICENSE).
