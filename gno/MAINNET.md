# Mainnet deployment (gnoland-1)

Deployer and namespace `A`: `g1ae4tram78uupm0zteed05hdq88f49sg52t5a26`. RPC `https://rpc.gno.land:443`, package review board https://gpas.gno.land. Every source file on chain is identical to the file in `gno/` (compared with `vm/qfile` on 2026-12-16).

## v4, current

| Path | Submit tx | Enabled (UTC) |
|---|---|---|
| `gno.land/p/A/lamport2` | `VSlpkVmjZp6T7H/80MgkLHX4SUI+DD0uRhBLVywAirE=` | 2026-12-16 04:44 |
| `gno.land/p/A/vaultcore4` | `DKxZd7tFDHCjebhqJj0nwiPjYG/PUacOylZKAPS7efY=` | 2026-12-16 04:44 |
| `gno.land/p/A/sealcore` | `D1rFBXUjqoyChKOPBJTbNgjLHLk4yxqhfKpuLmvypGc=` | 2026-12-16 05:45 |
| [`gno.land/r/A/coalseal`](https://gno.land/r/g1ae4tram78uupm0zteed05hdq88f49sg52t5a26/coalseal) | `wxSLEJOv67mKV2eUvsE4pnq6Ld1URDlvFJdF2s8AT4Q=` | 2026-12-16 06:45 |
| [`gno.land/r/A/coalvault`](https://gno.land/r/g1ae4tram78uupm0zteed05hdq88f49sg52t5a26/coalvault) | `oeC4vvDEKw3f6/H1O2md0ujIlpUQ5JZdV5yWHcMJriQ=` | 2026-12-16 07:46 |
| [`gno.land/r/A/coaltips`](https://gno.land/r/g1ae4tram78uupm0zteed05hdq88f49sg52t5a26/coaltips) | `gfrGSheNnQK4f8Y7nzhG/oRo5T9DVQtHPW+tWIt3B/Y=` | 2026-12-16 07:46 |

| [`gno.land/r/A/coalkeys`](https://gno.land/r/g1ae4tram78uupm0zteed05hdq88f49sg52t5a26/coalkeys) | `4eLkc0fT7QR+pEWxy207+/UcKDsM6k/UMzHZtr8GOIM=` | 2026-12-16 09:42 |

It reuses `p/A/bip32proof` and `r/A/coalcanary3` from v3. Windows: key seal final after 21,600 blocks (23.4 hours at the measured 3.9 s per block), seed proof final after 1,200 blocks (78 minutes), vault delay 1,200 blocks.

## Mainnet run, 2026-12-16

Real coins, four test accounts of ours. "Thief" means: our own second role, holding the account's real private key and its own recovery words. It is not a third party.

Account 1, [`g1xme3scj3q5kgwj7f2tz7lkkpec4j7r300g637h`](https://gno.land/r/g1ae4tram78uupm0zteed05hdq88f49sg52t5a26/coalseal:account/g1xme3scj3q5kgwj7f2tz7lkkpec4j7r300g637h): the owner seals first. Account 2, where the thief seals first but the vault was still empty, [`g10slpt6ytpsmcauvyvcp8hg8krce89uqenj94wr`](https://gno.land/r/g1ae4tram78uupm0zteed05hdq88f49sg52t5a26/coalseal:account/g10slpt6ytpsmcauvyvcp8hg8krce89uqenj94wr). Account 3, [`g14fvejyq9vt8fgmkm4z2anc7tzy4adztdewyjrf`](https://gno.land/r/g1ae4tram78uupm0zteed05hdq88f49sg52t5a26/coalvault:account/g14fvejyq9vt8fgmkm4z2anc7tzy4adztdewyjrf): the thief goes first with 1.5 GNOT at stake. Account 4, [`g1r6snqj7aallq0wgsx8z0ez89j7etc0798905ma`](https://gno.land/r/g1ae4tram78uupm0zteed05hdq88f49sg52t5a26/coalseal:account/g1r6snqj7aallq0wgsx8z0ez89j7etc0798905ma): the thief seals first and the owner answers with `Escalate` from another wallet ([`g10g6yh50luzs94mglrknuf3wca5pmpu5snlc9a2`](https://gno.land/r/g1ae4tram78uupm0zteed05hdq88f49sg52t5a26/coalseal:account/g1r6snqj7aallq0wgsx8z0ez89j7etc0798905ma)), the path for an owner whose own account the thief keeps drained of gas.

| Block | Account | What | Gas used | Tx |
|---|---|---|---|---|
| 2321096 | 1 | Owner: `SealWithKey`, one transaction. Final at block 2342696 | 10,142,504 | `BMhrBRohKT84AIymLyWUGETysgjyb5FkX72mTjF/A7c=` |
| 2321097 | 2 | **Thief: `SealWithKey` with the leaked key.** Accepted, provisional | 12,473,087 | `aFhQEK7maR+2TP/u59hhN+C0bPi3L6c08OnrhrezdTk=` |
| 2321098 | 2 | Owner: `Commit` to the seed proof | 7,144,895 | `H5vYBKp4hBRsuAe544rc8UA9yR6bDtAcdzpCVKa1tik=` |
| 2321108 | 2 | **Owner: `SealWithXpub`. The thief's seal is replaced** | 538,031,080 | `xxZ63+eaSEGw+QWZfi5bK6ITxoxBEQjr5lJl2hjOlEQ=` |
| 2321416 | 1 | Owner: `Deposit` 1.5 GNOT into `coalvault` | 7,929,202 | `nw8BZNRpmtRQxvEL8suTdyKXdcR+TWcIYIf62fUp2Lo=` |
| 2321417 | 2 | Owner: `Deposit` 1 GNOT into `coalvault` | 7,870,751 | `tBGMPIDA9QPrV8IZwBrxttgwy+DOSykPkluqVu7DfXw=` |
| 2321418 | 2 | **Thief: `Request` everything. Refused, recorded, 0 paid** | 11,943,033 | `2HT+rX1jtwPW2fjav2SXmtWhjUq602gJF4TwwNMtwvY=` |
| 2321419 | 1 | **Thief: `Request` everything. Refused, recorded, 0 paid** | 12,190,954 | `j/rkSkL6LvIsjY09dBtLQQRLSw/t0igYMUOpWsSNyk0=` |
| 2321941 | 3 | Owner: `Deposit` 1.5 GNOT, no seal yet | 8,552,208 | `tl3eohxvzZ4v/vByL4KF1OKW6o+kyaf3laLwNYW2seI=` |
| 2321942 | 3 | **Thief: `Request` all of it.** Accepted, payable from block 2323142 | 12,389,250 | `j2cktEtgIdT1oBVNauzFfE1Ax6+0Nbr9DTYtsSyN6Os=` |
| 2321943 | 3 | **Thief: `SealWithKey` with the leaked key** | 16,797,634 | `pUnsS/8wzetSgW7pN8GpCcsOwXAObgKwLg8P2na/MdU=` |
| 2321944 | 3 | Owner: `Commit` | 7,376,607 | `4xdIEvqOWf0D1U/z9PO04BLL1023gPrWs6P86HS/7f8=` |
| 2321952 | 3 | **Owner: `SealWithXpub`. The thief's seal is replaced** | 553,876,505 | `OeX7KXsG1e1OZ0ObXHVFYoFyhST3uVR2OvmkQNgXxbs=` |
| 2321953 | 3 | **`Settle(1)`: the thief's request is void, 0 paid** | 12,961,185 | `B2xe8mBp7lKsA+JU9MFMFvFFM4JPxzYxCjPlceIZduc=` |
| 2322311 | 2 | **Owner: `Spend` 0.6 GNOT with one-time key 0 to a fresh address** | 31,181,507 | `5B1iQx990IUhcGi0eHIWUeNTPCmGxCXPbkst9YnSfjs=` |
| 2323155 | 3 | **Owner: `Spend` all 1.5 GNOT with one-time key 0 to a fresh address** | 31,973,402 | `6TbkF4LKntu82EROhKvDKXS7781k0b3Wy6BqtrF+EHo=` |
| 2323203 | 3 | Owner: `coalkeys.Register`, 64 new public keys signed in with one-time key 1 (1.38 GNOT deposit) | 221,944,249 | `4zVyOmtpdwJmbLUTcb3/gUI4rvMWO5TE5FilH4pBE/w=` |
| 2333330 | 3 | Owner: `Rotate` with key 63 to 64 fresh keys from new recovery words (epoch 0 to 1) | 37,354,349 | `k/RrVd5Sw76DfI05Q3uY0CIAHuOnMRhcyJOlyvWvKU0=` |
| 2333332 | 4 | Owner: `Deposit` 1 GNOT | 9,321,597 | `+Mz2B0SZb97DvsDghBxckaQ8R9fNShceh0MZNdBohM0=` |
| 2333334 | 4 | **Thief: `SealWithKey` with the leaked key** | 19,740,820 | `X6BDm4yKlX4XNkNlFc+bRGI52hAGJWdh7OVfpMI+QFE=` |
| 2333356 | 4 | Another wallet of the owner: `Commit` (ancestor tier) | 7,978,129 | `Uij2XoBYMCM6/Fg7O3yjmtZ79EfhgZpgmHX/hUU93o4=` |
| 2333374 | 4 | **Another wallet: `Escalate`. The seed's coin-type key proof replaces the thief's seal; the account itself sent nothing** | 817,967,051 | `3u1tWtmmcFvnjVR54PLZSZR+fHQMAqviZ8IW+maLiyA=` |
| 2334182 | - | Deployer: `coalcanary3.Fund` 10 GNOT, the bounty for whoever signs with the key nobody has | 3,139,301 | `xFoYGYbgyErC2rtBIibYdB/OzzBoYTeKNPTSmxawTR8=` |

The thief's destination `g1exu0fp83jnuaxen8rznry32zqawd8dcxq7j0as` has received nothing. Three `Escalate` attempts before the one above failed and paid their fees: one revealed in the same window as its commit ("commit too recent"), one with a salt that matched no commit, one whose sender could not pay the storage deposit. Each failure is the realm's own check working. The 64 registered keys are random test bytes of SLH-DSA and ML-DSA-65 length, not keys in use. Read the refusals: https://gno.land/r/g1ae4tram78uupm0zteed05hdq88f49sg52t5a26/coalvault:thieves

## v3, superseded, still on chain

| Path | Submit tx | Review passed (UTC) | State |
|---|---|---|---|
| `gno.land/p/A/lamport` | `q4xZjsISXh66/X36yMYVyH1Gns73XmhoM2WNDlUh2n8=` | 2026-12-15 05:53 | enabled |
| `gno.land/p/A/bip32proof` | `B1FJGE+YHpsCRxqSMWFGsB7LgpHez/Eg0e8llJO5EVk=` | 2026-12-15 05:53 | enabled |
| `gno.land/p/A/qrc` | `rMmJ/nu6qTLL2TPgZFMM3W9G6NNM0pj73eM79/PdGvw=` | 2026-12-15 06:54 | enabled |
| `gno.land/p/A/coalcore3` | `hUy05g8dMGXnHx6kpcwwp/qGE/FaTsSpP3gmfKqhGXo=` | 2026-12-15 06:54 | enabled |
| [`gno.land/r/A/coalcanary3`](https://gno.land/r/g1ae4tram78uupm0zteed05hdq88f49sg52t5a26/coalcanary3) | `ZHQZ3fm5QuT5TPlC23U51XxXjPYUV+lO+1cktizgHh0=` | 2026-12-15 06:54 | enabled |
| [`gno.land/r/A/coalqrc`](https://gno.land/r/g1ae4tram78uupm0zteed05hdq88f49sg52t5a26/coalqrc) | `4hheMBdGVn4FxMTztb+P5aLb6eRRT4ybampse8CHTjw=` | 2026-12-15 18:20 | enabled |
| [`gno.land/r/A/coalmine3`](https://gno.land/r/g1ae4tram78uupm0zteed05hdq88f49sg52t5a26/coalmine3) | `qZUdZ/4HyZS4Y7zEOywX9pkt/RLtWx8Rehbl0IEOnAk=` | 2026-12-15 19:21 | enabled |
| [`gno.land/r/A/coaltipjar`](https://gno.land/r/g1ae4tram78uupm0zteed05hdq88f49sg52t5a26/coaltipjar) | `m97av44e9nkoMiWR2DgdO/O6zOYsLVaEnzTW/DmOXJ8=` | 2026-12-15 19:21 | enabled |

`coaldrill3` is testnet only. It exists to publish a private key for practice thefts, and real coins do not belong there.

Mainnet windows: W = 1,200 blocks and D2 = 1,200 blocks (Onyx uses 30 and 20). The recorded seal, refusal and rescue runs are Onyx transactions: [V3_LIVE_TEST.md](V3_LIVE_TEST.md).

No account was sealed with v3 on mainnet.
