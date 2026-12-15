# Coalmine web: build report

Stack: React 18, Vite, TypeScript, Tailwind v4, framer-motion, Lenis, react-query, zod, vitest, @noble/curves. Folder `D:\route\QORE\coalmine\web`.
`npm install`, `npm run build` (tsc + vite) and `npm run test` (34 tests, 5 files) all pass. Nothing deployed, nothing committed, no tokens used.

## Run
`npm run dev` (port 5180). `npm run snapshot` re-captures `src/data/snapshot.json` from both RPCs. Env in `.env.example`: `VITE_RELAYER_URL`, `VITE_RPC_TESTNET`, `VITE_RPC_MAINNET`, `VITE_NAMESPACE`.

## Routes (before the v2 redesign; see design/FEATURE_LEDGER.md for the current map)
- `/` landing, 9 bands: shaft hero built from real key bytes, live strip, pinned steal/refuse/rescue story, shatter (plain wallet vs vault), dark stage with live Hall of Thieves, proof wall, judge checklist with live receipt, FAQ, expanding CTA + footer.
- `/try` no-wallet trial. Reads the published key from drillvault, derives and checks the address, signs `sha256("coalmine:withdraw:"+chainid+":"+addr+":"+to+":"+amount+":"+nonce)` with noble secp256k1, verifies locally, then submits to the relayer. Submit is disabled with a plain reason while `VITE_RELAYER_URL` is empty.
- `/app` dashboard (`?tab=overview|account|thieves|rescues|canary`), testnet/mainnet switch, Vault/Drill switch, Adena connect, review-before-sign sheet for Deposit / Request / Settle / Commit / Claim. Unavailable realms show "not deployed yet".
- `/judges` live receipt, gnokey/curl/test commands, realm source links, tx list, recorded bounds.

## Alignment with the realm code (read from gno/p/vaultcore, BUILD_REPORT in gno/p)
- `Attempt` nonce is an int64 decimal: the UI uses a decimal nonce.
- `CommitHash = sha256(addr ascii || root32 || salt32 || sha256(pub33||chain32))`: implemented in `src/lib/commit.ts` and tested against node:crypto.
- Bytes arguments are passed as hex strings (`BYTES_ARG` in `src/chain/calls.ts`).

## What the user / realm authors must still do
1. `gno/r/*` had no source and no `BUILD_REPORT.md` when I finished. Render formats are guessed: `src/chain/parse.ts` accepts `Render("ai")` JSON or markdown (Render "", "thieves", "rescues", "account/<addr>") and leaves unknown fields as "not in render". Parser fixtures follow SPEC, not the live realm. All realm function names and args live in `src/chain/calls.ts`; reads in `src/chain/queries.ts`.
2. Relayer: not built. Expected `POST {VITE_RELAYER_URL}/attempt` with `{net, chainId, account, to, amount, nonce, sig}`, answer `{ok, txHash, height?, outcome?, error?}` (`src/chain/relayer.ts`).
3. Explorer tx URL format (`txUrl` in `src/chain/networks.ts`, gnoscan) is unverified.
4. Claim gas is requested as 1.5 billion with a rough fee; tune in `calls.ts`. Adena `DoContract` payload is untested against a real wallet.
5. No repo link in the footer (URL unknown).
6. Hero artefact uses the public BIP-32 test vector 1 bytes, tagged Recorded, until drillvault publishes a key; it then swaps to the live key. The test suite re-derives those constants from the vector seed.
7. `src/data/proofs.json` is empty by design: add only tx hashes you opened yourself. The proof wall shows an honest empty state until then.
8. Snapshot (RECORDED) captured 2026-12-14T23:11Z: onyx-1 height 1,864,942; gnoland-1 height 2,290,469; no Coalmine realm deployed on either.

## Verification done
Real Chrome at 1440x900: landing, /try (shows "not deployed" notice), /app, /judges render with no console errors. Not done: Playwright reduced-motion and 4x CPU throttle passes, 390px mobile screenshots, Lighthouse, wallet flow. The stacked (under 1000px) hero layout and mobile app bottom bar are implemented but not visually reviewed. Hero rock texture is sparser than the inspiration frames; tune density in `src/ui/ByteField.tsx`.

## Design files
`design/IDENTITY_BRIEF.md` and `design/FEATURE_LEDGER.md` (v2 redesign: identity, tokens, and where every feature now lives). Reference repo cloned to `tmp/refs/payonce` (gitignored).
