package main

import (
	"encoding/hex"
	"os"
	"testing"
)

// sendVector is the signed tx for fixed inputs. It is the hex that gno's own vm.MsgCall, std.Tx and
// GetSignBytesLegacy produce for the same inputs (checked with a program built on gno.land/pkg/sdk/vm).
func sendVector(t *testing.T) string {
	t.Helper()
	k, err := derive(testMnemonic, 0, 0)
	if err != nil {
		t.Fatal(err)
	}
	b, err := buildSignedCall(k.Leaf.k, "onyx-1", 5, 7, realmPath(deployer, "coalvault"), "Spend", []string{"a", "b c", "12"}, gasProof)
	if err != nil {
		t.Fatal(err)
	}
	return hex.EncodeToString(b)
}

func TestSendBytesMatchGno(t *testing.T) {
	got := sendVector(t)
	if p := os.Getenv("SEND_VECTOR_OUT"); p != "" {
		os.WriteFile(p, []byte(got), 0o644)
	}
	if got != gnoSendVector {
		t.Fatalf("signed tx differs from gno's own encoding\n got %s\nwant %s", got, gnoSendVector)
	}
}

func TestUgnotIn(t *testing.T) {
	if ugnotIn("12ugnot") != 12 || ugnotIn("5foo,99ugnot") != 99 || ugnotIn("") != 0 {
		t.Fatal("ugnotIn")
	}
}

// gnoSendVector was printed by a program that builds the same tx with gno.land/pkg/sdk/vm.MsgCall.
const gnoSendVector = "0a8a010a0a2f766d2e6d5f63616c6c127c0a28673139726c34636d32686d7238616679346b6c6470787a33666b61346a6775713061307533373733223d676e6f2e6c616e642f722f67316165347472616d37387575706d307a74656564303568647138386634397367353274356132362f636f616c7661756c742a055370656e6432016132036220633202313212130880c6868f01120b33303030313075676e6f741a7e0a3a0a132f746d2e5075624b6579536563703235366b3112230a21024f4e2ad99c34d60b9ba6283c9431a8418af8673212961f97a77b6377fcd05b62124056bc8e58ec3961f734c99a1a12e3d7bf95a8c1e3c6a0c70a5a136c1a3edddf98786078d3fb0866b71ab8df4dc4c8c35c0776a77e7dcc0026a047c699b2022949"
