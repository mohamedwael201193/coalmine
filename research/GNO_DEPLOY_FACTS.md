# Gno deploy facts (research snapshot, 2026-12-15)

Legend: VERIFIED = read from a fetched page in this run. SEARCH = only seen in a search-result snippet. UNVERIFIED = not confirmed.
Fetch failures in this run: docs.gno.land (most paths, ETIMEDOUT/ECONNREFUSED), mcp.gno.dev (ETIMEDOUT), gpas.gno.land only partially fetched. GitHub issues on gnolang/gno (Dec 2026, "review queue"/inert) were NOT checked.

## 1. GPAS board status meanings

Sources: https://gpas.onyx.testnets.gno.land , https://gpas.gno.land , https://github.com/gnolang/gno/tree/master/contribs/gpao , https://github.com/gnolang/gno/blob/master/contribs/gpao/README.md

- VERIFIED (onyx board): columns Package / Status / Verdict at (UTC) / On chain. Labels seen: "passed", "does not compile", "refused by the chain at enable", "in review queue" (no verdict timestamp). Header says packages that pass are enabled automatically.
- VERIFIED (mainnet board, gpas.gno.land): labels "passed", "passed, enabling at [time]" (about 1 h after verdict in visible rows), "in review queue". Header: "Packages that pass the checks are enabled automatically."
- "pending" does not appear on either board page as a row label. The gpao daemon's internal status set is: rejected, pending, gave_up, blocked, approved, unknown (VERIFIED, gpao README via `--status-listen` /status JSON). Board labels and gpao internal labels are not confirmed to map 1:1.
- "in review queue" = no verdict yet. Per gpao, there is NO manual or AI review step described; verdicts come from automatic typecheck + preprocess within a wall-clock budget. Whether the board's "in review queue" simply means "not yet processed by gpao" is INFERRED, not stated.
- Trigger: anyone submits MsgAddPackage. Under the `inert` code_submission_policy the package is stored but not typechecked, executed or importable until an address in the vm param `PkgApprovers` sends MsgEnablePackage (VERIFIED, gpao README).
- Dependency wait: gpao resolves all /p/ and /r/ imports from chain via vm/qfile. A dependent package whose import is not enabled is "parked"/pending-type state (gpao: "unavailable or parked imports" -> pending). Exact board label for this is UNVERIFIED.
- Re-submitting same pkgpath: UNVERIFIED. Under inert policy, a new MsgAddPackage to an existing path is not confirmed to reset the verdict. Do not rely on it.
- Limits (VERIFIED, gpao README/page): verify budget default 10 s (over budget = pending, not rejected); prepare budget 1 m; each submission verified at most 3 times per run; stranded packages rechecked every 10 min; `--max-spend` default 100000000 ugnot; `--gas-fee` flat 100000 ugnot per approval; gas wanted = simulated +20%, capped at Block.MaxGas. A package over the verify budget stays in "pending" and is retried. No byte-size cap was found in the fetched pages (UNVERIFIED).
- The chain re-runs TypeCheckMemPackage at enable time (VERIFIED, gpao README).

## 2. Mainnet gnoland-1 vs Onyx

- Enable flow on mainnet: the board header says automatic enable for passing packages (VERIFIED, gpas.gno.land). Whether it uses the same gpao daemon/approver key is UNVERIFIED.
- Storage deposit: storage cost locked as GNOT, settled after each message; unused deposit refunded on net decrease; gas fees are NOT refunded (SEARCH: https://docs.gno.land/resources/storage-deposit , https://docs.gno.land/resources/gas-fees). Price is a GovDAO-set global param, default 100 ugnot per byte (SEARCH, gas-fees page snippet). Re-verify before quoting.
- `-max-deposit`: optional gnokey tx flag = max GNOT that may be locked for storage. If required deposit exceeds it, tx fails with "not enough deposit" stating ugnot needed (SEARCH: https://docs.gno.land/users/interact-with-gnokey). Exact flag spelling and defaults: UNVERIFIED against live gnokey help.
- Mainnet chain id gnoland-1, mainnet described as live since 12 Sep 2026, fresh chain not a betanet fork (SEARCH only; GitHub README cited by search, not fetched). No mainnet faucet (SEARCH).
- Onyx RPC: https://rpc.onyx.testnets.gno.land:443 ; mainnet RPC shown on gnoscan: https://rpc.onbloc.xyz:443 (VERIFIED, gnoscan.io).
- Differences such as MsgRun restrictions on mainnet: UNVERIFIED.
- gnokey flags (gas-wanted, gas-fee, remote, chainid): docs.gno.land gnokey page failed to fetch; UNVERIFIED beyond the search snippet.

## 3. URL formats

- gnoscan (VERIFIED, gnoscan.io home): section links only: /transactions, /accounts, /realms. Network selector: Mainnet (rpc.onbloc.xyz), Onyx (rpc.onyx.testnets.gno.land), Custom.
- Exact tx-hash URL, account and realm detail URL patterns on gnoscan: UNVERIFIED (not shown on fetched page). Guess to check: https://gnoscan.io/transactions/details?txhash=<HASH> , UNVERIFIED.
- gnoweb (VERIFIED example): https://gno.land/r/gnoland/blog$source (the `$source` suffix shows source). Path form: https://gno.land/r/<realm>[/path]. Onyx gnoweb host pattern (e.g. onyx.testnets.gno.land): UNVERIFIED.
- `$help` render arg: UNVERIFIED in this run (gno.land fetch mentioned only $source).
- `:path` render arg (e.g. `:p/...`): UNVERIFIED. Search showed blog paths like /r/gnoland/blog:p/monthly-dev-15, so `:p/` appears to address a post/subpath (VERIFIED as an example URL only).

## 4. Adena injected API (custom chain)

Sources (VERIFIED index): https://docs.adena.app/llms.txt ; pages: https://docs.adena.app/integrations/establish-connection.md , https://docs.adena.app/integrations/network/switch-network.md , https://docs.adena.app/integrations/network/add-a-custom-network.md , https://docs.adena.app/integrations/transactions/sign-and-send-a-transaction.md , https://docs.adena.app/integrations/transactions/sign-a-transaction.md , https://docs.adena.app/integrations/network.md
- Page titles map to: AddEstablish -> "Establish Connection"; SwitchNetwork -> "Switch Network"; AddNetwork -> "Add a Custom Network"; DoContract -> likely "Sign & Send a Transaction". DoCall: no matching title (UNVERIFIED).
- Method names, message shape (type "/vm.m_call", value {caller, send, pkg_path, func, args}), gasFee/gasWanted: NOT read (page bodies were not fetched; index only). UNVERIFIED. Fetch the .md pages above before coding against them.
- Onyx-1 and gnoland-1 network config values: UNVERIFIED.

## 5. gnomcp (https://mcp.gno.dev)

- Fetch failed (ETIMEDOUT) in this run. Tools, signing ability and connect method: UNVERIFIED.
- Do not assume an AI agent can sign through it until verified.

## 6. Render() best practices and external services

- VERIFIED (gno.land page): every realm is open source and readable on-chain; package paths like r/gnoland/blog; `$source` suffix shows source. No Render()/markdown/$help rules found on gno.land.
- Getting started guide link: https://docs.gno.land/builders/getting-started (fetch failed; UNVERIFIED).
- Rules about realms using external HTTP services: UNVERIFIED. Gno realms are deterministic VM code; external I/O from realms is generally not possible, so do not depend on external services in Render() without checking the docs.

## Open items for next pass
- Fetch the adena .md pages above for exact method names and message shapes.
- Retry docs.gno.land pages (storage-deposit, gas-fees, interact-with-gnokey, gnokey) and mcp.gno.dev when the network recovers.
- Search gnolang/gno issues for "review queue", "inert", "not enabled" (Dec 2026).
