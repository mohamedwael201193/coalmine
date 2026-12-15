# Coalmine: independent live judge pass #1

Date: 2026-12-15. Judge stance: a harsh outside reviewer modelling the Gno core team. I did not build this entry.
Evidence: live web https://coalmine-drab.vercel.app (/, /try chapters 1 to 8 with one real relayed send, /app plus Rescue, Canary and the Mainnet toggle, /judges with every tab), gnoweb (coalmine, coaldrill, coaldrill:thieves, coalcanary), and source at D:\route\QORE\coalmine (gno/, web/src, relayer/src, tools/rescue, SPEC.md, gno/DEPLOY_V2.md, README.md, SUBMISSION.md). Field comparison: D:\download\FULL-RANKING (2).md and D:\download\NEW-BUILDS-ANALYSIS.md.

## What I did live

- `/try`: went through all 8 chapters and pressed **Send through the relayer** once. The relayer answered, and the tx was included and read back in **4 s**. Verdict `valid key, refused`, block **1,869,388**, tx `D64783DC4B9ED6234577329EA0994151D2016FFF022B79EEDFAB3213054D042E` (gnoscan link works). The row showed up in the Hall of Thieves (ch. 7 and gnoweb `:thieves`). This part works end to end.
- `/app` Testnet, PRODUCTION vault: **0 GNOT held, 0 accounts, 0 refused thefts, 0 rescues.** Canary: **0 GNOT bounty, 0 funders.**
- `/app` Mainnet toggle: "The vault realm is not on Mainnet (gnoland-1) yet." **The entry is not on mainnet, and the rules require it.**
- gnoweb coaldrill: `Commits / rescues / thief attempts 0 / 0 / 3`, `Paid out (all time) 0 GNOT`, "Recent outflows: None yet". **No commit, claim, escalate, Lamport spend or settle has ever run on chain.** All 3 attempts came from one caller, the relayer `g179ux0jen…twx837`.
- `/judges` Transactions tab: "No transactions listed for Testnet (Onyx) yet", even though gno/DEPLOY_V2.md lists 8 hashes.

## Scores (0 to 10)

| Criterion | Score | Why |
|---|---:|---|
| Gno-native depth / innovation | **7.5** | Real pure-Gno secp256k1, BIP-32 CKDpub and hardened ancestor proof, ECDSA verify (~1.5G gas, measured on Onyx), and a dual-root Lamport scheme. The NUMS canary tripwire is original. The storage-deposit forensics in DEPLOY_V2 (148 GNOT down to 9.7 GNOT by turning a table literal into one string constant) show real Gno know-how. Penalties: the lane is already held. **RootLatch** (78) built the same "Lamport second key + waiting window + 24 words stop a theft" vault, and **Sequoia** (87) built hash-based PQ auth with SLH-DSA and 40 live identities. Coalmine's new parts are the xpub/ancestor seed proof and the canary. |
| Technical execution & correctness | **6.5** | Tests are claimed green (bip32proof 33, lamport 12, coalcore 22, realms 33), the realm asserts after every write that its bank balance covers what it owes, and bad input never makes it panic. But the core rescue path has **never run on chain**, the web rescue command is wrong (`--realm vault`, see fix 5), and there are design holes in section "Realm logic issues". |
| UX / first 30 seconds | **8** | The best part of the entry. No wallet needed, the key is read live, the address match is shown, sign, send, and a 4-second on-chain verdict. Small glitches are listed in fix 10. |
| Real outcome & proof | **3.5** | Testnet only. Production vault is empty, canary bounty is 0, 0 rescues, 0 payouts, and the 3 attempts are all from the relayer. The demo's "outcome" is a *refusal* produced by a side function (`Attempt`) that a real thief would never call (see overclaims). Under the user's own rule, refuse-only output loses. |
| Adoption / retention (incl. importable packages) | **5** | `p/bip32proof` and `p/lamport` are genuinely reusable (README has an import example). The vault itself asks users to move funds into a realm and run a Go CLI with their mnemonic for every Lamport spend (34 KB tx, "CLI-only"). Nobody has used it. |
| Presentation | **7** | A polished, honest, LIVE/RECORDED-tagged site with a strong tagline and a good /judges concept. There is **no demo video yet** (SUBMISSION.md: `TODO_PASTE_YOUTUBE_URL`), the site never links the GitHub repo, and the judges page shows an empty Transactions tab and stale numbers. |
| **Overall** | **6.3 / 10** | On the field's public rubric that is about **T31/U15/C16/D14, roughly 76/100**. That is under the current top-10 floor of 84 (Taster 88, Sequoia 87, Realm Tap 87, Crowdpad 85, Charterbook/Who Goes There 84) and level with RootLatch (78). |

**P(1st): about 1% as it stands.** It drops to about 0% if mainnet is not live by the deadline, because entries without mainnet are ineligible. With fixes 1 to 4 done (mainnet, a full rescue on chain, a real stolen-key tx, honest copy) plus a video, I would put it at about 80 to 82 and P(1st) at about 3 to 4%. It would still trail Sequoia in the same PQ lane on verified live usage.

### Named comparisons, line by line

- **vs Sequoia (87):** both do hash-based post-quantum authority in pure Gno. Sequoia has 40 identities, 34 authorizations and 5 consumer realms live. Coalmine has 0 bindings and 0 spends. Sequoia's 9-plate no-wallet walkthrough matches Coalmine's /try. Coalmine wins only on the theatre of the published key. **Sequoia wins.**
- **vs RootLatch (78):** the same core mechanism (Lamport root, withdrawal waits, seed holder vetoes). RootLatch's video shows a real 5-GNOT theft stopped 59 s later in 6 real txs. Coalmine has never stopped a real Request. Coalmine has a better first 30 s and the canary. **Roughly even; RootLatch wins on outcome proof.**
- **vs Backstop (83):** Backstop's winning artifact is *one real 10-GNOT payout verified on gnoscan*. Coalmine has paid out 0. This is the exact gap to close.
- **vs Taster (88) / Realm Tap (87):** both have adopted standards or live multi-party flows (7/11 invoices paid, 3 swaps). Coalmine is nowhere near on adoption.

## Overclaims, theatre, mock-like items

1. **"The curve key alone can no longer move coins"** (README.md:5, SUBMISSION.md "WHAT COALMINE DOES") and the hero line "signing with it still moves nothing" (web/src/ui/landing/Hero.tsx:32). In the **production** vault (not tripped), a holder of the leaked key calls `Request(to, amount)` as a normal tx, and `Settle` pays it after W=30 blocks (~105 s testnet, ~70 min mainnet) **unless the seed holder notices and claims in time**. No watcher or alert exists. The claim is true only for the drill vault, which is tripped from block 1.
2. **"A published key is burned"** (web/src/pages/Try.tsx:242 and :264). Nothing marks a key as burned. The drill refuses because the whole vault is tripped, and `Attempt` is a log-only function that *never* pays, valid key or not. A Gno core judge will spot this at once: a thief signs `MsgCall Request` with gnokey and never calls `Attempt`. The "valid key, refused" verdict is theatre around a function built to refuse.
3. gnoweb `:thieves`: "Each row is a real transaction that **tried to withdraw**". The rows are `Attempt` calls, not withdrawals.
4. The landing "Same key. Two outcomes" panel is labelled Illustration. It should be live (see fix 3).
5. Landing "Fig 1, Practice key … published key" shows `e8f32e72…` (BIP-32 test vector 1), while the hero and /try show the real drill key `85ad1f92…`. Two different "published keys" on one page confuse readers.
6. `/judges` "Measured bounds" is stale: "xpub claim 757M to 815M gas" comes from the V7 design doc, while DEPLOY_V2 measured 527M. The ~1.5G Attempt / ECDSA cost, the largest number, is missing.
7. No dead buttons found. The Canary page has no Fund action, so the "bounty" story has no way to act on it in the app.

## Realm logic issues (security / design)

- **D2 = 20 blocks on every chain** (gno/r/coalmine/coalmine.gno:31). W scales to 1200 on mainnet but D2 does not. If a thief holds key + xpub and submits a claim, the owner has about 70 s (minus N=5 for the commit) to Escalate. Scale D2 like W.
- **Sibling exposure after a Claim.** A Claim publishes the account-level xpub and chain code. After a trip, "anyone may claim", so an attacker who sees that reveal can pre-commit and claim every *other* index under the same account before the owner does. The owner is then forced to `Escalate`, which publishes the coin-level xprv and exposes every coin-type-118 key (Cosmos Hub, Osmosis…). Fix: batch-claim several indices in one reveal, or show a strong warning in the rescue flow.
- **Earlier commit wins** for xpub-vs-xpub. Commits are cheap blind hashes, so anyone can pre-commit speculatively. That is fine only while Escalate stays available, which ties back to D2.
- **Attempt counters can be pumped.** The same valid signature can be replayed without limit, and every replay counts as "valid key, refused" and feeds the landing stat "Thefts tried and refused". Dedupe by message hash, or by (target, nonce).
- **64-leaf limit.** After 64 Lamport spends the leftover balance is stuck, with no rebind or rotate path. Document it, or let the last leaf sweep and rebind.
- Relayer: `RELAYER_ALLOWED_ORIGINS` defaults to `*`, and the per-IP limit depends on the forwarded IP. Each attempt burns ~1.5 to 1.8 test GNOT, so a scripted caller under the global limit can drain the relayer. Low risk on testnet; set an explicit origin.

## TOP 10 fixes, ranked by impact / effort (about 36 h)

1. **Deploy to mainnet gnoland-1 now** (eligibility gate; NEW-BUILDS-ANALYSIS says almost nobody is live there). Check mainnet `vm:p:storage_price` and `code_submission_policy` first. Onyx deposits were about 22 GNOT in total at 100 ugnot/B. Fill the two TODO lines in SUBMISSION.md and flip the /app Mainnet view. Hard blocker; nothing else matters without it.
2. **Run the whole rescue on chain and link the txs.** On coaldrill: Commit, wait N, Claim (xpub), Escalate (ancestor) beating it, wait D2, then **SpendLamport that pays out** to a fresh address. On production (testnet, then mainnet): Deposit, Request, Settle "paid", and a second Request voided by a Claim, which is RootLatch's "theft stopped" shot. That moves Rescues 0→1, Paid out 0→>0 and Commits 0→2. It is the Backstop-style "real payout on gnoscan" artifact and the first 30 seconds of the video.
3. **Make the theft real, not `Attempt`.** In /try, have the browser sign a real `MsgCall coaldrill.Request(to, amount)` *from the drill address* with the published key. Fund that address with a little native GNOT for gas, and the realm answers "vault is tripped…". Then make "Same key. Two outcomes" LIVE: the drill address's native wallet balance can be taken by anyone with the key, while its 5 GNOT vault balance cannot. That turns refusal theatre into a visible positive outcome (coins held while the same key empties the wallet). Keep `Attempt` as the cheap no-gas fallback.
4. **Fix the overclaims** (low effort, high credibility with core devs). README.md:5 and SUBMISSION.md: change "curve key alone can no longer move coins" to "…cannot move coins without a W-block window the seed holder can veto, and cannot move them at all after a trip". Try.tsx:242 and :264: drop "burned key" and say "this drill vault is tripped, so curve-key withdrawals are closed". Hero.tsx:32: add "in the drill vault". gnoweb `:thieves` text (gno/p/coalcore/render.gno): change "tried to withdraw" to "signed a withdrawal with the published key".
5. **Broken rescue command.** web/src/app/pages/Rescue.tsx:125 prints `--realm ${inst}`, which renders `--realm vault` or `--realm drill`, the internal keys. `tools/rescue` builds `gno.land/r/A/vault`, the abandoned parked v1 path. Use the realm name map (`coalmine` / `coaldrill`). One-line fix.
6. **/judges proof tabs** (web/src/pages/Judges.tsx, web/src/chain/networks.ts). Fill Transactions with the 8 DEPLOY_V2 hashes and the live Attempt txs (1,869,266 / 1,869,358 / 1,869,388). Replace the stale Measured bounds with the DEPLOY_V2 §4 table. Change the test command to include `./gno/p/coalcore/...` (it is missing, and it is the 22-test core). Add links to the GitHub repo and the video; neither appears anywhere on the site.
7. **Record and link the demo video** (SUBMISSION.md has `TODO_PASTE_YOUTUBE_URL`). Open with fix 2/3's positive outcome, not the refusal.
8. **Realm hardening before the mainnet deploy** (a redeploy at new paths is needed anyway): D2 per chain (mainnet ≥ 600 to 1200), Attempt dedupe by msg hash, an optional on-chain `thief address` argument to `Attempt` so the Hall shows the visitor's own address (today every row is the relayer), and a sibling-exposure warning or batch claim.
9. **Fund the canary** (testnet now, mainnet after deploy) with a visible bounty, e.g. 10 to 25 GNOT, and add a working **Fund** button on /app/canary. A tripwire with "Bounty in escrow 0 GNOT, Funders 0" reads as abandoned.
10. **UI polish seen live:**
    - /try ch. 3: after "Sign with the published key" the message and signature render below the fold at 800x600. Auto-scroll to them.
    - ch. 5: the "Receipt printed" toast overlaps the "Refused" stamp.
    - ch. 5 copy says "or from your own Adena wallet", but no Adena button appears without the extension. Show "Install Adena" or drop the clause.
    - The landing "Fig 1" practice key `e8f3…` is not the drill key `85ad…`. Label it "BIP-32 test vector key" or use the drill key.
    - On the /app Mainnet toggle, the 4-step onboarding (Deposit, Request, Settle) still shows for a realm that does not exist there. Hide it.
    - Landing live counters duplicate their text in the DOM ("1,864,942 1,869,377", "2 2"), which hurts screen readers and copy-paste. Use aria-hidden on the animation layer.
    - gnoweb `:thieves` table: the caller cell wraps; shorten it like the target column.

## Bottom line

Coalmine has one of the cleanest first-30-second flows in the field, and its pure-Gno BIP-32/ECDSA work is serious. But today it is a testnet-only vault with zero users, zero rescues, a zero bounty and a demo built on a function that is designed to refuse. Getting mainnet live, plus one real rescue-and-payout and one real stolen-key `Request`, is the difference between ineligible and top 15.
