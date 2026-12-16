package sealcore

import (
	"chain"
	"strings"
	"testing"
)

// Added after mutation testing (tools/mutate): behaviours no earlier test pinned.

func TestMutNewAcceptsMinimalConfig(t *testing.T) {
	_, err := New(Config{Instance: "i", ChainID: "c", N: 1, K: 1, D2: 1})
	mustOK(t, err, "N, K, D2 = 1 is the smallest valid configuration")
	for _, c := range []Config{
		{Instance: "i", ChainID: "c", N: 0, K: 1, D2: 1},
		{Instance: "i", ChainID: "c", N: 1, K: 0, D2: 1},
		{Instance: "i", ChainID: "c", N: 1, K: 1, D2: 0},
	} {
		_, err = New(c)
		mustErrHas(t, err, "must be >= 1", "zero parameter")
	}
}

func TestMutHardenedIndexAndAccountAreRefused(t *testing.T) {
	sha, kec := roots(sgA)
	r := newR(t)
	x := xpubIn(alice, sha, kec, salt(1))
	x.Index = 0x80000000
	_, err := r.SealWithXpub(x, 100)
	mustErrHas(t, err, "non-hardened", "xpub index 2^31")
	x.Index = 0x7fffffff // the largest allowed index passes this check and fails later
	_, err = r.SealWithXpub(x, 100)
	mustErr(t, err, "xpub index 2^31-1 without commit")
	if strings.Contains(err.Error(), "non-hardened") {
		t.Fatal("2^31-1 is a valid non-hardened index")
	}
	for _, c := range [][2]uint32{{0x80000000, 0}, {0, 0x80000000}, {0x80000000, 0x80000000}} {
		e := escIn(alice, sha, kec, salt(1))
		e.Account, e.Index = c[0], c[1]
		_, err = r.Escalate(e, 100)
		mustErrHas(t, err, "must be < 2^31", "escalate account/index at 2^31")
	}
	e := escIn(alice, sha, kec, salt(1))
	e.Account, e.Index = 0x7fffffff, 0x7fffffff
	_, err = r.Escalate(e, 100)
	mustErr(t, err, "escalate at 2^31-1 without commit")
	if strings.Contains(err.Error(), "2^31") {
		t.Fatal("2^31-1 is a valid account and index")
	}
}

// An ancestor seal is replaced only by a higher tier, or by an ancestor commit made EARLIER than its own.
func TestMutAncestorReplacementMessages(t *testing.T) {
	ow, owk := roots(sgA)
	w1, w1k := roots(sgB)
	w2, w2k := roots(sgC)
	r := newR(t)
	_, _, err := r.Commit(alice, ancCommitHex(tvAddr00, w1, w1k, salt(1), tvKCoin, tvCCoin), 100)
	mustOK(t, err, "first ancestor commit")
	_, err = r.Escalate(escIn(alice, w1, w1k, salt(1)), 110)
	mustOK(t, err, "first ancestor seal")
	// a later ancestor commit (120 > 100) must not replace it
	_, _, err = r.Commit(alice, ancCommitHex(tvAddr00, w2, w2k, salt(2), tvKCoin, tvCCoin), 120)
	mustOK(t, err, "later ancestor commit")
	_, err = r.Escalate(escIn(alice, w2, w2k, salt(2)), 126)
	mustErrHas(t, err, "not earlier", "later ancestor commit")
	// an xpub seal is a lower tier than ancestor: the message is the generic one
	r.ownerCommit(t, alice, ow, owk, salt(3), 120)
	_, err = r.SealWithXpub(xpubIn(tvAddr00, ow, owk, salt(3)), 127)
	mustErrHas(t, err, "higher tier than ancestor", "xpub over ancestor")
	if strings.Contains(err.Error(), "not earlier") {
		t.Fatal("an xpub seal is not an ancestor commit")
	}
}

func TestMutPayloadLimitIsExact(t *testing.T) {
	sha, kec := roots(sgA)
	r := newR(t)
	_, err := r.SealWithKey(keyIn(alice, sha, kec), 100)
	mustOK(t, err, "seal")
	err = r.Authorize(alice, 0, testConsumer, strings.Repeat("p", MaxPayload), nil, 200)
	mustErrHas(t, err, "signature rejected", "payload at the limit reaches the signature check")
	err = r.Authorize(alice, 0, testConsumer, strings.Repeat("p", MaxPayload+1), nil, 200)
	mustErrHas(t, err, "payload too long", "payload over the limit")
}

func TestMutPagingReturnsEveryRow(t *testing.T) {
	r := newR(t)
	a, ak := roots(sgA)
	b, bk := roots(sgB)
	_, err := r.SealWithKey(keyIn(alice, a, ak), 100)
	mustOK(t, err, "alice")
	_, err = r.SealWithKey(keyIn(bob, b, bk), 101)
	mustOK(t, err, "bob")
	if got := r.Sealed(0, 5); len(got) != 2 || got[0] != alice || got[1] != bob {
		t.Fatal("Sealed must return both addresses in order")
	}
	if got := r.Sealed(1, 5); len(got) != 1 || got[0] != bob {
		t.Fatal("Sealed offset 1")
	}
	ev := r.Events(0, 5)
	if len(ev) != 2 || ev[0].Addr != bob || ev[1].Addr != alice {
		t.Fatal("Events must return both, newest first")
	}
	if got := r.Events(1, 5); len(got) != 1 || got[0].Addr != alice {
		t.Fatal("Events offset 1")
	}
}

func TestMutCheckInvariantsFindsEachViolation(t *testing.T) {
	a, ak := roots(sgA)
	b, bk := roots(sgB)
	r := newR(t)
	_, err := r.SealWithKey(keyIn(alice, a, ak), 100)
	mustOK(t, err, "alice")
	_, err = r.SealWithKey(keyIn(bob, b, bk), 100)
	mustOK(t, err, "bob")
	mustOK(t, r.CheckInvariants(110), "a healthy registry")
	ba, bb := r.get(alice), r.get(bob)
	saveA, saveB := *ba, *bb
	reset := func() { *ba, *bb = saveA, saveB }
	type tamper struct {
		name string
		want string
		do   func(x *binding)
	}
	cases := []tamper{
		{"tier too high", "bad tier for ", func(x *binding) { x.tier = 9 }},
		{"tier negative", "bad tier for ", func(x *binding) { x.tier = -1 }},
		{"short sha root", "bad roots for ", func(x *binding) { x.rootSha = "ab" }},
		{"short keccak root", "bad roots for ", func(x *binding) { x.rootKec = "ab" }},
		{"key tier with commit height", "key tier with a commit: ", func(x *binding) { x.commitHeight = 5 }},
		{"key tier with commit hash", "key tier with a commit: ", func(x *binding) { x.commitHex = "ab" }},
		{"seed tier without commit", "seed tier without a commit: ", func(x *binding) { x.tier = TierXpub }},
		{"leaves on a provisional seal", "leaves used on a provisional binding: ", func(x *binding) { x.leaves = 1 }},
		{"bind height zero", "bind height out of range: ", func(x *binding) { x.bindHeight = 0 }},
		{"bind height in the future", "bind height out of range: ", func(x *binding) { x.bindHeight = 111 }},
	}
	for _, c := range cases {
		// the violation on the SECOND binding alone is found
		c.do(bb)
		mustErrHas(t, r.CheckInvariants(110), c.want+string(bob), c.name+" (bob only)")
		reset()
		// with two violations the FIRST one (alice, address order) is the one reported
		c.do(ba)
		bb.tier = 9
		if c.name == "tier too high" || c.name == "tier negative" {
			bb.tier, bb.rootSha = TierKey, "ab"
		}
		mustErrHas(t, r.CheckInvariants(110), c.want+string(alice), c.name+" (alice first)")
		reset()
	}
	mustOK(t, r.CheckInvariants(110), "restored")
	// the bind height may equal now, and may be 1
	r2 := newR(t)
	_, err = r2.SealWithKey(keyIn(alice, a, ak), 1)
	mustOK(t, err, "seal at height 1")
	mustOK(t, r2.CheckInvariants(1), "bind height 1 at now 1")
}

// A root stays recorded for an address that was later replaced; it must not block anyone once that
// address's FINAL seal uses other roots, but any other FINAL holder of the same roots must.
func TestMutRootHoldersAreCheckedAgainstTheirCurrentRoots(t *testing.T) {
	th, thk := roots(sgA)
	ow, owk := roots(sgB)
	third := chain.PackageAddress("gno.land/r/test/third")
	r := newR(t)
	_, err := r.SealWithKey(keyIn(tvAddr00, th, thk), 100) // the thief
	mustOK(t, err, "thief seals")
	r.ownerCommit(t, bob, ow, owk, salt(1), 101)
	_, err = r.SealWithXpub(xpubIn(tvAddr00, ow, owk, salt(1)), 110) // owner replaces; final at 130
	mustOK(t, err, "owner replaces")
	// the thief's roots are no longer held by tvAddr00's final seal: alice may use them
	_, err = r.SealWithKey(keyIn(alice, th, thk), 200)
	mustOK(t, err, "a root set the replaced account no longer holds is free")
	// ... and once alice is final, a third address is refused although the replaced account is
	// listed first in the holder index
	_, err = r.SealWithKey(keyIn(third, th, thk), 300)
	mustErrHas(t, err, "already used by another account", "third address against a final holder")
}

// An account's own entry in the holder index must not hide another FINAL holder of the same roots.
func TestMutOwnHolderEntryDoesNotHideOthers(t *testing.T) {
	a, ak := roots(sgA)
	r := newR(t)
	_, err := r.SealWithKey(keyIn(alice, a, ak), 100) // alice: final at 140
	mustOK(t, err, "alice")
	_, err = r.SealWithKey(keyIn(tvAddr00, a, ak), 102) // provisional holders never block: allowed, final at 142
	mustOK(t, err, "tvAddr00 same roots, alice still provisional")
	r.ownerCommit(t, bob, a, ak, salt(1), 130)
	// at 141 alice is final and tvAddr00 (listed first) is provisional: its own seal is replaced by an
	// xpub seal over the same roots, which alice's final hold must refuse
	_, err = r.SealWithXpub(xpubIn(tvAddr00, a, ak, salt(1)), 141)
	mustErrHas(t, err, "already used by another account", "own entry first, other final holder second")
}

// A provisional holder listed first must not hide a FINAL holder of the same roots listed after it.
func TestMutProvisionalHolderDoesNotHideFinalOne(t *testing.T) {
	a, ak := roots(sgA)
	third := chain.PackageAddress("gno.land/r/test/third")
	r := newR(t)
	_, err := r.SealWithKey(keyIn(alice, a, ak), 100) // final at 140
	mustOK(t, err, "alice")
	_, err = r.SealWithKey(keyIn(tvAddr00, a, ak), 105) // listed before alice, provisional until 145
	mustOK(t, err, "tvAddr00 same roots, alice still provisional")
	_, err = r.SealWithKey(keyIn(third, a, ak), 141)
	mustErrHas(t, err, "already used by another account", "final holder behind a provisional one")
}
