# Coalmine v2 deploy (Onyx testnet, onyx-1), 2026-12-15

Deployer / namespace A = `g1ae4tram78uupm0zteed05hdq88f49sg52t5a26`. Testnet only. Nothing here is on mainnet.

## 1. Root cause: why v1 `p/A/keyproof` never went live

Symptom: the gpas board said `passed 2026-12-14T23:18:03Z`, but `vm/qfile` still returned `package ... is not available` more than 4.5 h later. Its dependents (`vaultcore`, `canary`, `vault`, `drillvault`) stayed "in review queue".

Evidence:
- Onyx params (queried): `vm:p:storage_price = 100ugnot` (per byte), `vm:p:code_submission_policy = inert`.
- Chain code (`gno.land/pkg/sdk/vm/keeper_inert.go`, `EnablePackage`): the storage deposit for realm objects is taken **at enable**, charged **to the creator**, and capped by the `max_deposit` declared at submission (stamped into the stored gnomod.toml). If the deposit is over that cap, the whole enable message aborts and the package stays parked ("retryable once the creator is funded").
- Measurement, full non-inert `addpkg` on a local chain (gnodev, same toolchain, same deployer key):

| Package | Gas used | Storage delta | Deposit at 100 ugnot/B |
|---|---|---|---|
| v1 `keyproof` (`var wtab = [960][2]fe{...}`, 164 KB literal) | 378,978,088 | **1,483,934 B** | **148.39 GNOT** |
| v2 `bip32proof` (one base64 string constant) | 130,333,747 | 96,785 B | 9.68 GNOT |

- v1 was submitted with `-max-deposit 30000000ugnot` (30 GNOT). 148.4 GNOT is over that cap, and also close to the deployer's whole balance (~180 GNOT). So every enable attempt aborted on the deposit. Gas (379M) was never the issue: it is far below the ~3e9 cap. The 1,920 `fe` arrays plus 960 `[2]fe` arrays are each persisted as realm objects, which is what blew up the storage.

## 2. Changes

- `bip32proof` (was `keyproof`): the G window table is now a **signed w=4 table**, 65 windows x 8 multiples = 520 points, stored as ONE string constant `gTabB64` (each entry `x||y` big-endian, 86 chars of unpadded base64; 45 KB file instead of 164 KB). `gEntry(i)` decodes only the entry a multiplication needs; `mulGW` uses signed digits -7..8 (a negative digit adds `(x, p-y)`). No package-level array, no state. Exported API unchanged.
- New tests: `TestGTableEntries` (all 520 entries checked by on-chain affine arithmetic, entry 0 == G), `TestMulGWSignedDigitEdges` (carry edge cases vs generic `mulPoint`).
- Generator: `tools/gen` writes the new table; regenerated vectors are byte-identical apart from the package clause.
- Renames, done because the old paths are stuck parked: `p/keyproof` -> `p/bip32proof`, `p/vaultcore` -> `p/coalcore`, `r/canary` -> `r/coalcanary`, `r/vault` -> `r/coalmine` (production), `r/drillvault` -> `r/coaldrill` (drill). `p/lamport` stays at its already enabled path. Package clauses, dirs, file names, imports, realm-path constants, `tools/vaultgen`, `tools/rescue` (default `--realm coaldrill`, new `derive --leaf-priv` for drill keys), the relayer default realm, web `REALM_NAME` mapping (internal keys unchanged), the snapshot script, SPEC and the build reports are all updated. The S1 recipe prefix `coalmine/canary/S1/` is unchanged on purpose: it is part of the NUMS derivation.
- Other packages checked for big literals or heavy init: none. Local deploy gas/storage: lamport 64.4M / 12.3 KB, coalcore 132.8M / 28.9 KB, coalcanary 35.5M / 17.2 KB (init derives S1, included), coalmine 51.2M / 31.0 KB, coaldrill 45.6M / 31.5 KB.

## 3. Tests (all PASS, 0 FAIL; `gno test -v .` per package)

bip32proof 33/33, lamport 12/12, coalcore 22/22, coalcanary 2/2, coalmine 19/19, coaldrill 12/12. Web vitest 51/51 and `tsc -b` clean. Relayer 13/13. `tools/rescue` go test ok.

## 4. Gas per call (`gno test` GAS line; block cap ~3e9)

| Call | v2 | v1 |
|---|---|---|
| mulGW (k*G) | 244.1M | 173.6M |
| VerifyXpub | 524.0M | 420.0M |
| AccountXpubFromAncestor | 248.5M | 198.9M |
| VerifyAncestor | 771.7M | 618.1M |
| VerifyECDSA (valid) | 1,485.2M | 1,426.8M |
| Claim (xpub, realm) | 526.9M | 414M |
| Escalate (ancestor, realm) | 774.4M | 612M |
| Attempt, published key, valid sig | 1,480.2M | 1,424M |
| Attempt, wrong key | 1,475.3M | 1,410M |
| **Attempt on Onyx (real tx via relayer)** | **1,495,676,890** | - |

The cost of the lazy decode is about +1.1M gas per table entry (at most 65 per k*G). Every call stays below 1.5G, about half the block cap.

## 5. Onyx transactions (chain onyx-1)

| Package / action | Tx hash | Height | Board verdict ("passed") | Enabled (qfile OK, polled) |
|---|---|---|---|---|
| p/A/bip32proof addpkg | `5XL0xXgUh3hdOoSOfZKBuZgnv4Uh9VZxtsSWczRs1Ag=` | 1869179 | 2026-12-15T03:52:06Z | by 03:53:13Z |
| p/A/coalcore addpkg | `Ld8EJl3jX3lrIkyekgOmQK1C5pijZY+GnMxG8H8Ff5I=` | 1869205 | 2026-12-15T03:53:36Z | by 03:54:33Z |
| r/A/coalcanary addpkg | `qVEwN6VQD1y1y34ZaKqlJGKpE1ztMN4A22eQa982i0g=` | 1869206 | 2026-12-15T03:53:40Z | by 03:54:33Z |
| r/A/coalmine addpkg | `mFtdmpAq1FQomFJMtHW+tH3BMAJUxjnAGI6bE9b62Ho=` | 1869225 | 2026-12-15T03:54:48Z | by 03:55:44Z |
| r/A/coaldrill addpkg | `AeNiRKrVFQr/N5fjw2id3fUQ7bbjoZgbztNHlD+Ais0=` | 1869226 | 2026-12-15T03:54:53Z | by 03:55:44Z (trip height 1869233) |
| coaldrill.Publish (drill key) | `GP9r0rE6L2dQIRRVsA3QpoBNx0IFv/Fbmk2oWDos760=` | 1869255 | - | - |
| coaldrill.DepositTo drill account, 5 GNOT | `8TgldMrhMKaeqeAB/R0GiZ2bqkpm/0KL42Q8CEX5Xcg=` | 1869259 | - | - |
| coaldrill.Attempt via relayer (`npm run probe -- --attempt`) | `D61E93220061456344E7C0BBD03687E763862BEFE0B116A843ECB3784C4F0CBD` | 1869266 | - | verdict `valid key, refused` |

Submit flags: `-gas-fee 6000000ugnot -gas-wanted 2900000000 -max-deposit 30000000ugnot`. Deployer balance went from 179.68 to 121.87 GNOT (fees, storage deposits, and the 5 GNOT drill deposit).

Published drill account: `g16vyr5atf44wsh8w0c9judtjg455fsrl26w4j7x` (m/44'/118'/0'/0/0, pub `02a060af43dd782849120ce1d053bba7d6437545d57cfcfc10da60e64ce118f79a`). Its private key is public on purpose (shown by the realm). It comes from a fresh throwaway drill mnemonic kept outside the repo at `D:\route\gnotools\coalmine-drill-v2.mnemonic`, which is needed for a rescue (Escalate) demo. Never commit it.

Live checks: `coalcanary.TripHeight() = 0`, `coalcanary.VerifyRecipe() = true`, `coalmine.Tripped() = false`, `coaldrill.TripHeight() = 1869233`, `coaldrill.BalanceOf(drill) = 5000000`, and Hall of Thieves shows 1 attempt.

## 6. Links

- Production vault: https://onyx.testnets.gno.land/r/g1ae4tram78uupm0zteed05hdq88f49sg52t5a26/coalmine (HTTP 200, "not tripped")
- Drill vault: https://onyx.testnets.gno.land/r/g1ae4tram78uupm0zteed05hdq88f49sg52t5a26/coaldrill (HTTP 200, DRILL banner, TRIPPED at 1869233)
- Thieves: https://onyx.testnets.gno.land/r/g1ae4tram78uupm0zteed05hdq88f49sg52t5a26/coaldrill:thieves
- Canary: https://onyx.testnets.gno.land/r/g1ae4tram78uupm0zteed05hdq88f49sg52t5a26/coalcanary
- Packages: https://onyx.testnets.gno.land/p/g1ae4tram78uupm0zteed05hdq88f49sg52t5a26/bip32proof , .../p/A/coalcore , .../p/A/lamport
- Board: https://gpas.onyx.testnets.gno.land/?path=gno.land/p/g1ae4tram78uupm0zteed05hdq88f49sg52t5a26/bip32proof

## 7. Operator follow-ups

- Relayer on Render: set `RELAYER_REALM=gno.land/r/g1ae4tram78uupm0zteed05hdq88f49sg52t5a26/coaldrill`, then deploy manually (auto-deploy is off). The code default is already `coaldrill`.
- Web: rebuild and redeploy (Vercel) so the new realm names ship. `VITE_NAMESPACE` is unchanged.
- The v1 parked packages (`p/A/keyproof`, `p/A/vaultcore`, `r/A/canary`, `r/A/vault`, `r/A/drillvault`) are abandoned. They could be cleared with MsgRejectPackage by the creator; this was not done.
