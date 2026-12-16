# Coalmine rescue tool (v4)

The part of Coalmine that needs your secret words runs here, on your own computer, offline. No website,
Coalmine's included, ever sees a seed or recovery words.

There are two kinds of words, and the tool never mixes them up:

- **Wallet phrase**: the seed phrase of your wallet (Adena). It is needed only to PROVE the seed when someone
  sealed your account first. A normal seal does not use it at all.
- **Recovery words**: 24 NEW words that `recovery-new` makes. They generate the 64 one-time keys of both
  Lamport trees (SHA-256 and Keccak-256). Write them on paper, offline. They are not your wallet phrase.

## Start it

Windows (PowerShell), or double-click `rescue.exe`:

```
git clone https://github.com/mohamedwael201193/coalmine
coalmine\tools\rescue\rescue.exe
```

macOS or Linux (Terminal):

```
git clone https://github.com/mohamedwael201193/coalmine
sh coalmine/tools/rescue/start.sh
```

Ready builds are included for Windows x64, Apple Silicon, Intel Macs and Linux x64 (`bin/`, with
`bin/SHA256SUMS.txt`). Anything else: install Go and run `go run .` in this folder.

The builds are reproducible, so you can check that they come from this source. With Go 1.26.5, in this
folder:

```
CGO_ENABLED=0 GOOS=linux  GOARCH=amd64 go build -trimpath -ldflags "-s -w" -o bin/rescue-linux-x64 .
CGO_ENABLED=0 GOOS=darwin GOARCH=arm64 go build -trimpath -ldflags "-s -w" -o bin/rescue-macos-apple .
CGO_ENABLED=0 GOOS=darwin GOARCH=amd64 go build -trimpath -ldflags "-s -w" -o bin/rescue-macos-intel .
CGO_ENABLED=0 GOOS=windows GOARCH=amd64 go build -trimpath -ldflags "-s -w" -o rescue.exe .
```

The SHA-256 of each file then matches `bin/SHA256SUMS.txt`. (`go build` with no `-o` writes `rescue.exe`
here on Windows: use `go build -o NUL .` or `go vet .` when you only want to type-check.)

## Choose the network

The tool works on two networks with the same realm names and the same namespace, and it never picks one for you.

| | Mainnet | Testnet Onyx |
|---|---|---|
| chain id | `gnoland-1` | `onyx-1` |
| RPC | `https://rpc.gno.land:443` | `https://rpc.onyx.testnets.gno.land:443` |
| a new seal becomes final after (K) | about 24 hours | about 3 minutes |
| coins | real GNOT | test GNOT with no value |

- **Guided mode** asks first: `1` Mainnet or `2` Testnet Onyx. An empty or other answer asks again. The choice is shown in every confirmation and sets the chain id, the RPC and the waiting time wording for everything that follows. Signing for the wrong chain makes the proof useless, so check the line `Network: ...` before you type `send`.
- **Command line**: `--net mainnet` or `--net onyx` sets `--chain-id` and `--remote` together. `--chain-id gnoland-1` alone also uses the mainnet RPC. With no flag the old default stays (`onyx-1` on the Onyx RPC), so existing commands and test vectors do not change. A `--net` that contradicts an explicit `--chain-id` is refused.
- Before a command signs or reveals anything, it asks the RPC which network it is (`/status`) and refuses, signing nothing, when that is not the chain id in use.

Fees: the tool asks for 60M gas for `Spend` / `Withdraw` (measured 26-34M) and 70M for `Rotate` (measured 36.5M), and sets the fee to gas/1000 + 10 ugnot, a price both chains accept (about 0.06 GNOT at most for a send). The real transaction's gas is taken from the node's simulation plus a margin.

## What it asks (guided mode)

1. **Make my recovery words**: prints 24 new words once. They are not saved.
2. **Seal my account, one click**: asks for the recovery words and shows the two Merkle roots to paste into
   the site's Seal box (`coalseal.SealWithKey`). Adena sends it from your account. Nothing about your wallet
   phrase is used or revealed.
3. **Someone sealed first: Commit**, 4. **Seal**: the seed is the court of appeal. Asks for the wallet phrase,
   lets you pick your address from a list, and builds `Commit` and then `SealWithXpub`. It keeps the salt in
   `coalmine-seal-<address>.json` next to the tool (not a secret, moves no funds).
5. **Escalate**: last resort. You must type `ESCALATE`, because it publishes the coin-level key m/44'/118'.
6. **Move coins out** (vault `coalvault`, tip jar `coaltips`): asks for the destination and amount, reads the
   chain (public data only) to check that the recovery words match the seal, to find the epoch and the next
   unused one-time key, shows the fee, and signs and sends only after you type `send`. It records each key before
   signing (`coalmine-leaves-<address>.json`), so no key ever signs twice, even if a send fails. This is the
   tool's only network call: a browser wallet cannot carry the 44 KB proof.
7. **Rotate to new recovery words**: asks for the wallet phrase (to simulate the call with the account's own key), builds the unsigned `Rotate` transaction, has the chain simulate it, and saves it as a file.

## Command line

Every step also exists as a plain command. Secrets come from stdin only, never from arguments or the
environment. Where two phrases are needed they are two lines: the wallet phrase first, the recovery words
second (for `rotate`: the wallet phrase, then the OLD recovery words, then the NEW ones). Run `rescue help`.

Second-review safety (see `gno/BUILD_V4.md`, "Changes after second review", E): the signing commands read the chain first and refuse a sealed-but-wrong epoch or a leaf already used on chain; every leaf is recorded in `saltDir()/coalmine-ledger-<fp>.json` with the exact message it signed, and a second, different message for the same leaf is refused; a retry resends the saved signed bytes (answer `resend`); `escalate` is simulated before anything is printed; the same words on a second account print a warning.

Third-review safety (`gno/BUILD_V4.md`, "Changes after third review"): `escalate` first reads `CommitInfo` from the registry and sends nothing (no k, no c, not even to the simulation) unless the ancestor commit exists and is old enough; `rotate` is simulated like `escalate` before anything is printed, so it also needs the wallet phrase (first line) to sign the simulation with the account's own key; the ledger is written under a lock file and fsynced, and re-read under the lock, so two runs at once keep both entries. The ledger is local: keep `coalmine-ledger-<fp>.json` together with the recovery words, because on another machine the tool only knows the leaves that are burned on chain.

| Command | stdin | Result |
|---|---|---|
| `recovery-new` | none | 24 new words and their roots |
| `roots --addr G` | recovery | `root_sha`, `root_kec` of that account (the roots are per account, second review) |
| `seal-key --addr G --out F` | recovery | args and unsigned tx for `coalseal.SealWithKey(rootSha, rootKec)` |
| `commit --index I [--salt] [--kind xpub|ancestor]` | wallet, recovery | `h_xpub` and `h_ancestor` (one commit per tier), args for `Commit` of the chosen kind |
| `seal-xpub --index I --salt S` | wallet, recovery | args for `SealWithXpub` (must be sent by the account) |
| `escalate --index I --salt S` | wallet, recovery | args for `Escalate` (reveals m/44'/118') |
| `rotate --addr G --epoch E --out F` | wallet phrase, old recovery, new recovery | unsigned `Rotate` tx (always leaf 63, the leaf reserved for it; the new words must be brand new) |
| `authorize --addr G --consumer C --payload P --leaf L --epoch E` | recovery | base64 proof for `coalseal.Authorize` |
| `spend --addr G --consumer coalvault\|coaltips --to T --amount N --leaf L --epoch E --out F` | recovery | unsigned `Spend` / `Withdraw` tx |
| `keys --addr G --keys FILE --batch N --leaf L --epoch E --out F` | recovery | unsigned `coalkeys.Register` of 1 to 128 public keys. FILE has one key per line, `<algo> <hex>`; the tool hashes them (SHA-256 and Keccak-256), prints the entries `<algo>:<length>:<sha256>:<keccak256>`, and signs `register:N:...` with one-time key L. N must be `coalkeys.BatchCount + 1` (checked on chain) |
| `keys-revoke --addr G --batch N --leaf L --epoch E --out F` | recovery | unsigned `coalkeys.Revoke` of batch N (signs `revoke:N`; checked against `BatchCount`) |
| `derive --account N --index I [--ancestor]` | wallet | address, account xpub, coin key with `--ancestor` |
| `vectors --repo DIR` | none | writes the Gno test vector files (see below) |

`keys` and `keys-revoke` take the same `--net`, `--chain-id`, `--remote` and `--epoch` flags as `spend`, ask the RPC which network it is before signing, check the seal, the epoch, the recovery words and the leaf on chain, and record the leaf in the same ledger. `keys` asks for `40M + 7M per key` gas (measured in the test VM: 18.6M for 1 key, 217M for 64, 430M for 128), `keys-revoke` for 500M (216M measured for 128 keys). A key file is refused when it has a bad algorithm name (1 to 32 characters of `a-z`, `0-9`, `-`), odd or empty hex, a key over 1,000,000 bytes, a repeated key, no key, or more than 128 keys.

All flags accept `--json`. The proof argument is standard base64 of 33,152 bytes (44,204 characters), which is
how a `[]byte` argument is passed to a realm function.

## It is the second implementation

`lamport.go` implements the one-time signatures from the spec without sharing any code with the Gno
packages. `rescue vectors --repo ../..` writes `vectors_test.gno` into `gno/p/lamport2`, `gno/p/sealcore`,
`gno/r/coalseal`, `gno/r/coalvault`, `gno/r/coaltips` and `gno/r/coalkeys`; the Gno tests verify the Go tool's proofs, commit hash
and messages, and `go test` checks that the committed files are exactly what the tool writes now.

```
go test ./...
```
