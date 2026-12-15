# App test report (live https://coalmine-drab.vercel.app, Onyx testnet, Adena)

Root cause of the reported bug: the page rendered before Adena injected `window.adena`, so `installed` stayed false ("Signing needs Adena"), and a stale bundle still named the v1 `/vault` path. Fixed: reactive Adena detection, silent session restore, realm names are v2 (coalmine, coaldrill, coalcanary). "On this network" is detected by a live `vm/qrender` of the realm (not-deployed error => gate).

Stale-name grep (web/src, relayer/src, tools): clean. Only internal keys (`vault`, `drillvault`, `canary`) remain, mapped by `REALM_NAME`. `relayer/dist` is a build output (default realm is coaldrill in src).

Gas (gasWanted / fee = 2 ugnot per 1000 gas): light 250M, Claim 1.0G, Escalate 1.4G, Attempt 2.4G. Message shape `/vm.m_call {caller, send, pkg_path, func, args}` confirmed working.

| Action | Result | Tx (shortened by UI) / evidence |
|---|---|---|
| Deposit 1 GNOT (coalmine) | PASS, chain shows 1 GNOT free | 0ffdce08d1...9eb20899 |
| Withdraw Request 1 GNOT | PASS, outflow #1 pending | 2942eb3945...76310dfa |
| Settle id 1 | PASS, outflow status settled | 0024b5ae7c...0b37ecb0 |
| Drill Attempt from wallet (Try, chapter 5) | PASS, Hall of Thieves #4 "valid key, refused" | 2f545e5b98...fc284298 |
| Look up, Overview, Activity, Canary | read-only, load from v2 realms | n/a |
| Commit / Claim / Escalate (Rescue) | not clicked in UI (need real rescue values); calldata matches realm signatures and the same calls succeeded on chain via tools/rescue, see gno/RESCUE_DEMO.md | see Judges > Transactions |
| SpendLamport | button-less by design (34 KB args); documented gnokey path; succeeded on chain | RESCUE_DEMO.md 4a/4b |

Other fixes: review theatre label showed `r/vault`; now the real realm name. Judges > Transactions lists RECORDED hashes. Overclaim wording corrected (README, SUBMISSION, Hero, Try, Sections).
