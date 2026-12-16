# coalkeys: register new public keys with a seal

LAWS.md, "User Accounts", first item: the Quantum Recovery Commit must be one "that can be used to securely register/sign-for at least 64 new arbitrary (e.g. quantum-proof) public key bytes of any length determined in the future". `coalseal` is the commit. `coalkeys` is the register/sign-for part, as a separate consumer realm. It changes nothing in `coalseal`.

## Rules

- A key entry is `<algo>:<length>:<sha256 hex>:<keccak256 hex>`. `algo` is 1 to 32 characters of `[a-z0-9-]`. `length` is the decimal byte length of the raw public key, 1 to 1,000,000, no leading zero. The digests are 64 lowercase hex characters of the raw key bytes. Only digests go on chain, so the cost does not depend on the key length.
- A batch is 1 to 128 entries joined with `\n`, in strictly ascending byte order (so no duplicates), no trailing newline. An account has at most 16 live batches.
- `Register(cur realm, addr address, leaf int64, entries string, proof []byte) int64` checks the batch, then calls `coalseal.Authorize(cross(cur), addr, leaf, RegisterPayload(n, entries), proof)` where n is the number this batch will get (per account, from 1). Returns n. One one-time key signs up to 128 new keys.
- `RegisterPayload(n int64, entries string) string` is `"register:" + n + ":" + sha256hex(entries) + ":" + keccak256hex(entries)`.
- `Revoke(cur realm, addr address, leaf, n int64, proof []byte)` marks batch n revoked for good, payload `"revoke:" + n`.
- Direct user calls must carry no coins (same guard as coaltips.Withdraw). The realm holds no coins, has no owner and no admin function. Anyone may submit; the signature is the authority.
- Reads: `IsRegistered(addr address, algo string, key []byte) bool` (hashes the raw key with both functions, needs length and both digests to match a live batch), `IsRegisteredDigest(addr, algo string, length int64, shaHex, kecHex string) bool`, `BatchCount(addr) int64`, `Batch(addr, n) (entries string, height, epoch int64, revoked bool)`, `KeyCount(addr) int64` (live keys).
- `Render`: home (what it is, live counters, how to import), `account/<addr>` (batches, entries with digests shortened, revoked flag, block), `ai` JSON like the other v4 realms. Validate the path; never echo raw input.
- Events: `Register` (addr, batch, count, leaf), `Revoke` (addr, batch, leaf).
- An account with no FINAL seal is refused by Authorize.

## As built (gno/r/coalkeys)

- `Revoke` checks that the batch exists and is not revoked, and `Register` checks the batch and the limit of 16 live batches, before the signature: a refused call burns no one-time key. `Batch` returns `""` for a batch that does not exist. `KeyCount` counts the entries in live batches, so a key listed in two batches counts twice, and it stays registered until both are revoked.
- A batch is stored as one string. The first build kept a tree node per key and cost about 2.5 KB a key (16 GNOT of deposit for 64 keys). Lookups are a binary search over the sorted lines: the dearest one, 16 full batches and a key in none of them, takes about 37M gas in the test VM.
- `Render`: `""`, `ai`, `account/<addr>[/<page>]` (10 batches a page, newest first), `account/<addr>/batch/<n>` (at most 128 rows). Anything else is "Not found" and nothing from the path is echoed.
- Test VM gas, one call alone, the Authorize proof check included: Register 1 key 18.5M, 64 keys 200M, 128 keys 384M; Revoke of a 128-key batch 94M.
- Measured on Onyx (2026-12-16, account `g17asv6jhqlrh5aauhpm4g2pqay3qcrakrqh708m`), one one-time key each:

| Call | Gas used | Storage deposit | Tx |
|---|---|---|---|
| Register 1 key | 29.6M | 0.45 GNOT | `sBfh/vEgjM5MTQCjeQ3lYm3jRpjTu9vEt6UX0iKcZwU=` |
| Register 64 keys (32 of them 1,952 bytes long) | 222.6M | 1.26 GNOT | `6XXjFitMj7Oey399MwxZPud/xLMgD7RXHBq2nAKs5uw=` |
| Register 128 keys | 418.7M | 2.20 GNOT | `xwpdLPKo7jRhF81X+tgIw2gkAthbofmSrBO0EXKcA24=` |
| Revoke the 128-key batch | 109.6M | 0.0007 GNOT | `BiV64kpSCn4e5oDtgNi7IF5Tl6Gp5WS3fJ0BZzBM0sg=` |
