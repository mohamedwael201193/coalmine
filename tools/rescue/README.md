# Coalmine rescue tool

The part of Coalmine that needs your seed phrase runs here, on your own computer, offline. No website,
Coalmine's included, ever sees a seed. Adena does not expose the account xpub or anything a seal needs,
so this is the only way to keep the seal anchored to the seed itself.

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

The builds are reproducible, so you can check that they come from this source. With Go 1.26.5 (the version these were built with), in
this folder:

```
CGO_ENABLED=0 GOOS=linux  GOARCH=amd64 go build -trimpath -ldflags "-s -w" -o bin/rescue-linux-x64 .
CGO_ENABLED=0 GOOS=darwin GOARCH=arm64 go build -trimpath -ldflags "-s -w" -o bin/rescue-macos-apple .
CGO_ENABLED=0 GOOS=darwin GOARCH=amd64 go build -trimpath -ldflags "-s -w" -o bin/rescue-macos-intel .
CGO_ENABLED=0 GOOS=windows GOARCH=amd64 go build -trimpath -ldflags "-s -w" -o rescue.exe .
```

The SHA-256 of each file then matches `bin/SHA256SUMS.txt`.

## Seal warning (siblings)

Before it makes a Commit or a Seal the tool prints: "Sealing publishes a value shared by every account made from this seed phrase. After that, if the key of any one of them leaks, all of them are open. Move coins out of the other accounts first, or use a new account." It lists the first five accounts of the seed, reads what each holds from the chain (public data only), names any other account that holds coins, and goes on only when you type yes. The no-install path is `web/public/coalmine-offline.html` (see the site's Seal page); this tool is the command-line alternative.

## What it asks

1. **What to do**: 1 Commit, 2 Seal, 3 Escalate, 4 Move coins out.
2. **Your seed phrase**, with echo off. It is never printed, saved or sent.
3. **Which address**: it lists the first five addresses of the seed (Adena's first account, then each
   "Add account"), so you match the one Adena shows instead of knowing about derivation indexes.
   Not in the list? Paste the address Adena shows and the tool checks the seed's first 100 accounts.
   If it is not there, the tool says so: an account made with "Create new wallet" has its own seed
   phrase, and one added with "Import private key" has none, so it cannot be sealed.

Then:

- **Commit** copies the JSON for the site's Commit box and saves the salt next to the tool
  (`coalmine-seal-<address>.json`). The salt is not secret and moves no funds; step 2 needs it.
- **Seal** finds that salt by itself and copies the JSON for the site's Seal box. Adena sends it from
  the sealed account.
- **Escalate** needs you to type `ESCALATE`, because it publishes the coin-level key m/44'/118'.
- **Move coins out** (vault `coalmine3`, drill `coaldrill3`, tip jar `coaltipjar`) asks for the
  destination and amount, reads the chain to find the next unused one-time key, shows the fee, and
  signs and sends only after you type `send`. It records each one-time key before signing
  (`coalmine-leaves-<address>.json`) so no key ever signs twice, even if a send fails. This is the
  tool's only network call; a browser wallet cannot carry the 34 KB proof.

The signed transaction is byte-for-byte what gno's own `vm.MsgCall` and `std.Tx` produce
(`TestSendBytesMatchGno`).

## Command line

Every step also exists as a plain command that reads the mnemonic from stdin only. Run `rescue help`.

```
go test ./...
```
