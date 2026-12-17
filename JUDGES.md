# For judges

Every claim here can be checked in a few minutes. Source: https://github.com/mohamedwael201193/coalmine. The mainnet realms run fully on chain: no backend, relayer, oracle, or keeper (the only server is a testnet-only faucet for the no-wallet practice run, and it refuses mainnet). Network: gno.land mainnet `gnoland-1`, namespace `g1ae4tram78uupm0zteed05hdq88f49sg52t5a26` (called `A` below).

## One minute

1. Run `node tools/verify/verify.mjs` (Node 18+, no install, read-only). It checks the source on chain, every mainnet transaction in [gno/MAINNET.md](gno/MAINNET.md), and that the thief's destination holds nothing. A `meaning` section also reads the live state through `vm/qeval` and `vm/qrender` (outflow 1 void and unpaid, the four seals and their kinds, account 3 at epoch 1, 64 registered keys, canary escrow of at least 10 GNOT and not demonstrated, the vault fully backed); a seal that is not final yet shows as WAIT, not FAIL.
2. Open the [practice page](https://coalmine-drab.vercel.app/practice). No wallet; about 3 to 4 minutes. You play the thief and the owner on a test chain.
3. Read the [Hall of Thieves](https://gno.land/r/g1ae4tram78uupm0zteed05hdq88f49sg52t5a26/coalvault:thieves) on mainnet: the refused requests are on chain.

## The mainnet proof

Account [`g14fvejyq9vt8fgmkm4z2anc7tzy4adztdewyjrf`](https://gno.land/r/g1ae4tram78uupm0zteed05hdq88f49sg52t5a26/coalvault:account/g14fvejyq9vt8fgmkm4z2anc7tzy4adztdewyjrf), 1.5 GNOT, 16 December 2026. Both roles (owner, thief) are ours.

| Block | What happened | Tx |
|---|---|---|
| 2,321,941 | Owner deposits 1.5 GNOT, no seal yet | `tl3eohxvzZ4v/vByL4KF1OKW6o+kyaf3laLwNYW2seI=` |
| 2,321,942 | Thief, with the real key, requests all of it | `j2cktEtgIdT1oBVNauzFfE1Ax6+0Nbr9DTYtsSyN6Os=` |
| 2,321,943 | Thief seals the account to the thief's keys | `pUnsS/8wzetSgW7pN8GpCcsOwXAObgKwLg8P2na/MdU=` |
| 2,321,944 | Owner commits to a seed proof (reveals nothing yet) | `4xdIEvqOWf0D1U/z9PO04BLL1023gPrWs6P86HS/7f8=` |
| 2,321,952 | Owner's seed proof replaces the thief's seal | `OeX7KXsG1e1OZ0ObXHVFYoFyhST3uVR2OvmkQNgXxbs=` |
| 2,321,953 | Thief's request is void, 0 paid | `B2xe8mBp7lKsA+JU9MFMFvFFM4JPxzYxCjPlceIZduc=` |
| 2,323,155 | Owner moves all 1.5 GNOT out with a one-time key | `6TbkF4LKntu82EROhKvDKXS7781k0b3Wy6BqtrF+EHo=` |

The verifier looks each of these up by hash on `rpc.gno.land`. The thief's destination `g1exu0fp83jnuaxen8rznry32zqawd8dcxq7j0as` has received nothing.

## By criterion

**Technical (40)**
- Secp256k1, BIP-32 and HMAC-SHA512 in pure Gno, so a realm can check "this proof comes from the seed behind this address": [`p/bip32proof`](gno/p/bip32proof), [`p/lamport2`](gno/p/lamport2) (dual SHA-256 and Keccak-256 Lamport trees).
- State machines testable without a chain: [`p/sealcore`](gno/p/sealcore) (seal rules) and [`p/vaultcore4`](gno/p/vaultcore4); realms on top: [`coalseal`](https://gno.land/r/g1ae4tram78uupm0zteed05hdq88f49sg52t5a26/coalseal), [`coalvault`](https://gno.land/r/g1ae4tram78uupm0zteed05hdq88f49sg52t5a26/coalvault), [`coaltips`](https://gno.land/r/g1ae4tram78uupm0zteed05hdq88f49sg52t5a26/coaltips), [`coalkeys`](https://gno.land/r/g1ae4tram78uupm0zteed05hdq88f49sg52t5a26/coalkeys).
- Source on chain equals source in the repo, file by file (verifier, section `source`). Independent Go implementation of the signatures in [`tools/rescue`](tools/rescue); the Gno tests and the browser code are checked against its output.
- Three adversarial reviews, each attack kept as a test with the expectation reversed: [gno/BUILD_V4.md](gno/BUILD_V4.md). Measured gas per call: [README](README.md#cost-measured).
- Mutation testing of nine packages (`p/lamport2`, `p/bip32proof`, `p/sealcore`, `p/vaultcore4`, `r/coalseal`, `r/coalvault`, `r/coaltips`, `r/coalkeys`, `r/coalcanary3`), every mutant run, none sampled: 930 mutants, 866 killed, 10 do not compile, 54 survive; of those, 51 are equivalent (reasoned one by one) and 3 need a session key that `gno test` cannot create. Score 866 of 869 (99.7%). The new tests are in `mutation_extra_test.gno` files and filetests, none deployed; no deployed code changed. Method, per-package table and limits: [tools/mutate/README.md](tools/mutate/README.md); reproduce with `python tools/mutate/mutate.py --max 0 <pkg>`.
- A tested integration kit for other realms (a 23-line consumer that runs against the local registry, and a prompt to paste to an AI coding assistant): [INTEGRATE.md](INTEGRATE.md).

**User appeal (20)**
- One transaction seals an account; the seed phrase is never typed into the site. [Practice page](https://coalmine-drab.vercel.app/practice), no wallet, about 3 to 4 minutes.
- A Hall of Thieves that names refused callers: [mainnet page](https://gno.land/r/g1ae4tram78uupm0zteed05hdq88f49sg52t5a26/coalvault:thieves).
- Single-file [offline page](web/public/coalmine-offline.html) for people who do not want to trust the site with their recovery words.
- Costs are stated up front, including the ones that sting: [README, Cost](README.md#cost-measured), [SECURITY.md](SECURITY.md).

**Creativity (20)**
- Answers the first item of gno.land's own quantum roadmap ([LAWS.md](https://github.com/gnolang/gno/blob/master/docs/LAWS.md)): `coalseal` is the commit of 64 Lamport keys, `coalkeys` is the register ([README](README.md#why-it-matters)). On mainnet, 64 test keys signed in with one signature: block 2,323,203, tx `4zVyOmtpdwJmbLUTcb3/gUI4rvMWO5TE5FilH4pBE/w=`.
- The open question there, "what stops a thief who has the key from registering first?", is answered with the seed phrase as the court of appeal, shown live above.
- `coalcanary3`: an account whose key nobody can know; if someone signs for it, the vault locks itself ([README](README.md#how-it-works)).

**Docs and demo (20)**
- [README](README.md), [SPEC_V4.md](gno/SPEC_V4.md), [BUILD_V4.md](gno/BUILD_V4.md), [SPEC_KEYS.md](gno/SPEC_KEYS.md).
- Every mainnet transaction, with gas: [gno/MAINNET.md](gno/MAINNET.md). 39 testnet transactions including the attacks we tried: [gno/V4_LIVE_TEST.md](gno/V4_LIVE_TEST.md).
- Verifier: `node tools/verify/verify.mjs [--net onyx]`. Judges page in the app: https://coalmine-drab.vercel.app/judges.

## Verifier, last run (17 December 2026)

```
node tools/verify/verify.mjs            SUMMARY mainnet: 60 PASS, 0 FAIL, 0 SKIP, 1 WAIT
node tools/verify/verify.mjs --net onyx SUMMARY onyx: 10 PASS, 0 FAIL, 3 SKIP
```

The 3 skips on Onyx are the mainnet transaction table, the mainnet thief address, and the state-meaning checks of the mainnet accounts. Exit code is 1 on any FAIL.

## Test counts

| Suite | Command | Result |
|---|---|---|
| Gno, 9 packages | from `gno/`, each package: `gno test -v .`, count `--- PASS` lines | 240 (lamport2 12, bip32proof 42, sealcore 49, vaultcore4 22, coalseal 36, coalvault 25, coaltips 15, coalkeys 27, coalcanary3 12) |
| Go, `tools/rescue` | `go test ./... -v`, count `--- PASS` lines | 54 passed, 0 failed |
| Web | `cd web && npx vitest run` | 113 tests in 13 files passed |

## Honest limits

Short version: not third-party audited; coins left in a wallet are not protected; a thief who seals first and is ignored for about 24 hours wins; unsealed vault deposits wait only about 80 minutes; the on-chain `coalseal` text understates storage cost. Full threat model: [SECURITY.md](SECURITY.md).
