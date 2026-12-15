# Coalmine: DoraHacks submission pack (drafts)

Everything below is a draft for the owner to paste and post. Nothing has been submitted or posted. Deadline: 2026-12-18 01:00 UTC. Post the launch thread at least 12 hours before that (by 2026-12-17 13:00 UTC).

## Fields

**Name:** Coalmine
(No "Gno" prefix, no implied official connection.)

**Short description (under 200 characters):**
A Gno vault that stays safe when your secp256k1 key is public. Ownership moves to a seed proof plus Lamport signatures; leaked-key thefts are refused on chain and logged. Try it with no wallet.
(Count: 193 characters. Re-count after any edit.)

**Category / tags:** dApp, Realm, Security. Tags: Gno.land, Smart Contracts, Security.

**Links**
- Testnet realm (gnoweb): https://onyx.testnets.gno.land/r/g1ae4tram78uupm0zteed05hdq88f49sg52t5a26/coalmine
- Drill vault: https://onyx.testnets.gno.land/r/g1ae4tram78uupm0zteed05hdq88f49sg52t5a26/coaldrill
- Live demo: https://coalmine-drab.vercel.app/try
- Repo (MIT): https://github.com/mohamedwael201193/coalmine
- Demo video (YouTube, public, 2 to 5 min, English): TODO_PASTE_YOUTUBE_URL

## Details field (paste as is; first two lines must stay first)

```
Mainnet deployment link: TODO (gnoweb URL on https://gno.land, after mainnet deploy)
Mainnet realm or package path: TODO (gno.land/r/g1ae4tram78uupm0zteed05hdq88f49sg52t5a26/coalmine after mainnet deploy)

Testnet deployment (Onyx, onyx-1, live): https://onyx.testnets.gno.land/r/g1ae4tram78uupm0zteed05hdq88f49sg52t5a26/coalmine
Repo: https://github.com/mohamedwael201193/coalmine
Live demo (no wallet): https://coalmine-drab.vercel.app/try
Demo video: TODO_PASTE_YOUTUBE_URL

My key is public. My coins are not.

PROBLEM
Every wallet address is protected by one secp256k1 key. If that key leaks, or a quantum computer recovers it from a public key, whoever has it owns the funds. Nothing on chain can tell the owner from the thief.

WHAT COALMINE DOES
Coalmine is a Gno realm vault where a leaked curve key cannot move coins once the owner claims or the canary trips (production pays it after the W-block window otherwise; the drill vault is tripped from the start).
- Withdrawals clear through a window; a rightful owner can bind the account to a proof of the seed behind the key (BIP-32 account xpub, or the stronger coin-level ancestor) with commit-reveal, then spend only with hash-based Lamport one-time signatures.
- A thief holding just the leaked key can call Attempt: the realm verifies the signature on chain, answers "valid key, refused", moves nothing and logs it in the Hall of Thieves.
- A canary realm escrows a bounty at a hash-derived secp256k1 key. If anyone ever signs as it, the production vault trips and voids unsettled withdrawals.
- A drill vault publishes a throwaway private key so anyone can rehearse the theft and the rescue on live testnet state.

WHAT IS REAL ON CHAIN (Onyx testnet)
Realms: coalmine, coaldrill, coalcanary. Packages: bip32proof (BIP-32, secp256k1, ECDSA in pure Gno), lamport (dual-root SHA-256 + Keccak-256), coalcore (state machine). A real relayed Attempt from /try is at block 1,869,358, tx 88DE956BFB10FBB23FBA3889D01C614F16077BFA3FE656FD5D962FD8FB8A7A73, verdict "valid key, refused". All gas numbers, tx hashes and limits are in the repo (gno/DEPLOY_V2.md).

HONEST LIMITS
Testnet only so far; mainnet is pending (line 1 and 2 above will be filled in when deployed). Dispute window D2 is 20 blocks. Session-key refusal paths are coded but untested. Relayed attempts all appear under the relayer's address. Not audited.

NO EXTERNAL DEPENDENCY
The realms import only on-chain packages. The relayer and web app are optional clients.

REUSABLE
bip32proof and lamport are importable p/ packages, with a 5-line example in the README.
```

Do not publish the Details block until the two TODO lines are real mainnet values. Do not write "mainnet" anywhere else until then.

## Demo video script (target 3:30, limit 2 to 5 min, YouTube public, English)

Record 1080p, browser at 100%, a clean profile. Voice-over in English. No music needed. Use only live pages; do not edit numbers. Before recording: open the three tabs below and confirm `https://coalmine-relayer.onrender.com/health` answers (free Render instances sleep, the first call is slow).

Tabs: (1) https://coalmine-drab.vercel.app/ (2) https://coalmine-drab.vercel.app/try (3) https://onyx.testnets.gno.land/r/g1ae4tram78uupm0zteed05hdq88f49sg52t5a26/coaldrill:thieves

| Time | Shot | Voice-over (draft) |
|---|---|---|
| 0:00-0:15 | Landing hero, tagline visible | "My key is public. My coins are not. Coalmine is a Gno vault that keeps working after the owner's key has leaked." |
| 0:15-0:40 | Short slide or landing section: wallet key leaks, thief signs | "On any chain, one secp256k1 key is the whole account. If it leaks, or a quantum computer recovers it, the thief is indistinguishable from you." |
| 0:40-1:10 | Open /try; show the published drill key being read live from the realm, tagged LIVE | "This is a drill account on Onyx testnet. Its private key is published on purpose by the realm. I am going to steal from it, with a wallet-less browser." |
| 1:10-1:50 | Press sign, then send; show relayer note about the shared address | "My browser signs a withdrawal with the leaked key and a small relayer pays gas. The relayer is optional; any wallet can call the same function." |
| 1:50-2:20 | Result: "valid key, refused", tx hash, about 7 s; then open gnoweb :thieves, new row | "The realm verified the ECDSA signature on chain, confirmed it is valid, and refused. Nothing moved. The attempt is in the Hall of Thieves. Note the caller is the relayer; I say that on screen because it is how Attempt records callers." |
| 2:20-2:55 | gnoweb coaldrill overview: DRILL banner, trip height, balances, bank vs owed | "Same code as the production vault, tripped from deploy. Deposits are backed: the realm asserts bank balance covers everything owed after every write." |
| 2:55-3:30 | /judges page or README diagram: commit, claim, escalate, D2, Lamport spend | "The owner's side: commit-reveal claim of a seed proof, an ancestor proof beats an xpub-only claim during the dispute window, then spends only with Lamport one-time signatures, which are hash-based." |
| 3:30-3:55 | gnoweb coalcanary: S1 address, escrow, `VerifyRecipe` | "A canary key escrows a bounty. If anyone ever signs as it, the curve is broken in practice, and the vault trips." |
| 3:55-4:20 | README: import example, gas table, limits section | "bip32proof and lamport are plain p/ packages you can import. Gas is about 1.5 billion for an Attempt, and the limits are written down: a 20-block dispute window, untested session-key paths, a shared relayer address." |
| 4:20-4:40 | Network table: Onyx live, mainnet row | "Testnet is live. Mainnet: [say the true state at recording time; if still pending, say pending]." |
| 4:40-4:50 | Repo URL + live demo URL on screen | "Repo is MIT on GitHub. Try it at coalmine-drab dot vercel dot app slash try." |

Cut to 3 minutes if needed by dropping the 0:15-0:40 and 3:30-3:55 rows. Add English subtitles if the voice is not clear.

## Launch thread (6 tweets, draft, post yourself)

1. Your Gno address is one secp256k1 key. If it leaks, or quantum recovers it, the thief looks exactly like you. I built Coalmine: a vault where the seed holder can veto a leaked-key withdrawal before it clears. My key is public. My coins are not. [demo video link]

2. Try the theft yourself, no wallet: coalmine-drab.vercel.app/try. The realm publishes a drill key. Your browser signs a withdrawal with it. The realm checks the signature on chain and answers "valid key, refused". 7 seconds, one tx.

3. Proof it landed: Hall of Thieves on the Onyx testnet, block 1,869,358, tx 88DE956B...FB8A7A73. https://onyx.testnets.gno.land/r/g1ae4tram78uupm0zteed05hdq88f49sg52t5a26/coaldrill:thieves

4. How the owner stays in control: clearing window on withdrawals, commit-reveal claim of a BIP-32 seed proof (an ancestor proof beats an xpub-only one), then spends only with Lamport one-time signatures (hash-based, post-quantum). Plus a canary key with an escrowed bounty that trips the vault.

5. It is all Gno: bip32proof, lamport and coalcore are importable p/ packages. Five lines to verify a BIP-32 ownership proof or a Lamport signature in your own realm. Repo (MIT): https://github.com/mohamedwael201193/coalmine

6. Honest limits: testnet live, mainnet pending (I will post the link when it is real). 20-block dispute window, session-key paths untested, relayed attempts share one address, not audited. Break it, tell me. Feedback and issues welcome.

Edit tweet 6 on the day mainnet lands. Never state "mainnet live" before the two Details lines are filled with a working link.

## Community plan (all manual, by the owner)

1. **gnoverse/awesome-gno PR.** Fork https://github.com/gnoverse/awesome-gno, read its CONTRIBUTING and list format first, add one line under the matching section (realms/tools/security), keep it to a single entry: `Coalmine - vault that stays safe when the curve key is public (bip32proof, lamport packages)` with the repo link. Open the PR with a short description and the testnet link. Do not claim mainnet.
2. **Gno Discord.** Post in the showcase/hackathon channel: one paragraph, the /try link, the Hall of Thieves link, and a request to try breaking the drill. Answer replies the same day.
3. **GitHub issue #6575 showcase.** https://github.com/gnolang/gno/issues/6575 is the open post-quantum signatures discussion ("accounts-first vs validators-first"). Read the thread first. Comment once, briefly, on-topic: a working in-realm approach (hash-based Lamport spend authority plus BIP-32 seed proof) with the repo link and the honest limits. Do not hijack the thread; offer the packages as a reference.
4. **Retention (stated in the rules update):** keep >= 2 public updates a month, cut a release per month, and watch for another project importing the packages. Ask in the Discord post for anyone who wants to import `bip32proof` or `lamport`.
