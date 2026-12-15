# Rules audit

Audit date: 2026-12-15. Source of rules: `D:\download\HACKATHON-FACTS (1).md` (Terms, FAQ, and the 2026-12-14 update). Deadline: 2026-12-18 01:00 UTC. Status values: PASS, TODO, FAIL. Evidence was fetched in this run unless marked "from report".

## Checklist

| # | Rule | Status | Evidence / what is missing |
|---|---|---|---|
| 1 | Live testnet deployment with link | PASS | Realms `coalmine`, `coaldrill`, `coalcanary` and packages `bip32proof`, `lamport`, `coalcore` return HTTP 200 on gnoweb, e.g. https://onyx.testnets.gno.land/r/g1ae4tram78uupm0zteed05hdq88f49sg52t5a26/coalmine . Hall of Thieves page lists 3 attempts including height 1869358 with `valid key, refused`: https://onyx.testnets.gno.land/r/g1ae4tram78uupm0zteed05hdq88f49sg52t5a26/coaldrill:thieves . GPAS verdicts "passed" and enable times: gno/DEPLOY_V2.md section 5 (from report). |
| 2 | Passed GPAS on testnet (screening condition) | PASS | Same five addpkg tx with "passed" times in gno/DEPLOY_V2.md; packages answer on gnoweb. Whether the screening GNOT batch arrived at `g1ae4tram78uupm0zteed05hdq88f49sg52t5a26` is NOT checked here: TODO owner check (the second and final batch goes out 2026-12-16 13:00 UTC to builds that passed GPAS and screening by 2026-12-16 01:00 UTC). |
| 3 | Live MAINNET deployment (required for judging and prizes) | TODO | Not deployed. Deployer has no mainnet GNOT. Needs: fund `g1ae4tram78uupm0zteed05hdq88f49sg52t5a26` on gnoland-1 (same key as testnet), deploy in order bip32proof, lamport, coalcore, coalcanary, coalmine, coaldrill (storage about 9.7 GNOT for bip32proof alone at 100 ugnot/B, total roughly 20 GNOT, plus gas, `-max-deposit` high enough), wait for GPAS enable on https://gpas.gno.land . README and SUBMISSION say "pending"; nothing claims mainnet. Mainnet W is 1200 blocks (set by chain id in `init`), so a mainnet demo needs about 70 min per settle. |
| 4 | Details top two lines `Mainnet deployment link: ...` and `Mainnet realm or package path: ...` | TODO | Drafted as placeholders in SUBMISSION.md. Fill after item 3 and save on DoraHacks before 2026-12-18 01:00 UTC. |
| 5 | Public repo under an open-source licence | PASS | https://github.com/mohamedwael201193/coalmine returns 200, GitHub API: `private=false`, license `MIT`, default branch `main`; `LICENSE` returns 200. |
| 6 | README in the repo | TODO | `README.md` written locally at repo root. The GitHub contents listing does not contain it yet (remote has LICENSE, SPEC.md, gno, relayer, tools, web, research, reports). Push needed (owner; nothing was committed or pushed in this run). Also push SUBMISSION.md and RULES_AUDIT.md if wanted. |
| 7 | Demo video: YouTube, public, 2 to 5 min, English | TODO | Script and shot list in SUBMISSION.md. Not recorded. |
| 8 | Name has no "Gno" prefix and implies no official connection | PASS | Name is "Coalmine". Package names bip32proof, lamport, coalcore, coalcanary, coaldrill. |
| 9 | Short description present | PASS (draft) | 193 characters in SUBMISSION.md (limit used: under 200). Paste into DoraHacks (TODO owner). |
| 10 | Realm does not rely on external services | PASS | `grep` of `gno/r` and `gno/p` non-test sources for http, relayer, vercel, oracle: only the comment "relayers welcome". Imports are Gno stdlib plus on-chain `p/<ns>/{bip32proof,lamport,coalcore}`, `r/<ns>/coalcanary` (coalmine only), and `gno.land/p/nt/avl/v0` (verified present on onyx-1 and gnoland-1 per gno/r/BUILD_REPORT.md). Every call (Deposit, Request, Settle, Commit, Claim, Escalate, SpendLamport, Attempt) is a plain MsgCall; the relayer only pays gas for `Attempt` and the web app only builds calls. Render is on-chain Markdown/JSON. |
| 11 | Genuine Gno component, not a mockup, slideware or concept | PASS | Three realms and three packages deployed; real state transitions and real bank accounting (invariant asserted after every write); real relayed `Attempt` tx at height 1869358. 100 `gno test` cases, all pass (from report): bip32proof 33, lamport 12, coalcore 22, coalcanary 2, coalmine 19, coaldrill 12. Not re-run in this audit. |
| 12 | Code original and written during the hackathon | PASS (owner to confirm) | Hand-written Gno secp256k1/BIP-32/Lamport; test vectors from official BIP-32, NIST and RFC 4231 sets and gnokey output. `tmp/refs` (design reference clone) is gitignored. Owner confirms nothing is copied. |
| 13 | AI-generated output not the sole author | TODO (owner) | The work was agent-assisted. Rules require a human author, not zero AI. Owner should be able to explain and defend the design in the judging presentation. |
| 14 | No personal data, no malicious content | PASS | The only private key on chain is a throwaway drill key published on purpose and labelled DRILL. Drill mnemonic is kept outside the repo (path in gno/DEPLOY_V2.md section 5; never commit it) and `.gitignore` excludes `.env`, `.env.*`, `.keypass`. Not verified: that the pushed repo contains no `*.mnemonic` or `.env` (owner: run `git ls-files | grep -iE "mnemonic|\.env|keypass"` before pushing). |
| 15 | Compliance with Gno.land LAWS | TODO (owner) | Not reviewed in this run. The vault holds only user-deposited GNOT and makes no financial-return claims. |
| 16 | One submission per team; newest build replaces older | PASS / note | Only submit one build. If an earlier DoraHacks entry for the v1 paths exists, the newest replaces it. |
| 17 | Retention metrics (post-win): 50/100 unique addresses, 500/1500 txs, 20/50 MAU, 1 importing project, 2 updates/month | TODO (post-deadline) | Importable packages and README import example are in place; community plan in SUBMISSION.md. Team-funded wallets do not count. |
| 18 | Post at least 12 h before the deadline | TODO | Launch thread drafted in SUBMISSION.md; post by 2026-12-17 13:00 UTC. |

## Link check (curl, follow redirects)

All HTTP 200:

- gnoweb: `r/<ns>/coalmine`, `coaldrill`, `coalcanary`, `coaldrill:thieves`, `coaldrill:rescues`, `coalmine$source`, `p/<ns>/bip32proof`, `coalcore`, `lamport`
- GPAS board for bip32proof (onyx)
- Web app: https://coalmine-drab.vercel.app/ , `/try` , `/app` , `/judges`
- Relayer: https://coalmine-relayer.onrender.com/health and `/status` (`chainId onyx-1`, realm `coaldrill`, `relayed:1`, `lastTx` = `88DE956BFB10FBB23FBA3889D01C614F16077BFA3FE656FD5D962FD8FB8A7A73`)
- Repo, repo `LICENSE`, https://github.com/gnolang/gno/issues/6575 (open, "meta: post-quantum signatures, accounts-first (#6537) vs validators-first (#6574)"), https://github.com/gnoverse/awesome-gno , https://gno.land , https://rpc.gno.land/status
- Every URL in README.md was re-fetched with curl: no non-200. Relative links in README (reports, package READMEs, LICENSE, web/.env.example) exist on disk.

Not 200, and not linked from README: https://dorahacks.io/hackathon/gnome-tavern/detail returned 405 to curl (bot protection), so open it in a browser.

Caveat: the relayer is on a free Render instance. `/health` was answered quickly in this run, but cold starts are slow; ping it before recording the video.

## Mock / placeholder scan of `web/src`

Grep for `mock|fake|lorem|TODO` (case-insensitive):

- `web/src/styles/theatre.css:29` and `web/src/ui/theatre/ActionTheatre.tsx:57`: the CSS class and status string `todo` (a progress-step state), not placeholder text.
- `web/src/test/calls.test.ts:52,53,59`: `fetchMock` in a vitest file. Test only, not shipped UI.
- No `lorem`, no `fake`, no `TODO` comments, no `mock` in non-test source.

Labelling check (grep `ILLUSTRATION`, `RECORDED`): illustrative figures are tagged by the UI `Tag` component as Illustration ("Practice key, signed in your browser", "How each attempt ends", "A normal wallet" / "The Coalmine vault" comparison, canary figure). `/try` shows "Live, from <realm>" only when the key is read from the chain, otherwise "Practice key" (Illustration). So nothing is labelled live without being read live. Items worth a manual look before recording the video:

- Landing hero uses the public BIP-32 test vector 1 bytes tagged Recorded until the live key is available (web/BUILD_REPORT.md item 6). Confirm that the hero now shows the live key or a Recorded tag.
- `src/data/snapshot.json` is a RECORDED capture from 2026-12-14 (before deploy: "no Coalmine realm deployed"). If any page shows snapshot numbers without a Recorded tag, or the old statement that no realm exists, re-run `npm run snapshot` and redeploy.
- `src/data/proofs.json` is empty by design; the proof wall shows an honest empty state. The real tx (1869358) could be added after you open it yourself.
- The Vercel build predates the v2 realm names if not redeployed since DEPLOY_V2 (item "Operator follow-ups"). The relayer already reports `coaldrill`. Redeploy the web app and confirm `/try` shows the LIVE tag. I did not run a browser pass in this audit.

## Open TODO list (owner)

1. Mainnet funding and deploy; fill the two Details lines (items 3, 4).
2. Push README.md, SUBMISSION.md, RULES_AUDIT.md after a secrets check (item 6, 14).
3. Record and upload the video (item 7).
4. Redeploy web (Vercel) if not yet on v2 names; re-capture snapshot if stale.
5. Post the thread and community items by 2026-12-17 13:00 UTC.
6. Confirm GNOT screening batch received at the deployer address (item 2).
