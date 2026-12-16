# Security

Plain words: what Coalmine protects, from whom, and where it stops. Every number below was checked against the code (`gno/p/sealcore/sealcore.gno`, `gno/p/vaultcore4`) and the mainnet record in [gno/MAINNET.md](gno/MAINNET.md).

## What is protected

Coins held by a realm that asks the registry `coalseal`. Today that means `coalvault`, `coaltips` and `coalkeys`, and any realm of yours that calls `coalseal.IsBound` or `coalseal.Authorize` ([README](README.md#use-it-from-your-realm)).

From whom:

- **A holder of your ordinary private key.** Once your account is sealed, that key moves nothing in those realms. The request is refused and the caller is written into the Hall of Thieves. Coins leave only on a one-time, hash-based signature.
- **A future quantum attacker** who can derive your ordinary key from your public key. One-time Lamport signatures need only SHA-256 and Keccak-256 to stay unforged. (The canary realm `coalcanary3` locks the vault if anyone ever signs for an account whose key nobody can know.)

## What is not protected

- **Accounts imported from a raw private key cannot use the seed appeal.** There is no seed to prove. They can still seal and spend with one-time keys.

- **Coins left in your wallet.** A seal does nothing for them. Move what you care about into a realm that asks the registry.
- **Unsealed vault deposits wait about 80 minutes before a request pays.** The vault delay is `W = 1200` blocks (about 78 minutes at the measured 3.9 s per block; `ChainParams` in `p/sealcore`, Onyx uses 30). If you never seal, a thief with your key who asks for your deposit is paid after that delay unless you seal inside it.
- **A thief who seals first wins if the owner does nothing for about 24 hours.** A seal made with only the ordinary key (`SealWithKey`) is provisional for `K = 21600` blocks (about 23.4 hours). Inside that window your seed phrase can replace it (`Commit` then `SealWithXpub`, or `Escalate`; each is final after `D2 = 1200` blocks). After the window the thief's seal is final and nothing replaces it. Watch your account until your own seal is final.
- **Alerts.** [tools/watch](tools/watch) pushes a message to your phone (ntfy) when your account is sealed, re-sealed or refused; it only tells you, it cannot act for you.
- **Until a seal is final nobody can withdraw, the owner included.** After a one-click seal your coins rest for about 24 hours.
- **A seed phrase that leaks before your seal is final defeats it.** After the seal is final, a leaked seed changes nothing for the sealed coins.
- **The seed proof publishes something.** `SealWithXpub` publishes your account's extended public key. With one leaked key, that opens the other addresses of the same wallet account, so move those first. `Escalate` publishes the hardened `m/44'/118'` parent private key of every Cosmos-type account of that seed, so move everything afterwards. A one-click seal publishes neither.
- **Never export or share your account's extended public key (xpub).** Some wallets offer it as a harmless watch-only export. Here it is part of the appeal: a thief who has both your ordinary key and your xpub can make the same seed proof you can.
- **Lose the 24 recovery words and a final seal cannot be spent.** Nobody can reset it, us included.
- **The on-chain `coalseal` home text is wrong about cost.** It says "a small refundable-style storage deposit for the few hundred bytes it stores". A seal stores about 15.7 KB and costs about 1.2 to 1.6 GNOT of storage deposit, and nothing removes a seal. The package is immutable on mainnet, so the text stays. The README and the app say the true figures.
- **Not audited by a third party.** Three adversarial reviews during the build found real holes; each one is fixed and kept as a test with the attack reversed ([gno/BUILD_V4.md](gno/BUILD_V4.md)). That is our own process, not an audit.
- **No admin key, no pause, no upgrade.** That removes an operator as an attack surface and also means we cannot fix a bug in deployed code. A fix would be a new realm that users move to.

## If your key leaks

The step-by-step answer is in the README, section "If your key leaks: what to do". The short version: when a sweeper keeps the account empty, `SealWithXpub` (sent by the account) is out of reach and the path is `Escalate` from another wallet, which reveals more. A relayed xpub proof would avoid that trade and would need a new realm.

## Check it yourself

`node tools/verify/verify.mjs` compares every source file on chain with the repo, replays the mainnet transaction table and checks the thief's destination holds nothing. See [JUDGES.md](JUDGES.md).

## Report a problem

Open an issue at https://github.com/mohamedwael201193/coalmine/issues. A theft path in the live realms is worth saying so in the title.
