# Handoff to the frontend/docs session (Claude Duet)

Owner of contracts, keys and deploys: the main session. Owner of everything below: Duet. Do not edit `gno/`, do not deploy realms, never read `.env` or any `*.mnemonic`.

## Live state (read these files, they are the source of truth)
- `gno/BUILD_V3.md`: v3 API, paths, gas, storage, security notes.
- `gno/V3_LIVE_TEST.md`: real Onyx txs for the full v3 lifecycle (seal, refused request logged, rescue, tip jar, dedupe).
- `gno/RESCUE_DEMO.md`, `gno/DEPLOY_V2.md`: v2 history (keep as RECORDED, v2 paths stay live but are superseded).
- `gno/MAINNET.md`: written by the main session when mainnet packages are enabled (paths, tx hashes, gnoweb links). Until it exists, mainnet = "pending" everywhere.
- `research/JUDGE_LIVE_1.md` (independent judge, 6.3/10, top fixes) and the independent review pasted by the owner (77/100, plan to 89): story = "The quantum recovery fork, without the fork."
- Rules: `D:\download\HACKATHON-FACTS (1).md` (2026-12-14 update), competitors: `D:\download\FULL-RANKING (2).md`, `D:\download\NEW-BUILDS-ANALYSIS.md` (Taster 88, Sequoia 87, Realm Tap 87, Crowdpad 85, RootLatch 78, Backstop).

## v3 paths (A = g1ae4tram78uupm0zteed05hdq88f49sg52t5a26), live on Onyx, same paths on mainnet
p/A/lamport, p/A/bip32proof, p/A/qrc, p/A/coalcore3, r/A/coalqrc, r/A/coalcanary3, r/A/coalmine3, r/A/coaldrill3, r/A/coaltipjar.

## Contract changes the web must follow
- Request on a sealed account or tripped vault no longer panics: tx succeeds, pays nothing, returns 0 and logs a Hall of Thieves entry with the caller's real address.
- SpendLamport now takes 8 args (see BUILD_V3.md).
- New coalqrc: Commit, Seal (xpub), Escalate (hardened ancestor; reveals coin-type-118 key, must warn), IsSealed, Roots, SealInfo, Authorize (realm-only, Lamport, replay-proof, message bound to consumer realm).
- coaltipjar: anyone tips a sealed address; withdrawal only via coalqrc.Authorize.
- Windows per chain: Onyx W=30, D2=20 blocks; mainnet W=1200, D2=1200 blocks.
- Attempt deduped by message hash.
- A refused Request still needs the caller to cover a small storage deposit.
- Relayer (Render) realm is env-driven: ask the main session to switch RELAYER_REALM to coaldrill3 when the web is ready.

## Story facts (verified)
- Gno LAWS.md lines 98-104 (Quantum Recovery Commit: two Lamport Merkle roots, SHA-256 + another family), 121-123 (GovDAO may freeze accounts without a QRC), 166-172 (bounties for cracking challenge keys = our canary).
- gnolang/gno PR #6537 comment: "Parked as draft, per Jae's post of 2026-12-05: account safety comes from a seed-based recovery fork, not a new key type."
- gnolang/gno issue #6633: v1.9.0 adds governance account freezing (`auth:p:frozen_addrs`). `coalqrc.IsSealed(addr)` is the on-chain signal such a freeze could consult.
- Differentiator: Sequoia and RootLatch register by the (possibly leaked) key, first come first served, so a thief who registers first is protected. Coalmine anchors the commit to the seed.
