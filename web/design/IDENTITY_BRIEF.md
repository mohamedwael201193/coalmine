# Coalmine: Identity Brief

Written before any UI. Sources read: `SPEC.md`, `DESIGN_COALMINE_V7.md` (incl. V7.1), the design skill (`SKILL.md`, `patterns.md`, `design-rules`), and the five inspiration frames (cream ground, characters as illustration, hairline frames, serif display + mono).

- **Core mechanism (verb + noun):** Publish the key. Keep the coins.
  (A vault account's private key is printed on the page. It cannot move the coins. The seed behind the key can.)

- **One true object: the bytes of a key.**
  1. The drill account's published **32-byte private key** (64 hex characters, read from the drillvault realm).
  2. The **69-byte xpub reveal** the owner submits to rescue (`pub33 || chain32 || index4`).
  Every picture on the site is made of those real bytes. Before the drill realm is deployed, the artefact uses the public BIP-32 test vector 1 bytes and says so in a `RECORDED` tag. Once the realm answers, the page swaps to the live key in place and the tag turns `LIVE`.

- **Signature visual: the shaft.**
  A mine cross-section drawn in hex characters: rock strata, a diagonal coal seam, a vertical shaft, drifts. The key's 64 characters sit in the head-frame at the top of the shaft; the 138 characters of the xpub reveal sit in the vault chamber at the bottom. Scroll shatters the key block outward. The vault chamber does not move. Hover reads the exact byte under the pointer (`byte 17 of 32 · 0xA3`).

- **Audiences and jobs**
  1. *First-time visitor:* understand in 5 s that a public key does not mean lost coins; press "Try to steal it" with no wallet.
  2. *Judge / evaluator:* verify each claim: run a test command, open the realm source on gnoweb, open a tx hash, see the live receipt on `/judges`.
  3. *Returning user:* go straight to `/app`: vault overview, account lookup, Adena actions.

- **Brand lock (decided here; the repo has no earlier brand to extract, so no colour is inherited)**
  | Role | Value | Reason |
  |---|---|---|
  | Ground | `#F3EFE5` paper | Editorial calm, from the inspiration frames |
  | Surface | `#FBF9F3` | Hairline-framed panels |
  | Ink | `#14130F` | Text, hairlines |
  | Dark stage | `#0D0C0A` coal | One full-bleed band, "try to steal it" |
  | Accent (under 8% of any viewport) | `#D98A1F` lamp amber (text on paper: `#8A5208`) | The miner's lamp: where the vault is |
  | State: key broken | `#B23A22` rust | Only on shattered or drained things |
  | State: vault holds | `#2F6B52` verdigris | Only on held or refused things |
  Fonts (self-hosted via fontsource): **Instrument Serif** display, **IBM Plex Sans** body, **IBM Plex Mono** for hashes, addresses, commands, tags. Two display/body weights maximum. `tabular-nums` on every counter.

- **One signature interaction:** scroll past the "plain wallet vs vault" band and the 32 key bytes shatter and drift away while the vault's 64 Lamport leaves stay still. Hover any byte anywhere on the hero to read it.

- **Competitor swap test:** swap "Coalmine" for any other vault or wallet. The hero (a shaft built from a real private key), the "key already published" story, the Hall of Thieves and the drill-key signing page do not survive the swap. Pass.

## Honesty rules in the UI
- Every number carries `LIVE` (fetched this visit), `RECORDED` (from a committed file or a document, with its source and date) or `ILLUSTRATION`.
- `snapshot.json` is a real RPC capture (see `scripts/capture-snapshot.mjs`). It paints first, labelled "Recorded snapshot" with the capture time, then upgrades to `LIVE`.
- A realm that is not deployed shows "not deployed yet". No zero, no spinner pretending.
- The try-to-steal submit stays disabled, with a plain reason, until a relayer URL is configured. Local signing and local signature verification are real and work without it.
- Testnet and mainnet are never blended: the network switch changes every read, and the page header always names the network.

## Hard bans carried over
No purple/blue gradients, glow orbs, three-card glass grids, tracked-caps eyebrows on every heading, one accent word per headline, emoji, hype words, fake logo tickers, tilted cards, scroll-jacked prose.

## Section plan (landing, nine bands, no composition repeated twice in a row)
1. Artefact hero: shaft canvas, 5-word H1, two CTAs, one live status line.
2. Live strip: hairline row of counters (block height, thieves refused, settle delay, vault status).
3. Pinned story: steal, refuse, rescue (sticky call panel + step list).
4. Threat shatter: plain wallet key scatters, vault leaves hold.
5. Dark stage: "Try to steal it", live Hall of Thieves log.
6. Proof wall: real tx hashes (live Hall of Thieves + committed `proofs.json`), honest empty state until they exist.
7. Judge checklist + receipt: four checks run live in the browser, commands to reproduce.
8. FAQ: six sceptic questions.
9. Expanding CTA + footer with scope disclaimer.
