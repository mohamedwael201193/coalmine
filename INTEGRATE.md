# Integrate: make a sealed account's ordinary key useless in your realm

Coalmine's registry, `coalseal`, holds no coins. A realm that wants "this address moves nothing unless the owner signs with the sealed, quantum-safe one-time key" calls one function. If the signature is bad, the seal is not final, or the leaf was used, that function panics and your whole transaction aborts. There is no return value to forget to check.

Mainnet (`gnoland-1`), namespace `A` = `g1ae4tram78uupm0zteed05hdq88f49sg52t5a26`:

| What | Path |
|---|---|
| Registry (import this) | `gno.land/r/A/coalseal` |
| Example consumer: tip jar (132 lines, live) | `gno.land/r/A/coaltips` |
| Example consumer: vault | `gno.land/r/A/coalvault` |
| Packages the registry is built on | `gno.land/p/A/sealcore`, `gno.land/p/A/lamport2` |

Full paths are written out in [gno/MAINNET.md](gno/MAINNET.md); every source file on chain equals the file in `gno/`.

## The API (read it from [gno/r/coalseal/coalseal.gno](gno/r/coalseal/coalseal.gno))

```go
func Authorize(cur realm, addr address, leaf int64, payload string, proof []byte) // call with cross(cur); panics unless valid
func IsSealed(addr address) bool                                  // FINAL seal only
func IsBound(addr address) bool                                   // any seal, provisional or final
func SealInfo(addr address) (kind string, bindHeight, finalHeight int64, final bool)
func Epoch(addr address) int64                                    // rotations so far; part of every signed message
func NextLeaf(addr address) int64                                 // lowest unused leaf 0..62, -1 if none
func LeafUsed(addr address, leaf int64) bool
```

Rules, all enforced by `Authorize`:

- It must be called by a realm (a user call is refused) with `cross(cur)`. The calling realm's path is part of the signed message, so a signature made for your realm cannot be replayed in another one.
- `addr` must have a FINAL seal (on mainnet: 21,600 blocks, about 23.4 hours, after the seal; 1,200 blocks after a seed proof). A provisional seal is refused.
- `leaf` is 0..62. Leaf 63 is reserved for `Rotate`. Each leaf signs once; `Authorize` burns it.
- `proof` is exactly 33,152 bytes (a base64 transaction argument).
- The signed message is
  `coalseal:authorize:v4:<chain_id>:<registry path>:<your realm path>:<addr>:<rootSha>:<rootKec>:<epoch>:<leaf>:<payload>`
  and `payload` is yours to define. Put everything the owner approves in it (destination, amount, text) and rebuild it inside your realm from the call arguments, never from a caller-supplied string. Use a fixed prefix per function (`withdraw:`, `setnote:`) so one signature cannot be read as another.
- Do your state change after `Authorize` returns, and keep your own accounting invariant; `coaltips` shows both.

## (a) A minimal consumer that compiles and is tested

[examples/consumer](examples/consumer) is a real package (`gnomod.toml`, realm, test). The whole realm:

```go
package sealednote

import "gno.land/r/g1ae4tram78uupm0zteed05hdq88f49sg52t5a26/coalseal"

var notes = map[address]string{}

func SetPayload(text string) string { return "setnote:" + text }

func Set(cur realm, addr address, leaf int64, text string, proof []byte) {
	coalseal.Authorize(cross(cur), addr, leaf, SetPayload(text), proof)
	notes[addr] = text
}

func Note(addr address) string { return notes[addr] }
```

Run its test against the local `gno/r/coalseal` (the workspace resolves the import; no chain needed):

```
cd examples/consumer
gno test -v .
```

It seals an account with `SealWithKey`, skips past the seal window, then checks that a valid one-time signature is accepted once, a replay of the same leaf is refused, a signature for other text is refused, and an unsealed address is refused. `signer_test.gno` is the test-only Lamport signer; real signatures come from the tool below.

## (b) Paste this to your AI coding assistant

```text
Task: make my gno.land realm honour Coalmine seals, so a sealed account's ordinary private key cannot move anything in my realm.

Facts (verified against the deployed source):
- Import "gno.land/r/g1ae4tram78uupm0zteed05hdq88f49sg52t5a26/coalseal" (mainnet gnoland-1; the same code runs on the Onyx testnet under its own deployment).
- In every function that moves value or changes state on behalf of an address `addr`, call
    coalseal.Authorize(cross(cur), addr, leaf, payload, proof)
  BEFORE changing state. It panics on any problem and burns the one-time leaf, so never wrap it in recover and never ignore it.
- Signature of the function: Authorize(cur realm, addr address, leaf int64, payload string, proof []byte). leaf is 0..62 (63 is reserved). proof is exactly 33152 bytes.
- payload must be rebuilt inside my realm from the call arguments, with a fixed prefix per function, for example "withdraw:" + string(to) + ":" + strconv.FormatInt(amount, 10). Never accept the payload from the caller.
- Reads other realms may use: IsSealed(addr) (final seal only), IsBound(addr), SealInfo(addr) (kind, bindHeight, finalHeight, final), NextLeaf(addr), LeafUsed(addr, leaf).
- The function that takes the proof must take no coins from a user call, and anyone may relay the transaction: the signature is the authority.
- Reference consumers: gno/r/coaltips/coaltips.gno (132 lines) and examples/consumer/sealednote.gno (23 lines) in the Coalmine repo.

Do:
1. Add the import and the Authorize call to the functions I name, with a payload that names every value the owner approves.
2. Copy examples/consumer/signer_test.gno into my package and write a test like examples/consumer/sealednote_test.gno: seal with coalseal.SealWithKey, testing.SkipHeights(100) so the seal is final, then check: a valid proof works once; the same leaf again is refused; a proof over different arguments is refused; an unsealed address is refused. Message for the test signer: sealcore.AuthMessage("dev", registryPath, myRealmPath, addr, rootShaHex, rootKecHex, 0, leaf, payload).
3. Run `gno test .` and show me the output. Do not claim it passes unless you ran it.
Do not edit coalseal, sealcore or lamport2: they are deployed and cannot change.
```

## (c) Getting a real signature

The owner signs with the offline rescue tool ([tools/rescue/README.md](tools/rescue/README.md)); the recovery words never leave their computer:

```
rescue authorize --net mainnet --consumer gno.land/r/<ns>/<your realm> --addr g1... --leaf 0 --payload "setnote:hello"
```

It prints `proof_base64` (33,152 bytes) and the leaf it spent. Submit that as the `proof` argument of your function with `gnokey maketx call`. The web app at https://coalmine-drab.vercel.app does the same for `coalvault` and `coaltips`.

Seal your own account first: [coalseal on mainnet](https://gno.land/r/g1ae4tram78uupm0zteed05hdq88f49sg52t5a26/coalseal) (`SealWithKey`, one transaction).
