package lamport2

import "testing"

// Added after mutation testing (tools/mutate): behaviours no earlier test pinned.

// Leaf 64 is index 0 in a 6-level tree. Without the range check a valid proof of
// leaf 0 would also verify as leaf 64 (and -64 as 0 by the same aliasing).
func TestLeafRangeIsEnforced(t *testing.T) {
	msg := []byte("range")
	p0 := gsig.Sign(msg, 0)
	mustOK(t, Check(msg, 0, p0, gsig.rootSha, gsig.rootKec), "leaf 0")
	for _, leaf := range []int{64, 128, -1, -64} {
		mustErr(t, Check(msg, leaf, p0, gsig.rootSha, gsig.rootKec), "leaf "+itoa(leaf))
	}
}

// Each root is length-checked on its own: one short root must be refused even
// when the other is fine.
func TestEachRootLengthIsChecked(t *testing.T) {
	mustErr(t, Check(gmsg, 5, gproof, gsig.rootSha, gsig.rootKec[:31]), "short keccak root")
	mustErr(t, Check(gmsg, 5, gproof, gsig.rootSha[:31], gsig.rootKec), "short sha root")
	mustErr(t, Check(gmsg, 5, gproof, append(append([]byte(nil), gsig.rootSha...), 0), gsig.rootKec), "long sha root")
	mustErr(t, Check(gmsg, 5, gproof, gsig.rootSha, nil), "nil keccak root")
}
