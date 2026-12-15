# Feature ledger: before and after the v2 redesign

Every feature the old frontend had, and where it lives now. Contract calls (`src/chain/calls.ts`), signing (`src/lib/*`), chain reads (`src/chain/*`) and the relayer client are unchanged.

| Feature | Before | After |
|---|---|---|
| Deposit | `/app` action panel | `/app/vault/deposit`, review sheet, then action theatre |
| Request a withdrawal | `/app` action panel | `/app/vault/withdraw`, "Use my wallet" fills the address |
| Settle | `/app` action panel | `/app/vault/settle`, shows how many requests wait |
| Commit (with hash helper) | `/app` action panel | `/app/rescue/commit`, "Compute from the claim values" |
| Claim (xpub reveal) | `/app` action panel | `/app/rescue/claim`, six validated fields kept in memory only |
| Lamport spend | text in the old page | `/app/rescue/spend`, copyable `rescue spend` and `gnokey sign/broadcast` commands for the chosen network |
| Account lookup | `?tab=account` | `/app/vault/lookup`, chips for My wallet and The drill account |
| Hall of Thieves | `?tab=thieves` | `/app/activity/thieves`, readable verdicts and transaction links |
| Rescues | `?tab=rescues` | `/app/activity/rescues` |
| Canary | `?tab=canary` | `/app/canary` |
| Raw realm render | per tab | "What the realm says, word for word" on every data page, with gnoweb and source links |
| Vault / Drill vault switch | toggle | `?vault=drill` in the URL, switch on every app page |
| Testnet / Mainnet switch | header toggle | sidebar, tour and judges switches |
| Adena connect / disconnect | header | sidebar wallet card, drawer on phones |
| Review before signing | modal | review sheet with the exact call, then theatre in the card |
| Last transaction | none | shown on Overview after any call in this tab |
| Journey | none | Overview: Connect, Deposit, Request, Settle with one next step |
| Try: read the key | `/try` | chapter 1 (practice key, clearly tagged, when the realm is absent) |
| Try: derive and match address | `/try` | chapter 2 |
| Try: sign and verify locally | `/try` | chapters 3 and 4 |
| Try: send via relayer | `/try` | chapter 5, theatre with relay, chain, read-back stages |
| Try: send via Adena attempt | none | chapter 5, second door |
| Try: verdict and Hall | `/try` | chapters 6 and 7 |
| Judges: live receipt | `/judges` | summary band |
| Judges: commands | `/judges` | `#commands` |
| Judges: realms and status | `/judges` | `#realms` |
| Judges: transactions | `/judges` | `#transactions` |
| Judges: measured bounds | `/judges` | `#bounds` |
| Legacy links | `/app?tab=...`, `/about` | redirected to the new routes, `/about` to `/` |

Removed on purpose: the custom cursor, the lattice and shatter canvases, and two unused background images. None carried data or a feature.

## Second pass: figures, art and backgrounds

| Addition | Where | Truth |
|---|---|---|
| Fig 1, isometric vault with Sign, Send and Rescue keys | landing `#how` | Illustration. Sign really signs with the published practice key in the browser and verifies it; Send and Rescue are drawn outcomes, nothing goes on chain |
| Fig 2, isometric canary cage with a Sign for it key | landing `#canary` | Illustration. The readout shows the canary realm's status from chain when it answers |
| Printing receipt (printer housing, paper feeds out) | every action theatre, `/try`, landing proof, `/judges` | Same receipt content as before; only the presentation changed |
| Mine shaft photo behind the hero | landing hero | Generated art, decorative |
| Canary cage picture | landing `#canary` head | Generated art, decorative |
| Coal texture | Hall of Thieves band, judges summary, footer | Generated art, decorative |
| LetterGlitch hex background | hero | react-bits, decorative, off with reduced motion or no WebGL2 |
| Topography lines | Hall of Thieves band | react-bits, decorative, same fallbacks |
| DotGrid | judges summary | react-bits, decorative, same fallbacks |

Vendored code lives in `src/vendor/reactbits/` (MIT with Commons Clause, see its LICENSE.md). The iso figures are drawn with our own kernel in `src/ui/figures/`, after the MIT ai-iso-skill method; no code from the hairline site or the receipt printer demo was copied.
