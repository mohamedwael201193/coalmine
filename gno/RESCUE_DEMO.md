# Coalmine rescue demo, live on Onyx (onyx-1), 2026-12-15

Real transactions, testnet only. Realm namespace `A = g1ae4tram78uupm0zteed05hdq88f49sg52t5a26`.
Actors: **owner/thief key** = published drill account `g16vyr5atf44wsh8w0c9judtjg455fsrl26w4j7x` (private key is public on purpose, shown by the realm); **thief payee** `g1gq90rzquhvqj4nxer0xxxanrwrznj03vwla8d7`; **fresh payout address** `g1dq9k7qd0083vyd9uhx6mdzkqslfg6vq05y4224` (created for this demo, balance 0 before). The owner mnemonic was fed to `tools/rescue` via stdin only; signing used a separate gnokey home (`D:\route\gnotools\drill-home`). The drill account was funded with 14 GNOT of gas from the deployer. Total deployer spend about 16 GNOT, of which about 4.5 GNOT is gas left on the drill account.

Vaults: DRILL `.../r/A/coaldrill` (tripped from deploy block 1869233) and PRODUCTION `.../r/A/coalmine` (not tripped). Both run the same `p/coalcore` rules. Every step ran on both where the rules allow; the drill refuses Request outright, so the "voided Request" is shown on production.

gnoweb: https://onyx.testnets.gno.land/r/g1ae4tram78uupm0zteed05hdq88f49sg52t5a26/coaldrill , `.../coalmine` , add `:rescues`, `:thieves`, `:outflow/2`, `:account/<addr>`; `$help` forms at `.../coaldrill$help`. Account page: `.../coaldrill:account/g16vyr5atf44wsh8w0c9judtjg455fsrl26w4j7x`. Tx lookup: `gnokey query tx` or gnoscan for the hash.

## Steps

| # | Step | Vault | Tx hash | Height | Gas used | Result |
|---|---|---|---|---|---|---|
| 0 | Fund drill account 14 GNOT (deployer `maketx send`) | - | `qHBfs/YcaGT1UyaQa/i18+XHRyfHToBG58A2EV230FE=` | 1869525 | 1,238,106 | ok |
| 1a | THIEF `Request(thief_payee, 1 GNOT)` signed with the published key | coaldrill | `aVCvhVWgWxyz11eKgCbzkwT/LdpglfBpuECAY5/GRqc=` | 1869541 | 5,190,411 | **aborted on chain**: `vault is tripped: curve-key withdrawals are closed; claim and use SpendLamport` (coaldrill.gno:152 -> check :54). Never pays, nothing reserved. |
| 1b | THIEF `Request(thief_payee, 1 GNOT)` after deployer `DepositTo` 2 GNOT (below) | coalmine | `sTk99CLwHZRR33NMXWAB2K+4IfhPhxfLFsfNDl20GQw=` | 1869549 | 10,018,079 | ok, outflow #2 pending, settleable from 1869579 |
| 1c | `DepositTo(drill acct, 2 GNOT)` (deployer) | coalmine | `gfFDS99+alnsjjHW4hdojVtBIheZc7elWqhwZucDgqU=` | 1869548 | 9,222,746 | ok |
| 2a | Owner `Commit(h)` | coaldrill | `+aLNq6LyWAMBDTpXzAeZlBgjSWvrOQPY6PZTy+i5gSo=` | 1869547 | 7,923,276 | commit height 1869547 |
| 2b | Owner `Commit(h)` | coalmine | `z/2U+1HPbDwb6OecTY5Bs0SB7zH9FlD+7PM0sy4a+lA=` | 1869552 | 7,914,638 | commit height 1869552 |
| 2c | Owner `Claim` (account xpub proof), N=5 blocks after commit | coaldrill | `yVPKcNQRi+FvDiaP0poojGxvvE5W0JBxgCNu0OafbiU=` | 1869556 | 541,790,789 | Bind kind xpub |
| 2d | Owner `Claim` (xpub proof) | coalmine | `gALoGYvoNFoRMb0ZetAXbvl53RNXN2XsLRutxixGJDw=` | 1869557 | 543,529,087 | Bind kind xpub; **voids the thief's pending outflow #2** ("account bound by xpub proof", closed at 1869557, 22 blocks before it could settle). Final at 1869577. |
| 3 | Owner `Escalate` (hardened ancestor m/44'/118' proof, same commit) | coaldrill | `hkjEQUO9Sx2lCN4GBLECCib3oQ57zrRdb+VFO/p+FEE=` | 1869560 | 783,850,259 | Bind kind ancestor, replaces the xpub binding; final at 1869580 |
| 4a | `SpendLamport` leaf 0, 2 GNOT to fresh address | coaldrill | `0npGLyb86uwKBY2blf3NLxJoKeLklCLwCQDw49KoS+8=` | 1869587 | 279,262,962 | **paid** |
| 4b | `SpendLamport` leaf 0, 1.5 GNOT to fresh address | coalmine | `DshPeWm6A8mKjVRLR9Wwn5Ph1qkRNBc5vu/dA03qK8s=` | 1869588 | 280,315,737 | **paid** |

SpendLamport txs are 34 KB, so they were built by `tools/rescue spend --out`, signed with `gnokey sign` and sent with `gnokey broadcast` (the documented path). Claim/Escalate/Spend gas_wanted was lowered in the generated JSON (700M / 950M / 500M) to save fees; actual use is above.

Two extra txs reverted harmlessly and are not evidence of anything: `Settle(1)` at 1869559 and 1869585 (id 1 on production is not mine, see notes).

## Balances (native, via `bank/balances`)

| Address | Before | After |
|---|---|---|
| Fresh payout `g1dq9k7q...5y4224` | none (0) | **3,500,000 ugnot** = 2,000,000 (drill) + 1,500,000 (production) |
| Drill vault, drill account free balance | 5 GNOT | 3 GNOT (2 GNOT Lamport-spent) |
| Production vault, drill account free balance | 0 -> 2 GNOT deposit -> 1 GNOT reserved by the thief Request | 0.5 GNOT (1 GNOT thief request voided and returned, 1.5 GNOT Lamport-spent) |
| Thief payee `g1gq90rz...wla8d7` | 0 | 0 (never paid) |

## Render excerpts

DRILL `Render("")`, before (block 1869531) -> after (block 1869591):

```
| Bank balance (banker) | 5 GNOT |            ->  | Bank balance (banker) | 3 GNOT |
| Paid out (all time) | 0 GNOT |              ->  | Paid out (all time) | 2 GNOT |
| Accounts / bound / published keys | 1 / 0 / 1 | -> | 1 / 1 / 1 |
| Commits / rescues / thief attempts | 0 / 0 / 3 | -> | 1 / 2 / 3 |
```

DRILL `account/g16v...`, after:
```
| Deposited / settled / Lamport-spent | 5 GNOT / 0 GNOT / 2 GNOT |
| Binding | ancestor proof, final since block 1869580 |
```
DRILL `:rescues`: `#1 block 1869556 xpub (commit 1869547)`, `#2 block 1869560 ancestor, replaced xpub 2320be27...`.

PRODUCTION `Render("")`, before -> after (block 1869591):
```
| Paid out (all time) | 0 GNOT |  -> | Paid out (all time) | 2.5 GNOT |   (1.5 mine, 1 from another actor, see notes)
| Commits / rescues / thief attempts | 0 / 0 / 0 | -> | 1 / 1 / 0 |
| Accounts / bound / published keys | ... | 2 / 1 / 0 |
| 3 | lamport | g16vyr5a...6w4j7x | g1dq9k7q...5y4224 | 1.5 GNOT | settled |
| 2 | request | g16vyr5a...6w4j7x | g1gq90rz...wla8d7 | 1 GNOT | void |
```
PRODUCTION `outflow/2`: `Status void; Reason account bound by xpub proof; Requested at 1869549; Settleable from 1869579; Closed at 1869557`.
PRODUCTION `:rescues`: `#1 block 1869557 xpub root 2320be27...717e44 commit 1869552 voided 1`.
PRODUCTION `account/g16v...`: `Binding xpub proof, final since 1869577; Leaves used 1 of 64; free 0.5 GNOT`.

## Notes and rule observations

- **Drill refuses Request outright** (coaldrill.gno:152, coalcore.Request refuses once tripped), so the thief tx aborts rather than creating a voidable outflow. The "voided" outflow is therefore shown on production (not tripped), where the owner's Claim voids it. Both prove the thief key never pays.
- **Claim voids pending outflows immediately** (coalcore.gno `bind` -> `voidAll`, ~line 489). A later `Settle` on that id reverts ("outflow is already settled/void"); the void shows up as status `void` with the bind reason, not as a `Settle` tx.
- **Production outflow #1 and its 1 GNOT payout are not part of this demo**: it is a deployer-to-deployer Request settled at 1869579 by a different actor. It inflates production "Paid out" to 2.5 GNOT; my payout is outflow #3 (1.5 GNOT).
- Escalate here reuses the same commit and Lamport root as the xpub Claim, so it demonstrates the ancestor rebinding and the D2 restart (final 1869580 vs 1869576), not a competing thief. A hostile-claim race needs an attacker who knows the account xpub; not staged.
- Escalate reveals the coin-level key of the throwaway drill mnemonic only. Never do this with a real seed.
- Hall of Thieves still reads 3 (all `Attempt` calls); the aborted Request in 1a is a plain reverted tx and is not logged by the realm. Chain tx records are the evidence.
- Production vault still has 0.5 GNOT of the drill account's deposit; leaf 0 used on each vault.
