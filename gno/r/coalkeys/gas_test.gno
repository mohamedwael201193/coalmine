package coalkeys

import (
	"testing"

	"gno.land/r/g1ae4tram78uupm0zteed05hdq88f49sg52t5a26/coalseal"
)

// The Gas tests make one call each; their signatures are made in TestGas00Prepare so that `gno test -v`
// shows the gas of the call alone (it prints one GAS line per test function).
var (
	sgG    = newSigner("keys-gas", 0, 1, 2, 3, 4)
	gasAcc = tvAtkAddr
	gasP   [4][]byte
	gasE   [3]string
)

func TestGas00Prepare(cur realm, t *testing.T) {
	begin()
	defer end()
	as(gasAcc)
	testing.SetRealm(testing.NewUserRealm(gasAcc))
	a, b := roots(sgG)
	coalseal.SealWithKey(cross(cur), a, b)
	testing.SkipHeights(40)
	gasE = [3]string{batchOf(5000, 1), batchOf(5100, 64), batchOf(5200, 128)}
	for j := 0; j < 3; j++ {
		gasP[j] = signFor(sgG, gasAcc, j, RegisterPayload(int64(j+1), gasE[j]))
	}
	gasP[3] = signFor(sgG, gasAcc, 3, revokePayload(3))
}

func TestGas01Register1(cur realm, t *testing.T) {
	begin()
	defer end()
	as(relayer)
	testing.SetRealm(testing.NewUserRealm(relayer))
	Register(cross(cur), gasAcc, 0, gasE[0], gasP[0])
}

func TestGas02Register64(cur realm, t *testing.T) {
	begin()
	defer end()
	as(relayer)
	testing.SetRealm(testing.NewUserRealm(relayer))
	Register(cross(cur), gasAcc, 1, gasE[1], gasP[1])
}

func TestGas03Register128(cur realm, t *testing.T) {
	begin()
	defer end()
	as(relayer)
	testing.SetRealm(testing.NewUserRealm(relayer))
	Register(cross(cur), gasAcc, 2, gasE[2], gasP[2])
}

func TestGas04Revoke128(cur realm, t *testing.T) {
	begin()
	defer end()
	as(relayer)
	testing.SetRealm(testing.NewUserRealm(relayer))
	Revoke(cross(cur), gasAcc, 3, 3, gasP[3])
	if KeyCount(gasAcc) != 65 {
		t.Fatal("revoked the 128 batch")
	}
}

func TestGas05IsRegistered(t *testing.T) {
	if !IsRegistered(gasAcc, "ed25519", rawKey(5100)) || IsRegistered(gasAcc, "ed25519", rawKey(5200)) {
		t.Fatal("IsRegistered")
	}
}
