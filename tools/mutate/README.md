# Mutation testing of the Coalmine Gno packages

`mutate.py` (Python 3 standard library only) makes one small change at a time to the deployed source of a package, runs that package's tests, and reports whether the tests noticed. A change the tests do not notice is a behaviour nobody tested.

The deployed `.gno` files never change. The tool copies the whole `gno/` tree (and `gnowork.toml`) to a temporary directory per worker, applies ONE mutant there, runs `gno test .` in the package directory and puts the file back.

## Run it

```
python tools/mutate/mutate.py --jobs 6 --max 0 p/sealcore       # every mutant of one package
python tools/mutate/mutate.py --list p/sealcore r/coalseal      # only count the mutants
python tools/mutate/mutate.py --max 60 --seed 1337 p/sealcore   # a deterministic sample
python tools/mutate/mutate.py --summary p/lamport2 p/bip32proof p/sealcore r/coalseal p/vaultcore4 r/coalvault r/coaltips r/coalkeys r/coalcanary3
tools/mutate/rerun_survivors.sh p/sealcore                       # re-run only the open survivors after adding a test
```

Needs `gno` (default `D:/route/gnotools/bin/gno.exe`, or set `GNO=` or `--gno`). Results go to `tools/mutate/results/<pkg>.json` (one record per mutant: file, line, operator, old and new text, status, the first failing test lines). Hand-reviewed equivalent or untestable mutants, with the reason, are in `equivalent.json` and are merged into the results on every write.

## Mutants

One per site, in non-test, non-filetest `.gno` files only:

| operator | change |
|---|---|
| `cmp` | `<` `<=` `>` `>=` `==` `!=` flipped to the neighbouring operator |
| `logic` | `&&` and `\|\|` swapped |
| `arith` | `+` and `-` swapped, on lines that index a slice, mention a height, index, leaf, offset or `len(` (lines with a string literal are skipped: that is string concatenation) |
| `retbool` | `return true` and `return false` swapped |
| `offbyone` | an integer literal next to a comparison operator, `n` to `n+1` and `n-1` |
| `delpanic` | a single-line `panic(...)` statement removed |

Classification: **killed** (a test fails), **invalid** (the mutant does not parse or typecheck; this gno build reports that as a nil-pointer error at `:0` with no `--- FAIL` line, which is how the tool tells it from a failing test), **survived** (all tests pass), **timeout** (more than `--timeout`, default 300 s), **error** (the tool could not start `gno test`; it retries a lock on the shared module cache up to 12 times first). Nothing was sampled: every mutant of every package ran (`--max 0`).

## Result

Run on 2026-12-17 with `gno version: develop` (local build in `D:/route/gnotools`), 6 parallel workers, against the tests as committed with this change (including the `mutation_extra_test.gno` files and the filetests named below).

| package | generated | killed | invalid | survived | equivalent | untestable | real survivors | timeouts |
|---|---|---|---|---|---|---|---|---|
| `p/lamport2` | 31 | 23 | 7 | 1 | 1 | 0 | 0 | 0 |
| `p/bip32proof` | 229 | 216 | 0 | 13 | 13 | 0 | 0 | 0 |
| `p/sealcore` | 175 | 164 | 0 | 11 | 11 | 0 | 0 | 0 |
| `p/vaultcore4` | 138 | 132 | 0 | 6 | 6 | 0 | 0 | 0 |
| `r/coalseal` | 73 | 68 | 0 | 5 | 5 | 0 | 0 | 0 |
| `r/coalvault` | 55 | 48 | 0 | 7 | 4 | 3 | 0 | 0 |
| `r/coaltips` | 32 | 31 | 1 | 0 | 0 | 0 | 0 | 0 |
| `r/coalkeys` | 151 | 144 | 0 | 7 | 7 | 0 | 0 | 0 |
| `r/coalcanary3` | 46 | 40 | 2 | 4 | 4 | 0 | 0 | 0 |
| **total** | **930** | **866** | **10** | **54** | **51** | **3** | **0** | **0** |

Killed / (generated - invalid - equivalent) = 866 / 869 = 99.7%. The 3 not killed are the untestable ones below.

### Before and after

Before any test was added, the existing suites let **190** mutants survive (`p/lamport2` 3, `p/sealcore` 44, `r/coalseal` 34, `p/vaultcore4` 67, `r/coalvault` 16, `r/coalkeys` 26). The per-mutant records of that first run for five packages are in `results/first-run/`. In that first run a few mutants were recorded wrongly because parallel `gno test` processes collided on the shared module cache lock; the tool now retries those, and the table above is from a clean run.

The first run of the three newest packages (`p/bip32proof` 229 mutants, `r/coaltips` 32, `r/coalcanary3` 46) left 23 survivors in a 150-mutant sample of `p/bip32proof` (the sample was only used to write tests), 9 in `r/coaltips` and 22 in `r/coalcanary3`; the table above is the final full run of all 229 `p/bip32proof` mutants after the new tests (the full run took 1205 s with 6 workers, no timeouts).

Most of the 190 were real: unpinned boundaries (leaf 64 aliasing leaf 0 in `lamport2.Check`, hardened BIP-32 index at exactly 2^31, a payload of exactly 1024 bytes, a 1-byte key and a 1,000,000-byte key in `coalkeys`), whole checks never exercised (`CheckInvariants` was only ever run on healthy state, so none of its violation branches were tested), paging and rendering edges (exactly one row on a page, exactly one full page, the "backed" line when the bank equals the liabilities, JSON list separators), and the root-holder scan in `sealcore.heldByOther` (a replaced or provisional holder listed before a final holder). New tests were written for each, in NEW files only:

- `gno/p/lamport2/mutation_extra_test.gno`, `gno/p/sealcore/mutation_extra_test.gno`, `gno/p/vaultcore4/mutation_extra_test.gno`, `gno/r/coalseal/mutation_extra_test.gno`, `gno/r/coalkeys/mutation_extra_test.gno`, `gno/p/bip32proof/mutation_extra_test.gno` (hardened-index boundary at exactly 2^31 in every layer, the ECDSA point-at-infinity result, scalar range of r and s, field-limb edges, HMAC key lengths 127/128/129 against Python), `gno/r/coaltips/mutation_extra_test.gno` (1 ugnot tip, 0 refused, the int64 counter boundary, the backing check at exactly bank == owed, withdrawals of 1 ugnot and of the whole jar), `gno/r/coalcanary3/mutation_extra_test.gno` and seven filetests (a song at block 1 with 1 ugnot and with 0, funding after the song, a second song, zero-amount funding, a realm funding, the silent render)
- `gno/r/coalvault/mutation_unsynced_filetest.gno` (the canary sings at block 1 and the vault has not copied it yet), `mutation_pay_filetest.gno` (a 1 ugnot deposit and a 1 ugnot request are really paid), `mutation_unbacked_filetest.gno` (coins claimed but never received abort the deposit), `mutation_viarealm_filetest.gno` (a realm cannot deposit). These must be filetests: an aborted call inside a unit test does not roll back state in this test harness, and the canary can sing only once.

Test files are not deployed. No non-test code changed.

### Survivors that stay, and why

`equivalent.json` holds one line of reasoning per mutant. In short:

- Guards that duplicate another check with the same outcome (for example `coalseal.Authorize`'s leaf range, repeated with the identical message in `sealcore.authorize`; `coalkeys.IsRegisteredDigest` guards that `validEntry` already implies).
- Zero-padding in `idKey` (a no-op at width 20), shifts by 64 on a `uint64`, the unused `used` counter in `sealcore.CheckInvariants`.
- `init()` panics that fire only if a constant configuration is invalid.
- `heldByOther` carrying on after it already found a holder, which only changes speed.

Three are **untestable** here, not equivalent: `coalvault` lines 128, 142 and 163 refuse session keys, and the `gno test` runtime has no way to create a session. The same refusal is tested one layer down (`vaultcore4.Request` with `isSession = true`).

An "equivalent" label is a judgement made by reading the code, not a proof. Each line in `equivalent.json` says what was read.

## Limits

- Mutation testing says which edits the tests catch, not that the code is correct. A 99.5% score on these operators does not cover other mutations, missing features, or the cryptography being the right cryptography.
- The operator set is small and syntactic. It does not mutate string constants, struct fields or call arguments.
- Results come from one machine and one gno build; the numbers can differ slightly on another (timeouts depend on load).
