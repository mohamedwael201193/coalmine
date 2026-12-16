package main

import (
	"encoding/base64"
	"encoding/hex"
	"fmt"
	"net/http"
	"net/http/httptest"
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
	// the encoding vector keeps its original inputs (150M gas, fee 300010ugnot); the fee formula is tested apart
	b, err := signedCall(k.Leaf.k, "onyx-1", 5, 7, realmPath(deployer, "coalvault"), "Spend", []string{"a", "b c", "12"}, 150_000_000, "300010ugnot")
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

// A simulation that RUNS carries events (Rotate, Escalate, SealWithXpub emit them). The node answers with
// amino Any values of type /tm.Event; without the blank import of the chain package in send.go, decoding
// failed with "unrecognized type_url /tm.Event" and the tool refused every call the chain would accept.
// The answer is a literal (a ResponseDeliverTx with GasUsed 1234567 and one Rotate event), so this test does
// not itself register the type.
func TestSimulateDecodesEvents(t *testing.T) {
	raw, err := hex.DecodeString("0a2d1a2b0a092f746d2e4576656e74121e0a06526f7461746512060a016b1201761a0c676e6f2e6c616e642f722f78188eda9601")
	if err != nil {
		t.Fatal(err)
	}
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		fmt.Fprintf(w, `{"jsonrpc":"2.0","id":1,"result":{"response":{"Value":%q}}}`, base64.StdEncoding.EncodeToString(raw))
	}))
	defer srv.Close()
	res, err := newRPC(srv.URL).simulate([]byte("tx"))
	if err != nil {
		t.Fatalf("a simulation with events must decode: %v", err)
	}
	if res.gasUsed != 1234567 || res.refused != "" {
		t.Fatalf("unexpected result %+v", res)
	}
}
