# coalkeys: register new public keys with a seal

LAWS.md, "User Accounts", first item: the Quantum Recovery Commit must be one "that can be used to securely register/sign-for at least 64 new arbitrary (e.g. quantum-proof) public key bytes of any length determined in the future". `coalseal` is the commit. `coalkeys` is the register/sign-for part, as a separate consumer realm. It changes nothing in `coalseal`.

## Rules

- A key entry is `<algo>:<length>:<sha256 hex>:<keccak256 hex>`. `algo` is 1 to 32 characters of `[a-z0-9-]`. `length` is the decimal byte length of the raw public key, 1 to 1,000,000, no leading zero. The digests are 64 lowercase hex characters of the raw key bytes. Only digests go on chain, so the cost does not depend on the key length.
- A batch is 1 to 128 entries joined with `\n`, no trailing newline, no duplicates inside the batch.
- `Register(cur realm, addr address, leaf int64, entries string, proof []byte) int64` checks the batch, then calls `coalseal.Authorize(cross(cur), addr, leaf, RegisterPayload(n, entries), proof)` where n is the number this batch will get (per account, from 1). Returns n. One one-time key signs up to 128 new keys.
- `RegisterPayload(n int64, entries string) string` is `"register:" + n + ":" + sha256hex(entries) + ":" + keccak256hex(entries)`.
- `Revoke(cur realm, addr address, leaf, n int64, proof []byte)` marks batch n revoked for good, payload `"revoke:" + n`.
- Direct user calls must carry no coins (same guard as coaltips.Withdraw). The realm holds no coins, has no owner and no admin function. Anyone may submit; the signature is the authority.
- Reads: `IsRegistered(addr address, algo string, key []byte) bool` (hashes the raw key with both functions, needs length and both digests to match a live batch), `IsRegisteredDigest(addr, algo string, length int64, shaHex, kecHex string) bool`, `BatchCount(addr) int64`, `Batch(addr, n) (entries string, height, epoch int64, revoked bool)`, `KeyCount(addr) int64` (live keys).
- `Render`: home (what it is, live counters, how to import), `account/<addr>` (batches, entries with digests shortened, revoked flag, block), `ai` JSON like the other v4 realms. Validate the path; never echo raw input.
- Events: `Register` (addr, batch, count, leaf), `Revoke` (addr, batch, leaf).
- An account with no FINAL seal is refused by Authorize.
