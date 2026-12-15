# Coalmine: DoraHacks submission pack (drafts)

Everything here is a draft for the owner to paste and post. Nothing has been submitted or posted. Final deadline: 2026-12-18 01:00 UTC. Post the launch thread at least 12 hours before (by 2026-12-17 13:00 UTC).

## Fields

**Name:** Coalmine

**Short description (under 200 characters):**
The quantum recovery fork, without the fork. Seal a gno.land account to its seed; after that its own key moves nothing, and thieves are logged on chain.
(147 characters. Re-count after any edit.)

**Category / tags:** dApp, Realm, Security. Tags: Gno.land, Smart Contracts, Security, Post-quantum.

**Links**
- Testnet registry (gnoweb): https://onyx.testnets.gno.land/r/g1ae4tram78uupm0zteed05hdq88f49sg52t5a26/coalqrc
- Live app: https://coalmine-drab.vercel.app
- Judge page: https://coalmine-drab.vercel.app/judges
- Repo (MIT): https://github.com/mohamedwael201193/coalmine
- Demo video (YouTube, public, 2 to 5 min, English): TODO_PASTE_YOUTUBE_URL

## Details field (paste as is; the first two lines must stay first)

```
Mainnet deployment link: TODO (gnoweb URL on https://gno.land, from gno/MAINNET.md)
Mainnet realm path: TODO (gno.land/r/g1ae4tram78uupm0zteed05hdq88f49sg52t5a26/coalqrc, from gno/MAINNET.md)

Testnet (Onyx, onyx-1, live): https://onyx.testnets.gno.land/r/g1ae4tram78uupm0zteed05hdq88f49sg52t5a26/coalqrc
Live app: https://coalmine-drab.vercel.app
Repo: https://github.com/mohamedwael201193/coalmine
Demo video: TODO_PASTE_YOUTUBE_URL

THE QUANTUM RECOVERY FORK, WITHOUT THE FORK

OPEN THIS FIRST (Onyx, real addresses)
1. A sealed account's own key, refused. g1wgnj7w4lezcp522xneyw69fdtzcyfhkf4nf3ys sealed in coalqrc, then its own key asked coalmine3 for 1.5 GNOT (block 1,870,965). The tx succeeded, the vault returned 0, the balance stayed 2 GNOT, and the Hall of Thieves logged "valid key, refused: account sealed". Tx Oq8ss4Jmy+QBrHrCsMQftOkA1UbaDVnH41ZoujHohpo=
2. A thief's request, voided by a late seal. The published key of g1le2tcvyksts9atr37rm0y5drnftheuatevemzq opened request #2 for 1 GNOT. The seed holder sealed afterwards, and Settle(2) voided it "account sealed in coalqrc", 12 blocks before it would have paid (block 1,871,017). Tx yCYUz4iAknh19x4DK1vjI0JONZR77+YjRteK2apCBQM=

WHY
LAWS.md asks every account to register a Quantum Recovery Commit: two Merkle roots of at least 64 Lamport keys, one SHA-256 and one from another hash family. It lets GovDAO freeze accounts that have none, and the v1.9.0 upgrade shipped the freeze (auth:p:frozen_addrs, issue #6633). PR #6537 was parked "per Jae's post of 2026-12-05: account safety comes from a seed-based recovery fork, not a new key type." Coalmine is that seed-anchored commit, live today.

WHAT IT DOES
- coalqrc is a public registry realm. Commit a hash, then Seal 5+ blocks later from the account itself with the account xpub, which proves the address came from your seed. 64 Lamport keys, SHA-256 and Keccak-256 roots.
- Seal (prepared): after the seal, a curve-key Request in any vault that asks coalqrc is refused, returns 0 and is logged in the Hall of Thieves. Coins leave only on a one-time Lamport signature.
- Rescue (leaked, never sealed): a thief's withdrawal waits W blocks. The seed holder seals inside that window (or Escalates from any wallet with the hardened m/44'/118' proof) and Settle voids the thief's request.
- Bound to the seed, not the key: registries that accept the current key protect whoever registers first, which can be the thief. In coalqrc a key-only thief cannot seal, the earliest valid commit wins, and an ancestor proof overrides an xpub seal inside the dispute window.
- Reusable: coaltipjar is a second consumer in 122 lines, with no seal logic of its own: coalqrc.IsSealed(to) and coalqrc.Authorize(...). Recorded: tip, Lamport withdrawal, replay refused, tip to an unsealed account refused.

ON CHAIN (Onyx)
Realms coalqrc, coalmine3, coaldrill3, coalcanary3, coaltipjar; packages qrc, coalcore3, bip32proof (pure-Gno secp256k1, BIP-32, ECDSA), lamport (dual root). Every step with block, gas and hash: gno/V3_LIVE_TEST.md. 118 Gno tests pass.

HONEST LIMITS
Mainnet pending (lines 1 and 2 above get filled when it is live). A refused Request still pays its gas and about 0.1 GNOT of storage deposit. A sweeper can block the owner's Seal; the fallback, Escalate, reveals the coin-type-118 key, so you migrate after it. A thief with key and xpub can seal first; the owner wins only with Escalate inside D2, so a watcher matters. 64 Lamport leaves per seal, shared, no rotation. Spends are CLI only (about 34 KB of arguments). Not audited.

NO EXTERNAL DEPENDENCY
The realms import only on-chain packages. The web app and the relayer are optional clients.
```

Do not publish the Details block until both TODO lines hold real values from `gno/MAINNET.md`. Do not write "mainnet live" anywhere before that.

## Demo video script (target 3:40, limit 2 to 5 min, YouTube public, English)

Record 1080p, browser at 100%, a clean Chrome profile with Adena on Onyx. Voice-over in English. Use only live pages and do not edit numbers. Before recording, open the tabs below and confirm `https://coalmine-relayer.onrender.com/health` answers (free Render instances sleep, so the first call is slow).

Tabs: (1) https://coalmine-drab.vercel.app/ (2) https://coalmine-drab.vercel.app/app/seal/commit (3) https://coalmine-drab.vercel.app/app/rescue/start (4) https://onyx.testnets.gno.land/r/g1ae4tram78uupm0zteed05hdq88f49sg52t5a26/coalmine3:thieves (5) https://onyx.testnets.gno.land/r/g1ae4tram78uupm0zteed05hdq88f49sg52t5a26/coalqrc:import

| Time | Part | Shot | Voice-over (draft) |
|---|---|---|---|
| 0:00-0:30 | The wound | Landing hero, then the "right key, no coins" section | "On gno.land, like everywhere, one secp256k1 key is the whole account. If it leaks, or a quantum computer recovers it, the thief looks exactly like you. The laws already say what to do about it: a Quantum Recovery Commit for every account, and a freeze for accounts without one. That freeze shipped in v1.9.0. What was missing is a commit the thief cannot make first. Coalmine anchors it to the seed." |
| 0:30-1:30 | The seal | /app/seal: paste the commit JSON from the terminal, Commit in Adena; wait 5 blocks; paste the seal JSON, Seal; show the status card turn provisional, then final | "Sealing takes two transactions. A commit, which reveals nothing. Then the seal, from the account itself, with the account xpub, which proves this address came from my seed. The site never sees a seed: the rescue tool runs on my machine and prints only public data." |
| 1:30-2:00 | The refusal | /app/vault Request with the same wallet; result 'Refused and logged'; open coalmine3:thieves, new row with my address | "Now the same key asks the vault for coins. The transaction succeeds. The vault pays nothing, and writes me into the Hall of Thieves. A valid signature is no longer ownership." |
| 2:00-2:50 | The real rescue | /app/rescue/start: the recorded thief request #2, the late seal, the Settle that voided it, all as explorer links; then the Void tab | "What if the key leaked before you sealed? This is a real run on Onyx. The published key of a drill account opened a withdrawal. The seed holder sealed inside the delay, and Settle voided the thief's request twelve blocks before it would have paid. If a bot is draining your gas, Escalate works from any wallet, and the page tells you plainly what it costs: it reveals your coin-type-118 key, so you migrate after." |
| 2:50-3:20 | coalqrc for everyone | coalqrc:import on gnoweb, then the tip jar page | "Any realm can use it. The tip jar is a hundred and twenty-two lines and has no seal logic of its own: IsSealed, then Authorize. Every account sealed for the vault is already sealed for the tip jar." |
| 3:20-3:40 | The limits | Landing "What it does not do" section | "The limits are on the page. Mainnet is [say the true state at recording time]. A refused request still pays its storage. A sweeper can block a seal, and Escalate has a cost. Spends run from the command line. It is not audited. Try to break it." |

If you need to cut to 3 minutes, shorten the seal part to the status card turning final.

## Launch thread (6 posts, draft, post yourself)

1. gno.land's laws already describe how accounts survive a quantum break: a Quantum Recovery Commit for every account, and a freeze for the ones without. The freeze shipped in v1.9.0. What was missing: a commit a thief with your key cannot make first. I built it, anchored to the seed. Coalmine: the quantum recovery fork, without the fork. [video]

2. Seal your account to its seed in two transactions. After that, a valid signature from your own key moves nothing: the vault returns 0 and logs the caller in the Hall of Thieves. On Onyx, block 1,870,965: https://coalmine-drab.vercel.app/judges

3. Leaked before you sealed? A thief's withdrawal waits out a delay. Real run: the seed holder sealed late, and Settle voided the thief's request 12 blocks before it would have paid. Block 1,871,017.

4. Bound to the seed, not the key. If a registry accepts the current key, whoever registers first is protected, and that can be the thief. In coalqrc a key-only thief cannot seal and the earliest commit wins.

5. Any realm can use it. The tip jar is 122 lines with no seal logic of its own: coalqrc.IsSealed and coalqrc.Authorize. Repo (MIT): https://github.com/mohamedwael201193/coalmine

6. Limits, plainly: testnet live, mainnet [pending, or the link once it is real]. A refused request still pays storage. Escalate reveals your coin-type-118 key. Spends are CLI. Not audited. Break it and tell me.

Edit posts 6 (and 1 if needed) on the day mainnet lands. Never write "mainnet live" before `gno/MAINNET.md` exists with a working link.

## Community plan (all manual, by the owner)

1. **gnoverse/awesome-gno PR.** Read its CONTRIBUTING and list format first, then add one line in the matching section: `Coalmine - seed-anchored Quantum Recovery Commit registry (coalqrc) and vaults that refuse a sealed account's own key` with the repo link. Testnet link only until mainnet is real.
2. **Gno Discord.** One paragraph in the showcase or hackathon channel: the judge page, the two headline transactions, and an open ask to seal a test account and try to steal from it. Answer replies the same day.
3. **The post-quantum discussion on GitHub.** Read issue #6575 and PR #6537 first. Comment once, on topic: a working seed-anchored registry that matches the LAWS wording, with `IsSealed` as a signal a freeze process could read, the repo link, and the limits. Offer it as a reference, do not push it.
4. **Find a second importer.** Ask in the Discord post for one realm author who wants `coalqrc.IsSealed` or `Authorize` in their realm, and help them wire it. One outside import is worth more than any post.
5. **Keep it alive.** At least two public updates a month and a monthly release note, as the rules update asks.
