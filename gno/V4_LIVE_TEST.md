# Coalmine v4 live test on Onyx (onyx-1), 2026-12-16

Real transactions on testnet only, no deploy and no change under `gno/`. Namespace `A = g1ae4tram78uupm0zteed05hdq88f49sg52t5a26`, RPC `https://rpc.onyx.testnets.gno.land:443`, blocks 1892010 to 1892292. Contracts as deployed: `p/A/{lamport2,sealcore,vaultcore4}`, `r/A/{coalseal,coalvault,coaltips}`, plus the live `p/A/bip32proof` and `r/A/coalcanary3`. Chain parameters on chain: K = 40, D2 = 20, W = 30, commit age 5.

Keys: every account and every set of recovery words is a new throwaway, made for this run. Mnemonics and recovery words live in `D:\route\gnotools\v4test\` (outside the repo) with a separate gnokey home there; they were never printed and went to the tools through stdin. The deployer `tavern-test` sent 25.0 GNOT in total (cap 25). Fees were set from a simulation (gas wanted about simulated x 1.05 to 1.3, fee = gas wanted / 1000 + 10 ugnot); see "Incidents" for what the simulation can and cannot be trusted for.

## Result

| # | Scenario | Result |
|---|---|---|
| 1 | Owner seals first, K wait, curve-key Request refused and logged, one-time-key Spend pays a fresh address | PASS |
| 2a | Thief seals first, owner overturns with SealWithXpub; owner Spend works, thief Spend fails | PASS |
| 2b | Thief seals first, owner overturns with Escalate sent from another wallet; owner Spend works, thief Spend fails | PASS |
| 3 | Pending Request voided by Settle once the account is bound | PASS |
| 4 | Rotate with leaf 63, Spend with the new keys, old signature fails | PASS |
| 5 | Tip jar: tip, withdraw through Authorize, replay refused | PASS |
| 6 | Coins attached to calls that take none are refused (7 functions) | PASS |
| 7 | Every page renders on gnoweb, no raw input echoed | PASS |
| 8 | Real gas and storage measured | done, see below (about 2x the build estimates for Spend and Rotate) |
| 9 | `[]byte` proof arguments on the live chain | PASS |

No contract bug found. One bug found and fixed in `tools/rescue` (the simulation decoder, see "Tool fix"). Observations that are not bugs but that you should know before mainnet are in "Observations".

## Actors

| Role | Name in `v4test` | Address |
|---|---|---|
| deployer (funding only) | tavern-test | `g1ae4tram78uupm0zteed05hdq88f49sg52t5a26` |
| S1 owner (seal, vault, tip jar recipient) | owner1 | `g17asv6jhqlrh5aauhpm4g2pqay3qcrakrqh708m` |
| S1 payout (fresh) | payout1 | `g167s5qv20en3a0hjqlqa02fmu573hp4t89pt29q` |
| S2a / S4 owner (xpub overturn, then Rotate) | owner2 | `g1kpdk4hpwg5gqwxv7cpjnklj3eq37d4szs4nsrd` |
| S2a payout, S4 payout | payout2, payout4 | `g1ef8yrsdpc3hd27wvkvgmzc5vuuh3qzecf84wgf`, `g12a3x6k0d2zlsausw542aw0rdv02ljus3wk3ll5` |
| owner3 (thief sealed it, my Escalate came one block late, now a final thief seal) | owner3 | `g1l9heehf49lx8jdcq8gu7edyr4xyylzwrjrrsxc` |
| S2b owner (Escalate overturn) | owner5 | `g1euszhau6xpn5a8j7yg7nk9s8fy378azesvqgt5` |
| S2b payout | payout5 | `g1yff5z898gmuzza76hluevtamqw45ktaxevjuus` |
| S3 owner | owner4 | `g18sx935h5w2rp5w5nk786gc3ju2kgztcntyryq4` |
| another wallet (Commit and Escalate sender, Settle sender) | relayer | `g1raq6qruguh0zq8ewp5nxgqt0p05l5xtdvyu2mv` |
| tipper | tipper | `g10nn0ekwjhl9jt7d0mapa24xq2k82nec5d3wls0` |
| S5 payout | payout3 | `g19fezvl7aq0a6cjmt63hw6f77n7ej7a2zxrd5ap` |

"The thief" is the owner's own leaked key sending a seal with the thief's own recovery words (T2, T3, T5), so the thief's roots differ from the owner's. Owner words are R1 to R5 and R2n (the Rotate target). Thief Spends used a copy of the tool with the local "do the words match the chain" check removed (kept outside the repo), so the refusal shown is the chain's.

## Transactions

Tx hash is base64 as in `gnokey query tx`. Gas used and storage delta (bytes, deposit = 100 ugnot per byte) are from the node's answer. A reverted transaction still lands and pays its fee; the row says PASS when the revert was the expected outcome. Funding transfers and transfers between throwaways are not listed (about 1.24M gas each for the first six, 0.93M later); the deployer's six first transfers are blocks 1892010 and 1892013 to 1892017, the top-ups are blocks 1892075, 1892076, 1892111 and 1892112.

| Step | Call | Block | Gas used | Storage delta (B) | Tx hash | Result |
|---|---|---|---|---|---|---|
| S1 | coalseal.SealWithKey: owner1 SealWithKey (R1 roots), seal tier key, final at 1892072 | 1892032 | 10,152,778 | 11540 | `Mtz7Zb/B4U5x+nRb3N79nWhYx2SwKEcAwmMCw2f7wOg=` | ok |
| S1 | coalvault.Deposit: owner1 Deposit 2 GNOT into coalvault | 1892047 | 7,928,946 | 2233 | `/3G0Tmuz9WuWYGIKzJ2XPfOIZo9fdQw/gcVYSapkZwI=` | ok |
| S2a | coalseal.SealWithKey: THIEF seals owner2 first: SealWithKey with the thief's roots T2, sent by owner2's key | 1892055 | 12,425,739 | 15693 | `sDS1YYjGxIZjDSQh8MdObnddIVu4W5i5MOeT0iN2eTI=` | ok |
| S2b | coalseal.SealWithKey: THIEF seals owner3 first (T3 roots) | 1892057 | 14,653,692 | 15787 | `/9bCt6+IUxYx0XjgtjEAoSy3LiEe4LVaeBnrMY2kP2U=` | ok |
| S3 | coalvault.Deposit: owner4 Deposit 1 GNOT | 1892060 | 7,871,194 | 3219 | `psl3bT7Xn1NLDIK5kJPuhk1AzGpH62VY7vyNY0Yq/Fs=` | ok |
| S3 | coalvault.Request: owner4 curve-key Request 0.5 GNOT to payout4 (account unsealed, pending, settleable 1892093) | 1892063 | 12,028,341 | 2773 | `zIYVzQ2yGdfMHPDqxkYSTZIFQKAa3yYGHs0wSSOLAnE=` | ok |
| S3 | coalseal.SealWithKey: owner4 SealWithKey (provisional until 1892120) | 1892080 | 16,330,278 | 15750 | `EJI5/d36Fyeejo4t3IHBE5AyavawDBQ55FfKJq+KXTU=` | ok |
| S3 | coalvault.Settle: Settle(1) sent by relayer: request voided (reason: account sealed in coalseal), funds free again | 1892082 | 12,603,395 | 64 | `XLGwnGadcutsgN6jHzbSo2iYGIKVwmTY8kcZQ0hmyrw=` | ok |
| S2a | coalseal.Commit: owner2 Commit h_xpub (owner of the seed) | 1892088 | 7,126,016 | 2135 | `gs3PJr8vrP6bu/khMtCkCqIEAnkKPOOsLp9tGaHlD4E=` | ok |
| S2a | coalseal.SealWithXpub: owner2 SealWithXpub, own commit 5 blocks old, sent by the account: replaces the thief's key seal (last block of its window) | 1892093 | 545,087,015 | 12464 | `zDwPYU07OPvTu8dIrsBlRrmVSIruEVPCkZgaDbEdYos=` | ok |
| S2b | coalseal.Escalate: relayer Escalate for owner3 one block too late: refused, thief seal was already final | 1892099 | 8,870,321 | - | `cuxs8RoE6V9ZLMeMGR5/U/xVGTi9kAClvdtbb+vI4cg=` | REFUSED as designed (seal already final, my timing was late) |
| S2b | coalseal.SealWithKey: THIEF seals owner5 first (T5 roots) | 1892119 | 18,950,057 | 15768 | `jPBI0J8p1G5O4lAnxpBnyQdu7IemB4XOc0O6+qHSlEs=` | ok |
| S2b | coalseal.Commit: relayer Commit h_ancestor for owner5 | 1892122 | 7,926,806 | 3162 | `RfEo97xMDChunF+DxVQH82cbZYdrgNBZxPoC1+Ypg5Q=` | ok |
| S2b | coalseal.Escalate: relayer (another wallet) Escalate for owner5 with the ancestor commit: replaces the thief's key seal | 1892145 | 811,715,346 | 12463 | `IqBsNkgnaleT61aBt4xY6Uxv74MhvQ6DK5CsvwwvROM=` | ok |
| S1 | coalvault.Request: owner1 curve-key Request 1.5 GNOT after FINAL seal: tx succeeds, nothing moves, Hall of Thieves row #1 | 1892150 | 11,997,134 | 2379 | `MTgS3HBFxyzuGUyYCXFUGM4M7+fWSnn8rxoRQiFicfU=` | ok |
| S1 | coalvault.Spend: owner1 Spend leaf 0, 1 GNOT to fresh payout1 (balance 0 -> 1,000,000) | 1892155 | 31,084,942 | 3380 | `L+suoV4bcMNs4dfDWJgzZLpFSmq2i1wQSuL9vAco3lg=` | ok |
| S2a | coalvault.Deposit: owner2 Deposit 0.4 GNOT | 1892166 | 8,694,689 | 3204 | `NUv/0BFdkfUWPzb49ipX7lnHxnfErxeStAgCVz4HWRU=` | ok |
| S2a | coalvault.Request: thief with owner2's key: Request after the overturn: refused and logged (Hall row #2) | 1892168 | 12,455,839 | 3380 | `Ydfh9BHo9UlyoGkvXhgQKxGz1tRl4+yXJ/ff44PV6ws=` | ok |
| S2a | coalseal.SealWithKey: thief SealWithKey again on owner2: refused (account already has a seal) | 1892170 | 6,855,547 | - | `pdL0ZMiNiXT29WpX/fxskwSY4uJEp9tpdhLmYGJBCt0=` | PASS (reverted as expected) |
| S2a | coalvault.Spend: owner2 Spend leaf 0, 0.3 GNOT to fresh payout2 (R2 words) | 1892175 | 31,934,236 | 3397 | `NLLn4KDBuslaujtH9J176VrpSt2pxzlbTZWKtzY47o8=` | ok |
| S2a | coalvault.Spend: thief Spend with its own words T2 (valid format, 33,152 byte proof): SHA-256 root mismatch | 1892177 | 18,407,666 | - | `ZT3WGA58equxpHNLGNX3kDTvolGx30w0HTlx4DfhxH8=` | PASS (reverted as expected) |
| S2b | coalvault.Deposit: owner5 Deposit 0.4 GNOT | 1892182 | 9,319,725 | 3194 | `E/2cK1Ad0EekCyG8ZX+Xej/1/uzDds1lVCiA0yBy2K0=` | ok |
| S2b | coalvault.Spend: owner5 Spend leaf 0, 0.3 GNOT to payout5 (R5 words, after Escalate) | 1892184 | 32,791,084 | 3489 | `nDQ/9A31WtvKMVIuZiKZ3t4d3Qbb+mTSnzGOfVstCuM=` | ok |
| S2b | coalvault.Spend: thief Spend with its own words T5: SHA-256 root mismatch | 1892189 | 18,561,598 | - | `vJ4gV3W7kcan12w50Hp3dQbj8dBJg292z7JryVlh+TA=` | PASS (reverted as expected) |
| S4 | coalseal.Rotate: owner2 Rotate with leaf 63 to new roots (new words R2n): epoch 0 -> 1 | 1892239 | 36,468,043 | 16728 | `+QMHo4Z0qLibz4kgHAUvZjGh9CnCwuzRUh5QTp4dFyI=` | ok |
| S4 | coalvault.Spend: owner2 Spend with the NEW keys (epoch 1, leaf 0), 0.06 GNOT to payout4 | 1892244 | 31,976,630 | 3400 | `gawkqTzlGx5Gwfg7B9oePIiV/1oslGpNnFZztkLxoP8=` | ok |
| S4 | coalvault.Spend: replay of the pre-rotation signature (epoch 0, leaf 1): died on vault balance first | 1892245 | 6,370,659 | - | `1rOUoJK7SYwBu/4PxZdk9eJdChbuSUg+FfKOw/hhJFk=` | inconclusive (stopped at insufficient vault balance), redone as the next row |
| S4 | coalvault.Deposit: owner2 Deposit 0.2 GNOT so the old signature reaches the signature check | 1892249 | 8,072,645 | - | `7dIR20jlZ44+Z+w+yOBjsmY7lkhB8ogVgwqiGZYI2mQ=` | ok |
| S4 | coalvault.Spend: pre-rotation signature (epoch 0, leaf 1) after Rotate: SHA-256 root mismatch | 1892251 | 18,401,594 | - | `M6FXibcHVAmtbRK9RkzA6q4qgJP6BxKDHt1skFZZ8pI=` | PASS (reverted as expected) |
| S5 | coaltips.Tip: tipper Tip 0.3 GNOT to sealed owner1 | 1892274 | 8,239,091 | 1057 | `OOvqmWA9NLwO6p7WVVLV1KryqUOigez8OPmsrfeEwpU=` | ok |
| S5 | coaltips.Withdraw: owner1 Withdraw leaf 1, 0.1 GNOT to payout3 through coalseal.Authorize | 1892276 | 25,939,831 | 5 | `W2VcZgjL0HzF2ooYMn87DaN/dPq3EzJO3OJ9UKafJ8c=` | ok |
| S5 | coaltips.Withdraw: REPLAY of the same Withdraw signature: leaf 1 already used | 1892278 | 7,124,719 | - | `2v9asGBk47vMrTsfpM4dH9uZwKze4vN2R9Dq8Wgh7MQ=` | PASS (reverted as expected) |
| S5 | coaltips.Tip: Tip to an unsealed address: refused | 1892280 | 5,862,718 | - | `YLHkhdqbxRStwMd+1ng/Q9hBttsXvZQ2w2/iy8C0CYk=` | PASS (reverted as expected) |
| S6 | coalseal.Commit: coalseal.Commit with 1000 ugnot attached | 1892286 | 2,023,870 | - | `cpygE5smIjSxzXbo9qRUQLxVAWA/y3nz/QakQnPTZvI=` | PASS (reverted as expected) |
| S6 | coalseal.SealWithKey: coalseal.SealWithKey with 1000 ugnot attached | 1892287 | 2,024,853 | - | `5GVmOjPXbPC544TGawNfcnrKEOP8NExUtFIdeRKLRKM=` | PASS (reverted as expected) |
| S6 | coalvault.Request: coalvault.Request with 1000 ugnot attached | 1892288 | 1,696,133 | - | `YW22ksP0ju7qFe7zoHPqUN+BWXZBPiinZyjBOTTOk8s=` | PASS (reverted as expected) |
| S6 | coalvault.Settle: coalvault.Settle with 1000 ugnot attached | 1892289 | 1,694,549 | - | `DIemKW/Ra0zKq5og2+7QijpawbHypaD44J9tT0r6Uj8=` | PASS (reverted as expected) |
| S6 | coalvault.Spend: coalvault.Spend with 1000 ugnot attached | 1892290 | 1,698,955 | - | `Crp0tJ7X37KGcTCcg3POHfB61yhWzJHrbTaqoqIaB1Q=` | PASS (reverted as expected) |
| S6 | coaltips.Withdraw: coaltips.Withdraw with 1000 ugnot attached | 1892291 | 1,422,583 | - | `dDEb+yAf1aSqLl/8He7JOIUhwgImtwM5SJEmg03iXk0=` | PASS (reverted as expected) |
| S6 | coalseal.Rotate: coalseal.Rotate with 1000 ugnot attached | 1892292 | 2,028,506 | - | `XZgHOye6uuhzZo3J1EpEpItCG+fMZCQf856qqw98quk=` | PASS (reverted as expected) |

Seal timeline for S1: SealWithKey at block 1892032, final at 1892072 (K = 40), the refused Request at block 1892150. Balances after S1: owner1 vault free 1,000,000 ugnot (2 deposited, 1 spent), payout1 1,000,000 ugnot, and the Request moved nothing (vault free balance before and after 2,000,000).

S2a boundary: the thief seal of owner2 was final at block 1892095, the SealWithXpub landed at 1892093 (commit at 1892088, ready at 1892093). The new xpub seal is final at 1892113; owner2's Spend landed at 1892175. S2b: ancestor commit landed at 1892122 (ready 1892127); the Escalate landed at 1892145, thief seal would have been final at 1892159; the ancestor seal became final at 1892165.

S3: after the Settle the outflow page reads `Status void`, `Reason account sealed in coalseal`, closed at 1892082 (11 blocks before it could have been paid at 1892093), and owner4's free vault balance is 1,000,000 again.

S4: the old signature was made BEFORE the Rotate (epoch 0, leaf 1, `spend:<payout4>:50000`), kept unsent, and replayed after Rotate with enough vault balance for it to reach the signature check. `Roots` and `Epoch` after Rotate read the new roots and 1; `LeafMask` is 1 (only the new leaf 0 is burned).

S2 extra: the final seal of owner3 is the proof of threat row 6 (the owner who does not answer inside the window loses the account): the late Escalate was refused with `seal is final since height 1892097`.

## S6 coin guard

Seven calls with 1000 ugnot attached, all reverted with `this call takes no coins: send none` (the coaltips one says `Withdraw takes no coins: send none`). owner1's balance fell by 120,060 ugnot, which is six fees of 20,010 ugnot (the SealWithKey call was sent by payout5, which paid its own fee): no coins moved. The positive control is every `Deposit` and `Tip` above, which accept coins. `Authorize` is exempt by design and is reachable from realms only, so it is not tested from a user transaction.

## S7 render

All 21 pages answered 200 on `https://onyx.testnets.gno.land/r/A/<realm>` with no render error text: coalseal (`""`, `import`, three `account/<addr>`, `sealed`, `events`, `commit/<hex>`, `ai`), coalvault (`""`, two `account/<addr>`, `outflow/1`, `thieves`, `outflows`, `accounts`, `ai`, `ai/account/<addr>`), coaltips (`""`, two `account/<addr>`). `vm/qrender` and gnoweb agree. Twelve hostile paths (`<script>alert(1)</script>`, `QQ9zq<b>`, URL-encoded `<img>`, in account, commit, outflow, thieves, events, ai and unknown pages of the three realms) answered a fixed "Not found" page, or `{"error":"invalid address"}` for `ai/account`, and in no case did the realm output contain the input. gnoweb's own page header repeats the URL, HTML-escaped (no raw tag in any page); that is gnoweb, not the realm. The word `panic` found on `coalseal:import` is the documentation text "panics on any problem" and a code sample.

## S8 gas and storage (real, on Onyx)

Gas is what the node reports as used by the transaction.

| Call | Real gas | BUILD_V4 (test VM) | Fee at 1 ugnot / 1000 gas |
|---|---|---|---|
| SealWithKey | 10.15M, 12.43M, 14.65M, 16.33M, 18.95M (1st to 5th seal) | 2.6M | 0.010 to 0.019 GNOT |
| SealWithXpub (replacing a key seal) | 545.09M | 527M | 0.545 GNOT |
| Escalate (replacing a key seal) | 811.72M | 792M | 0.812 GNOT |
| Spend (includes Authorize) | 31.08M, 31.93M, 32.79M, 31.98M | 16.3M | 0.032 GNOT |
| Rotate | 36.47M | 17.5M | 0.036 GNOT |
| Authorize (through coaltips.Withdraw) | 25.94M for the whole Withdraw | 15.3M | 0.026 GNOT |
| Commit | 7.13M to 8.2M | not listed | 0.008 GNOT |
| Deposit / Tip | 7.9M to 9.3M / 8.24M | not listed | 0.008 GNOT |
| Request (refused or accepted) / Settle | 12.0M to 12.5M / 12.6M | not listed | 0.012 GNOT |

Storage deposit per transaction (bytes of realm state added, times 100 ugnot):

| Call | Storage delta | Deposit |
|---|---|---|
| SealWithKey | 11,540 (1st), then 15,693 to 15,787 | 1.15 GNOT, then about 1.58 GNOT |
| SealWithXpub (replace) | 12,464 | 1.25 GNOT |
| Escalate (replace) | 12,463 | 1.25 GNOT |
| Rotate | 16,728 | 1.67 GNOT |
| Request (refused or accepted) | 2,379 to 3,380 | 0.24 to 0.34 GNOT |
| Spend | 3,380 to 3,489 | 0.34 to 0.35 GNOT |
| Deposit (vault) | 2,233 to 3,219 | 0.22 to 0.32 GNOT |
| Commit | 2,135 to 3,162 | 0.21 to 0.32 GNOT |
| Tip / Withdraw | 1,057 / 5 | 0.11 / 0.0005 GNOT |

Per package, from `vm/qstorage` after this run (state included for realms):

| Package | Storage | Deposit | Of which added by this run |
|---|---|---|---|
| p/A/lamport2 | 8,603 B | 0.860 GNOT | none (pure package) |
| p/A/sealcore | 21,487 B | 2.149 GNOT | none |
| p/A/vaultcore4 | 20,147 B | 2.015 GNOT | none |
| r/A/coalseal | 168,344 B | 16.834 GNOT | 121,490 B (12.15 GNOT) |
| r/A/coalvault | 60,752 B | 6.075 GNOT | 34,112 B (3.41 GNOT) |
| r/A/coaltips | 12,261 B | 1.226 GNOT | 1,062 B (0.11 GNOT) |
| (v3, live) p/A/bip32proof / r/A/coalcanary3 | 96,785 B / 18,179 B | 9.679 / 1.818 GNOT | n/a |

So the six v4 packages cost about 4.0 + 16.8 - 12.15 + 6.1 - 3.4 + 1.2 - 0.1 = 13 GNOT at deploy (about 2.4 times the source size), against the estimate of about 8 GNOT in BUILD_V4 section 7. A seal costs a user about 1.6 GNOT of storage deposit, not the 0.49 GNOT estimated there (a seal writes the binding, the history, the root owner entries and the event).

## S9 `[]byte` proofs

The node accepts a `[]byte` argument as base64 on the live chain (decision 1 of BUILD_V4 holds): `coalvault.Spend`, `coaltips.Withdraw` and `coalseal.Rotate` received 33,152 byte proofs (44,204 base64 characters, 44 KB transactions) and ran. The refusals prove that the bytes arrived intact: a wrong-key proof of the right length reached `Authorize` and was rejected with `SHA-256 tree: root mismatch`, and a pre-rotation proof was rejected the same way. With coins attached the guard fires before the proof is decoded (about 1.4M to 2.0M gas).

## Tool fix: `tools/rescue` simulation decoder

File `tools/rescue/send.go`, function `(*rpcClient).simulate`. A simulation that RUNS returns events; the node encodes them as amino Any `/tm.Event`, which the tool did not register, so decoding failed with `unrecognized type_url "/tm.Event"`. Only refusals (no events) decoded. Effect: `rescue rotate` and `rescue escalate` refused every call the chain would accept ("the chain could not simulate Rotate, so none was printed"), so neither could produce a transaction against a real chain. Fix: a blank import of `github.com/gnolang/gno/gnovm/stdlibs/chain` in `send.go` (go.mod and go.sum gain the indirect requirements it pulls in). Test `TestSimulateDecodesEvents` in `send_test.go` decodes a literal simulation answer with one event; it fails without the import. `go test ./...` passes. The four binaries and `bin/SHA256SUMS.txt` were rebuilt with the README's commands (Go 1.26.5); their hashes changed. The first `rescue rotate` of this run (before the fix) also showed that the simulation needs the account to hold the storage deposit (1.67 GNOT) on top of the fee: `insufficient coins` is what a too-poor account sees.

## Observations (not contract bugs)

1. **Real gas is higher than the build report, by about 2x for Spend (32M, not 16M), Authorize (about 26M, not 15M) and Rotate (36M, not 17.5M), and about 7M to 8M of any first call is realm and package loading.** Update the gas figures in `BUILD_V4.md` and the website's gas settings before mainnet. All are still tiny against the 3B block limit (the biggest, Escalate, is 0.81B).
2. **SealWithKey gas grew with each seal: 10.2, 12.4, 14.7, 16.3, 18.9M.** Other calls (Commit, Request, Deposit) did not grow. I found no loop over all accounts in `sealcore`; all five avl trees are touched with `Set`, and with so few keys each new level of an avl tree adds nodes to clone and store, which fits the steps (+2.2M, +2.2M, +1.7M, +2.6M). That would be logarithmic in the number of seals, not linear. This is unproven: please re-measure `SealWithKey` after a few hundred test seals before mainnet.
3. **Storage deposits are large for the user**: about 1.6 GNOT per key seal and 1.7 GNOT per Rotate, at 100 ugnot per byte. The website should show it before the user signs.
4. **`gnokey maketx call -simulate only` is not a safe source for gas wanted** here. It returns 0 when the account cannot pay the fee that it itself asks for (`-gas-fee` is checked), and for cold realm calls its gas is far below the real one (coalvault.Deposit: simulated 1.16M, real 7.93M). The first simulate-then-send of Deposit, Request, Spend, SealWithKey and Settle therefore ran out of gas several times (see Incidents). The sealed-call simulations that did return a number matched the real gas to within 0.04% (SealWithKey 10,152,794 vs 10,152,778 real; Spend 31,934,256 vs 31,934,236; Rotate 36,468,063 vs 36,468,043; Escalate 811,405,990 vs 811,715,346).
5. **The tool's fee** is `gas/1000*2+10` ugnot (twice the 1 ugnot per 1000 gas that Onyx accepted here) and its gas wanted for Spend is fixed at 150M (real use 32M). Harmless, but the unsigned file pays about 0.3 GNOT in fees for a 0.03 GNOT transaction.
6. Two `broadcast_tx_commit` calls returned `RPC error -32603 request timeout`; one of them (the Commit for owner3) had landed (block 1892091), the other (the unsealed-Tip refusal) had not. A client must check before it resends.
7. An Escalate has to be sent with a margin: my first owner3 attempt was one block late because the key derivation took long. The thief seal of owner3 became final and owner3 is now sealed by the thief for good (row "late Escalate"). This is the documented threat 6, shown live.

## Incidents (infrastructure, not realm behaviour)

Failed attempts that are in the chain history and not in the table: 20 `out of gas` reverts (Deposit 4, SealWithKey 6, Escalate 3, Commit 2, Spend 2, Request, Settle, Tip), all from observation 4 (my gas wanted was too low; each retry multiplied it); 3 `insufficient coins` reverts when an account could not pay the storage deposit (owner4 SealWithKey at block 1892066, the first full-gas owner5 Escalate at 1892138, the owner3 Tip at 1892259); one Tip rejected because the tipper could not afford the amount (1892257); two Withdraw reverts with `insufficient jar balance` (1892261, 1892263: the jar was still empty), which is why the replay test was redone at 1892276 and 1892278; and the two timeouts of observation 6. None of them changed anything in the registry or the vault.

## How to reproduce

Gas, storage and page figures come from `gnokey` JSON-free output and `vm/qstorage`, `vm/qrender`, `vm/qeval` queries; the driver scripts are throwaway Python in the session scratch folder and are not part of the repo. Commands per scenario: `rescue seal-key`, `commit --kind xpub|ancestor`, `seal-xpub`, `escalate` (or its arguments from `derive --ancestor` and `roots` when the tool refuses a commit that is not yet old enough), `spend --consumer coalvault|coaltips --out FILE`, `rotate`; transactions signed with `gnokey sign` and sent with `gnokey broadcast`, fee set from the gas wanted.
