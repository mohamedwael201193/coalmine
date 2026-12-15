# Coalmine v3 live test on Onyx (onyx-1), 2026-12-15

Real txs on testnet only, no code or deploy changes. Namespace `A = g1ae4tram78uupm0zteed05hdq88f49sg52t5a26`. RPC `https://rpc.onyx.testnets.gno.land:443`. Params on chain: D2 = 20, W = 30, N = 5. Gas price paid: 1 ugnot per 1000 gas (+20 ugnot). Mnemonics are throwaway and stored outside the repo (`D:\route\gnotools\coalmine-{owner,drill,payout,tipper}-v3.mnemonic`); signing used a separate gnokey home `D:\route\gnotools\v3-home`. Nothing printed.

## Result

All six goals PASS. No realm bug found. Three observations (not bugs) at the bottom.

## Actors

| Role | Address |
|---|---|
| deployer `tavern-test` (funds, Publish, one Escalate sender) | `g1ae4tram78uupm0zteed05hdq88f49sg52t5a26` |
| OWNER (seal path + tip jar) | `g1wgnj7w4lezcp522xneyw69fdtzcyfhkf4nf3ys` |
| DRILL account (published key, rescue path) | `g1le2tcvyksts9atr37rm0y5drnftheuatevemzq` |
| PAYOUT (fresh, owner spend) | `g1sz4pe2eemtfjn7gvm7ymhtry3esvupjxpncplm` |
| PAYOUT2 (fresh, drill spends and drill thief target) | `g1p62cfems4sj25e0z2sggk8uvhce600g057ln9t` |
| PAYOUT3 (fresh, tip jar withdrawal) | `g1de9r3q7wkawjcdann4rt8a3ju70nw68008mmer` |
| TIPPER | `g1gps8j7w4ug5na28dtmje6unavaz8wthp6q2r5j` |

Spend: deployer 79.09 -> 56.88 GNOT during the run (about 22.2 GNOT incl. 16+2.5+1+2 funding and Publish storage); well under the 30 GNOT cap. Unused gas money stays on the throwaway accounts.

## Steps

PASS/FAIL is relative to the expected outcome (reverts that were expected count as PASS). Tx hash is base64 as on gnoscan/`gnokey query tx`.

| # | Step | Realm | Block | Gas used | Tx hash | Result |
|---|---|---|---|---|---|---|
| 0 | Fund owner 6, drill 8, tipper 2 GNOT (deployer sends) | - | 1870911-13 | 1,238,052 each | `BRdbYHsH/n0KGk417mfjOk95vL/aV888/u+oQOpt96M=, hgo5AqRAV3dChetG4e3MVvxkKVZo9oa5aeI8Usj5GRM=, A6iVKON85URsK8g3c3BFacycxkPdVEL8kbkxgrpXx8c=` | ok |
| 1 | Publish drill key (deployer) | coaldrill3 | 1870915 | 18,962,340 | `1HADwd/hnoOVdUusR9UW670K8GDIPXRG9cTVS3h3OZA=` | PASS |
| 2a | owner Deposit 2 GNOT | coalmine3 | 1870924 | 8,185,491 | `skOflXdabqhLV+/9JCwGyFGIXuXJ0eJC+2XBa8WRda8=` | PASS |
| 2b | owner Commit | coalqrc | 1870931 | 6,692,012 | `7WtY1w2pEoDwksEpU1UcuQ+uskTZ0d7aJlH74n27GnU=` | PASS |
| 2c | owner Seal (xpub), 5 blocks after commit; provisional until 1870962 | coalqrc | 1870942 | 552,045,884 | `O8bnv3j98tldHjRAsrSmzPW3HLGIcJkpmxh89Nq/wK0=` | PASS |
| 2d | owner curve-key Request 0.5 GNOT while seal provisional: tx succeeds, nothing moves, Hall row `account sealed (seal still provisional)` | coalmine3 | 1870945 | 11,126,323 | `PfJgsk+6szPaSINnfJeKumV8/kIbJPRBQj9TtYzh1mE=` | PASS |
| 2e | HEADLINE: same curve key Request 1.5 GNOT after FINAL seal: tx succeeds, owner free balance still 2 GNOT, Hall row `account sealed` | coalmine3 | 1870965 | 11,291,068 | `Oq8ss4Jmy+QBrHrCsMQftOkA1UbaDVnH41ZoujHohpo=` | PASS |
| 2f | owner SpendLamport leaf 0, 1 GNOT to fresh PAYOUT (zero balance before, 1,000,000 ugnot after) | coalmine3 | 1870969 | 281,387,029 | `IklTxpFf048NNESr0YE+qKaQQxheJZqya+y6pMUqJ6Q=` | PASS |
| 2g | replay of the same SpendLamport (leaf 0) -> `leaf 0 already used` | coalmine3 | 1870993 | 9,226,885 | `nOw3Crt9yPejf6pSxqSUrNLqVbLB1HWFpXXCQusjSgw=` | PASS (reverted as expected) |
| 3a | drill acct Deposit 3 GNOT | coaldrill3 | 1870996 | 7,778,756 | `geHJzD0c1qzhKb3gO0cWuIik7MjqwtsKIFs820pYAa8=` | PASS |
| 3b | drill acct Deposit 1 GNOT | coalmine3 | 1870997 | 8,414,584 | `AlS5gOVpLoZjoTYb5sHniD2P25goxu9S5Al2yIx7pV4=` | PASS |
| 3c | THIEF Request 1 GNOT with published key: tx ok, no outflow (vault tripped), Hall row `vault tripped` | coaldrill3 | 1870998 | 10,605,900 | `+Q9P5xC2OX5bVGse4iHYEMZ9kOwoC1mdYq+R2eifA7c=` | PASS (see note 1) |
| 3d | THIEF Request 1 GNOT: outflow #2 pending, settleable from 1871029 | coalmine3 | 1870999 | 11,957,953 | `z9/nC9GkuNIvPY4dOcnXGmUedUFIg/XlAoz8/vkCSg8=` | PASS |
| 3e | seed holder Commit | coalqrc | 1871001 | 6,954,024 | `qfYhCYBAkKkdPi35U+Dok+nfMA+MAllHpC/x5uwnX+M=` | PASS |
| 3f | seed holder Seal (xpub) | coalqrc | 1871014 | 540,909,233 | `/XiKvaic+uuIeI5ij/DABJsFM5ifc9/IPLiU1+hxyzo=` | PASS |
| 3g | Settle(2): outflow #2 status void, reason `account sealed in coalqrc`, closed 1871017 (12 blocks before maturity); free balance back to 1 GNOT | coalmine3 | 1871017 | 12,512,595 | `yCYUz4iAknh19x4DK1vjI0JONZR77+YjRteK2apCBQM=` | PASS |
| 3h | Escalate (ancestor m/44'/118' proof, sent by the deployer; same commit/roots) replaces the xpub seal inside D2; final 1871039 | coalqrc | 1871019 | 804,428,437 | `zZPQzjXTqbsO0MUnoTufH7bZ3tdLMKQFHEgqp+J+IYU=` | PASS |
| 3i | SpendLamport leaf 0, 2 GNOT to PAYOUT2; landed exactly at block 1871039 (first FINAL block: boundary inclusive) | coaldrill3 | 1871039 | 281,405,609 | `qv68mT9A2rKAgWbGaxYYgr6xES3IlbRTbPuB/W+TeR4=` | PASS |
| 3j | SpendLamport leaf 1, 0.6 GNOT to PAYOUT2 | coalmine3 | 1871043 | 282,103,274 | `FankdO+QGFg/JaBjl+u03IohuRcySZyJDN2Pr/42BI0=` | PASS |
| 3k | published-key Request after seal: refused+logged (first try jjAqhYVplMXA... at 1871044 aborted: caller had 0.11 GNOT, storage deposit for the Hall row failed, see note 3) | coalmine3 | 1871047 | 12,180,972 | `MM0MQnJ7ggfFOEHK5/mWQJvf1oo9R5sB2Xd5VBc8Sj8=` | PASS |
| 3l | replay drill leaf 0 -> `leaf 0 already used` | coaldrill3 | 1871049 | 8,801,894 | `BhMaPh9wNT7TO/f3/0QDhIqwB7CuHQzCC5MSUqZ7mzg=` | PASS (reverted as expected) |
| 4a | tipper Tip 1 GNOT to sealed owner | coaltipjar | 1870974 | 7,486,542 | `8CPVij4ap8BEPEHXJ5ajfOk0ti6UjUt6C1UjWeaiT8c=` | PASS |
| 4c | owner Withdraw with tampered amount (signed 500000, sent 400000, leaf 2) -> `lamport signature rejected: SHA-256 root mismatch`; leaf 2 NOT burned | coaltipjar | 1870978 | 273,713,293 | `9znfuv24/vx9bKNSSzpLTePksy93mblg5jLEyxZYmk4=` | PASS (reverted as expected) |
| 4b | owner Withdraw leaf 1, 0.6 GNOT to PAYOUT3 via coalqrc.Authorize (PAYOUT3 0 -> 600,000 ugnot) | coaltipjar | 1870982 | 277,352,831 | `rezyvyNBC1d6J2w9MIgxq2TwPDDCT9w6AdEuR3aq8yE=` | PASS |
| 4d | replay attempt with too little jar balance: died at `insufficient jar balance` before Authorize (inconclusive, redone as 4f) | coaltipjar | 1870984 | 2,861,723 | `wXYMEcGEMZK8QmIU/A0UM9Nx/d/cAcY4dzC1xQ0vbj8=` | n/a |
| 4e | tipper Tip 0.7 GNOT more (jar 1.1 GNOT) | coaltipjar | 1870987 | 7,061,407 | `8rTdmayF/o+thDIhCQvl48ZPtkOuh7cJORErqps4wsE=` | PASS |
| 4f | REPLAY the same Withdraw signature (leaf 1) -> `leaf 1 already used` | coaltipjar | 1870988 | 6,235,775 | `tEVF9ac/OsKaZRPoHsGXwZmIv9iSyvNWr8d6Wl6oZHU=` | PASS (reverted as expected) |
| 4g | Tip an unsealed address -> `has no final seal in coalqrc; seal it first` | coaltipjar | 1870990 | 5,105,811 | `1MylvELrTSGOVbFSfpKgTHPYCk7b6It+cRKJsf/c4fg=` | PASS (reverted as expected) |
| 5a | drill Attempt, valid published-key signature (nonce 1) | coaldrill3 | 1870954 | 1,501,853,779 | `Hf07J3NrbhNqiRSPTmDJpWNTjwKkuW7jF7j0qq3ICfg=` | PASS (counted: attempts 1, valid 1) |
| 5b | SAME Attempt signature again -> verdict `already recorded: this message was counted before`; counters unchanged (1/1) | coaldrill3 | 1870957 | 5,359,766 | `kHa/LsoS3VXlWqvWh/cjlIYBi1iA7YGNxkIYcrD8KMg=` | PASS (counted once) |

Other txs: owner top-up 2 GNOT `aXyxbdbvOoqU9FL1vMYf808/bB2vM7C4EBCefcSRx6c=` (1870973); drill top-ups 2.5 / 1 GNOT `lt5bnR+fqf4Hmi+dhxaU4oazLuEguODhPs2ZG41WUPI=` (1871013), `jPlCVrQqByhZNzpaq+bziotGzkqNYwggvAV8evRtSaQ=` (1871046). Tooling mistake, not a realm issue: the first owner Seal `ucGqOA26RG9fmeURB8biKvPDQspcU1GOXvDKGs6haI0=` (1870939) was sent with a CR in one arg and reverted in arg parsing (nothing changed); resent as 2c.

## Flows

**Seal path (headline).** OWNER deposited 2 GNOT to coalmine3, Commit at 1870931, Seal at 1870942 (reveal allowed from 1870936), final at 1870962. The same curve key then sent `Request` on coalmine3 twice (provisional and final): both txs succeeded, paid nothing, and the Hall of Thieves reads `request ... valid key, refused: account sealed` (and the `(seal still provisional)` variant). OWNER free balance stayed at 2 GNOT. `SpendLamport` then paid 1 GNOT to a brand new address.

**Rescue path (drill account, published key).** The thief Request on the tripped drill is refused and logged (no outflow can exist there, by design); the pending-then-voided outflow is shown on coalmine3 (not tripped): thief Request -> outflow #2 pending -> seed holder Commit + Seal -> `Settle(2)` voids it (`account sealed in coalqrc`) and the 1 GNOT is free again. Escalate (ancestor proof) replaced the xpub seal inside D2 (sent by a different account, as designed). Final seal -> SpendLamport paid 2 GNOT (coaldrill3, leaf 0) and 0.6 GNOT (coalmine3, leaf 1) to PAYOUT2 (balance 2,600,000 ugnot). The seal is per address in coalqrc, so one seal serves both vaults. Coin-118 warning: shown in `coalqrc` home and `coalqrc:rescues`; the `rescue escalate` CLI prints the stderr banner.

**Tip jar.** Tipper tipped the sealed owner 1.7 GNOT in total; owner withdrew 0.6 GNOT to PAYOUT3 with a coalqrc.Authorize-backed Withdraw. Wrong signature (tampered amount) rejected and leaf not burned; replay rejected (`leaf 1 already used`); tipping an unsealed address rejected.

## Final counters (checked on gnoweb text vs `vm/qrender`, identical)

| Page | Values |
|---|---|
| coalmine3 | bank 1.4 GNOT = owed 1.4 GNOT, fully backed, paid out 1.6 GNOT (1 owner + 0.6 drill), accounts 2 / published 0, Hall of Thieves 3 (owner x2, drill x1) |
| coaldrill3 | bank 1 GNOT = owed, paid out 2 GNOT, accounts 1 / published 1, Hall 2 (1 attempt counted once, 1 refused Request) |
| coalqrc | sealed accounts 2, commits 2, seal events 3 (owner xpub, drill xpub, drill ancestor replacing xpub), leaves burned 4 (owner 0,1; drill 0,1) |
| coaltipjar | bank 1,100,000 = owed 1,100,000 ugnot, tipped 1,700,000, withdrawn 600,000 |

## gnoweb render check (all HTTP 200, no render error)

Base `https://onyx.testnets.gno.land/r/g1ae4tram78uupm0zteed05hdq88f49sg52t5a26/`. 


- https://onyx.testnets.gno.land/r/g1ae4tram78uupm0zteed05hdq88f49sg52t5a26/coalmine3
- https://onyx.testnets.gno.land/r/g1ae4tram78uupm0zteed05hdq88f49sg52t5a26/coalmine3:thieves
- https://onyx.testnets.gno.land/r/g1ae4tram78uupm0zteed05hdq88f49sg52t5a26/coalmine3:accounts
- https://onyx.testnets.gno.land/r/g1ae4tram78uupm0zteed05hdq88f49sg52t5a26/coalmine3:outflows
- https://onyx.testnets.gno.land/r/g1ae4tram78uupm0zteed05hdq88f49sg52t5a26/coalmine3:outflow/2
- https://onyx.testnets.gno.land/r/g1ae4tram78uupm0zteed05hdq88f49sg52t5a26/coalmine3:account/g1wgnj7w4lezcp522xneyw69fdtzcyfhkf4nf3ys
- https://onyx.testnets.gno.land/r/g1ae4tram78uupm0zteed05hdq88f49sg52t5a26/coalmine3:account/g1le2tcvyksts9atr37rm0y5drnftheuatevemzq
- https://onyx.testnets.gno.land/r/g1ae4tram78uupm0zteed05hdq88f49sg52t5a26/coalmine3:ai
- https://onyx.testnets.gno.land/r/g1ae4tram78uupm0zteed05hdq88f49sg52t5a26/coalmine3$help
- https://onyx.testnets.gno.land/r/g1ae4tram78uupm0zteed05hdq88f49sg52t5a26/coaldrill3
- https://onyx.testnets.gno.land/r/g1ae4tram78uupm0zteed05hdq88f49sg52t5a26/coaldrill3:thieves
- https://onyx.testnets.gno.land/r/g1ae4tram78uupm0zteed05hdq88f49sg52t5a26/coaldrill3:accounts
- https://onyx.testnets.gno.land/r/g1ae4tram78uupm0zteed05hdq88f49sg52t5a26/coaldrill3:account/g1le2tcvyksts9atr37rm0y5drnftheuatevemzq
- https://onyx.testnets.gno.land/r/g1ae4tram78uupm0zteed05hdq88f49sg52t5a26/coaldrill3$help
- https://onyx.testnets.gno.land/r/g1ae4tram78uupm0zteed05hdq88f49sg52t5a26/coalqrc
- https://onyx.testnets.gno.land/r/g1ae4tram78uupm0zteed05hdq88f49sg52t5a26/coalqrc:sealed
- https://onyx.testnets.gno.land/r/g1ae4tram78uupm0zteed05hdq88f49sg52t5a26/coalqrc:rescues
- https://onyx.testnets.gno.land/r/g1ae4tram78uupm0zteed05hdq88f49sg52t5a26/coalqrc:import
- https://onyx.testnets.gno.land/r/g1ae4tram78uupm0zteed05hdq88f49sg52t5a26/coalqrc:account/g1wgnj7w4lezcp522xneyw69fdtzcyfhkf4nf3ys
- https://onyx.testnets.gno.land/r/g1ae4tram78uupm0zteed05hdq88f49sg52t5a26/coalqrc:account/g1le2tcvyksts9atr37rm0y5drnftheuatevemzq
- https://onyx.testnets.gno.land/r/g1ae4tram78uupm0zteed05hdq88f49sg52t5a26/coalqrc:ai
- https://onyx.testnets.gno.land/r/g1ae4tram78uupm0zteed05hdq88f49sg52t5a26/coalqrc$help
- https://onyx.testnets.gno.land/r/g1ae4tram78uupm0zteed05hdq88f49sg52t5a26/coaltipjar
- https://onyx.testnets.gno.land/r/g1ae4tram78uupm0zteed05hdq88f49sg52t5a26/coaltipjar:account/g1wgnj7w4lezcp522xneyw69fdtzcyfhkf4nf3ys
- https://onyx.testnets.gno.land/r/g1ae4tram78uupm0zteed05hdq88f49sg52t5a26/coaltipjar$help

Account page of coalmine3 for the owner shows seal `xpub proof, final since block 1870962`; for the drill account coalqrc shows `ancestor proof, FINAL since block 1871039`. `ai` JSON of coalmine3, coalqrc and `ai/account/<addr>` parse as valid JSON. `coalmine3:rescues` and `coaldrill3:rescues` return `Not found` (path removed in v3 by design, see BUILD_V3 section 4; the list is `coalqrc:rescues`).

## Measured gas (Onyx v1.9.0-rc.2, includes storage)

Commit 6.7M; Seal 541-552M; Escalate 804M; Authorize-backed SpendLamport / Withdraw 277-282M; Attempt valid 1.50B; duplicate Attempt 5.4M; refused+logged Request 10.6-12.5M (BUILD_V3 estimated 1.4M: the Hall row storage dominates); Deposit 7.8-8.4M; Settle 12.5M; failed Authorize (leaf used) 6.2-9.2M. Gas-wanted I used: 700M Seal, 900M Escalate, 400M spend, 1.65B first Attempt, 20-30M the rest.

## Notes and observations (no realm bug found)

1. The task text expects the thief Request on coaldrill3 to create an outflow. It cannot: the drill is tripped from deploy, so Request is refused and logged (`valid key, refused: vault tripped`; coaldrill3.gno Request, switch case `core.Tripped`). The create-then-void flow is exercised on coalmine3 (3d, 3g). Same as the v2 demo.
2. The Lamport spend at 3i landed in the very first final block (bind 1871019 + D2 20 = 1871039): finality is inclusive. Funds of a voided outflow became free after `Settle(2)`; I did not test whether they are free before it (BUILD_V3 section 11 item 2 says they are not).
3. A refused/logged `Request` still charges the caller a storage deposit for the Hall row (about 0.1 GNOT of deposit on top of ~12M gas). A drained thief key with under that amount gets an aborted tx instead of a logged row (tx `jjAqhYVplMXA1NS5nw3wHDnpzdMAMIASmL89yN37+TA=`, 1871044). Harmless for funds, but the Hall of Thieves misses probes by under-funded keys; and for a real owner it means a sealed account with almost no gas cannot generate the proof tx anyway. No fix needed; consider documenting.
4. The Lamport leaf is per address in coalqrc (not per vault): the owner used leaf 0 on coalmine3 and leaf 1 on the tip jar; the 64 leaves are shared by all consumers. UI and docs should say so.
5. Mainnet checklist input: Seal needs 0.55 GNOT and Escalate 0.8 GNOT of gas at 1 ugnot/1000 gas on a fresh account; a sealed-account owner needs ~0.3 GNOT per spend.
