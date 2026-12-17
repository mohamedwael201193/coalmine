package bip32proof

import "testing"

const gPubHex = "0279be667ef9dcbbac55a06295ce870b07029bfcdb2dce28d959f2815b16f81798"

func tChain() []byte {
	c := make([]byte, 32)
	for i := range c {
		c[i] = byte(i + 1)
	}
	return c
}

// The hardened boundary, exactly 2^31, at every layer that checks it.
func TestHardenedBoundaryExact(t *testing.T) {
	g, ok := decompress(tUnhex(gPubHex))
	if !ok {
		t.Fatal("G")
	}
	// ckdPub itself (not only its callers) refuses a hardened index and a wrong-length chain code
	if _, _, ok := ckdPub(g, tChain(), 0x80000000); ok {
		t.Fatal("ckdPub must refuse index 2^31")
	}
	if _, _, ok := ckdPub(g, tChain(), 0xFFFFFFFF); ok {
		t.Fatal("ckdPub must refuse index 2^32-1")
	}
	if _, _, ok := ckdPub(g, tChain(), 0x7FFFFFFF); !ok {
		t.Fatal("ckdPub must accept index 2^31-1")
	}
	if _, _, ok := ckdPub(g, tChain()[:31], 0); ok {
		t.Fatal("ckdPub must refuse a 31-byte chain code")
	}
	// ckdPrivHardened: i = 2^31 would overflow into the hardened offset; 2^31-1 is the last valid account
	k := fe{1, 0, 0, 0}
	if _, _, ok := ckdPrivHardened(k, tChain(), 0x80000000); ok {
		t.Fatal("ckdPrivHardened must refuse i = 2^31")
	}
	if _, _, ok := ckdPrivHardened(k, tChain(), 0x7FFFFFFF); !ok {
		t.Fatal("ckdPrivHardened must accept i = 2^31-1")
	}
	// public API
	if _, _, err := CKDpub(tUnhex(gPubHex), tChain(), 0x80000000); err == nil {
		t.Fatal("CKDpub must refuse index 2^31")
	}
	if _, _, err := CKDpub(tUnhex(gPubHex), tChain(), 0x7FFFFFFF); err != nil {
		t.Fatal("CKDpub must accept index 2^31-1: " + err.Error())
	}
	if err := VerifyXpub(tUnhex(gPubHex), tChain(), 0x80000000, address("")); err == nil || err.Error() != "index must be non-hardened (< 2^31)" {
		t.Fatal("VerifyXpub must refuse index 2^31 with the hardened message")
	}
	k32 := make([]byte, 32)
	k32[31] = 1
	if _, _, err := AccountXpubFromAncestor(k32, tChain(), 0x80000000); err == nil || err.Error() != "account must be < 2^31" {
		t.Fatal("AccountXpubFromAncestor must refuse account 2^31")
	}
	if _, _, err := AccountXpubFromAncestor(k32, tChain(), 0x7FFFFFFF); err != nil {
		t.Fatal("AccountXpubFromAncestor must accept account 2^31-1: " + err.Error())
	}
}

// ECDSA: when u1*G + u2*Q is the point at infinity the signature is invalid.
// Q = G, hash z = 1, r = n-1, s = 1: u1 = 1, u2 = n-1, so R = G + (n-1)G = nG = infinity.
func TestECDSAInfinityResult(t *testing.T) {
	pub := tUnhex(gPubHex)
	hash := make([]byte, 32)
	hash[31] = 1
	sig := make([]byte, 64)
	copy(sig[:32], tUnhex("fffffffffffffffffffffffffffffffebaaedce6af48a03bbfd25e8cd0364140")) // n-1
	sig[63] = 1
	if VerifyECDSA(pub, hash, sig) {
		t.Fatal("a signature whose R is the point at infinity must be refused")
	}
}

// r and s outside [1, n-1] are refused, each on its own.
func TestECDSAScalarRange(t *testing.T) {
	pub := tUnhex(gPubHex)
	hash := make([]byte, 32)
	hash[31] = 7
	one := make([]byte, 32)
	one[31] = 1
	n := tUnhex("fffffffffffffffffffffffffffffffebaaedce6af48a03bbfd25e8cd0364141")
	nPlus1 := tUnhex("fffffffffffffffffffffffffffffffebaaedce6af48a03bbfd25e8cd0364142")
	zero := make([]byte, 32)
	max := tUnhex("ffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff")
	for _, bad := range [][]byte{zero, n, nPlus1, max} {
		if VerifyECDSA(pub, hash, append(append([]byte{}, bad...), one...)) {
			t.Fatal("r out of range accepted")
		}
		if VerifyECDSA(pub, hash, append(append([]byte{}, one...), bad...)) {
			t.Fatal("s out of range accepted")
		}
		if VerifyECDSA(pub, hash, append(append([]byte{}, bad...), bad...)) {
			t.Fatal("r and s out of range accepted")
		}
	}
}

// Field helpers: every limb counts.
func TestFieldLimbEdges(t *testing.T) {
	// feLess decides on the lowest limb when all higher limbs are equal, and equal is not less
	if !feLess(fe{1, 5, 5, 5}, fe{2, 5, 5, 5}) || feLess(fe{2, 5, 5, 5}, fe{1, 5, 5, 5}) {
		t.Fatal("feLess low limb")
	}
	if feLess(fe{3, 4, 5, 6}, fe{3, 4, 5, 6}) {
		t.Fatal("feLess equal")
	}
	if !feLess(fe{9, 9, 9, 1}, fe{0, 0, 0, 2}) || feLess(fe{0, 0, 0, 2}, fe{9, 9, 9, 1}) {
		t.Fatal("feLess high limb")
	}
	// feSub with a borrow out of the top limb and no carry into it during the add-back of p
	a := fe{}
	b := fe{0, 0, 0, 0xFFFFFFFFFFFFFFFF}
	d := feSub(a, b)
	want := fe{0xFFFFFFFEFFFFFC2F, 0xFFFFFFFFFFFFFFFF, 0xFFFFFFFFFFFFFFFF, 0}
	if d != want {
		t.Fatal("feSub: 0 - (2^256 - 2^192) mod p")
	}
	if feAdd(d, b) != a {
		t.Fatal("feAdd(feSub(a, b), b) must give a back")
	}
}

// mulPoint of zero, or of infinity, is infinity.
func TestMulPointDegenerate(t *testing.T) {
	g, _ := decompress(tUnhex(gPubHex))
	if r := mulPoint(fe{}, g); !r.inf {
		t.Fatal("0*Q is infinity")
	}
	if r := mulPoint(fe{5, 0, 0, 0}, Aff{inf: true}); !r.inf {
		t.Fatal("k*infinity is infinity")
	}
}

// HMAC key of exactly 127, 128 and 129 bytes (the block size is 128: only longer keys are hashed first).
// Expected values from Python hmac/hashlib.
func TestHmacKeyLengthBoundary(t *testing.T) {
	want := map[int]string{
		127: "2f3d12f85bde0fabfd12cf68c7a25e7662138a1a181872c8bfb9d784e750d325b01966f4d907ef5e1f1bbc52292052a17c6bce69fc98e8a78292b414ba02a9e2",
		128: "a890e01f3af8899b603d7b242b1a98d904e46ef18a7c2fba20015e28453c824f45f797594fb42e0ed8c8a83828bed271395308c8f8502a6503b4330b746e46b6",
		129: "8aa6b6e52e2ec20138a8130915e3db063c657c137e83cd5630289aa93dd87dd5e405e20efd8c104e5800ab296268e6247df9645d3309e80cb4fdced52bea6e4f",
	}
	for n, w := range want {
		key := make([]byte, n)
		for i := range key {
			key[i] = 0x61
		}
		m := HmacSHA512(key, []byte("mutation probe"))
		if tHex(m[:]) != w {
			t.Fatal("HMAC-SHA512 with a key of length " + string(rune('0'+n/100)) + string(rune('0'+(n/10)%10)) + string(rune('0'+n%10)) + " is wrong")
		}
	}
}

// CKDpub names the hardened index as the reason, not a generic skip case.
func TestCKDpubHardenedMessage(t *testing.T) {
	_, _, err := CKDpub(tUnhex(gPubHex), tChain(), 0x80000000)
	if err == nil || err.Error() != "hardened index cannot be derived from a public key" {
		t.Fatal("index 2^31 must be refused as hardened")
	}
}

// The coin-level private key must be in [1, n-1]: zero and n are each refused.
func TestAncestorKeyRange(t *testing.T) {
	zero := make([]byte, 32)
	n := tUnhex("fffffffffffffffffffffffffffffffebaaedce6af48a03bbfd25e8cd0364141")
	for _, k := range [][]byte{zero, n} {
		if _, _, err := AccountXpubFromAncestor(k, tChain(), 0); err == nil || err.Error() != "private key out of range" {
			t.Fatal("key 0 or n must be refused as out of range")
		}
	}
}

// feRawSub subtracts every limb, including the top one.
func TestFeRawSubTopLimb(t *testing.T) {
	if feRawSub(fe{9, 8, 7, 5}, fe{4, 3, 2, 2}) != (fe{5, 5, 5, 3}) {
		t.Fatal("feRawSub must subtract all four limbs")
	}
	if feRawSub(fe{0, 0, 0, 1}, fe{1, 0, 0, 0}) != (fe{0xFFFFFFFFFFFFFFFF, 0xFFFFFFFFFFFFFFFF, 0xFFFFFFFFFFFFFFFF, 0}) {
		t.Fatal("feRawSub must borrow through the limbs")
	}
}
