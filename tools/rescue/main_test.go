package main

import (
	"bytes"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"os"
	"path/filepath"
	"regexp"
	"strconv"
	"strings"
	"testing"
)

const testMnemonic = vecOwnerWords

// public test recovery words (see vectors.go)
const testRecA = vecRecA
const testRecB = vecRecB

// the address of account 0, index 0 of testMnemonic
const testAddr = "g19rl4cm2hmr8afy4kldpxz3fka4jguq0a0u3773"

// TestMain keeps every test's ledger out of the directory the tool would use by default.
func TestMain(m *testing.M) {
	dir, err := os.MkdirTemp("", "rescue-test-")
	if err != nil {
		panic(err)
	}
	saltDir = func() string { return dir }
	code := m.Run()
	os.RemoveAll(dir)
	os.Exit(code)
}

// isolate gives one test its own ledger directory and a fake chain instead of the network. The fake
// reports a final seal for addr at epoch, with the roots that rec (recovery words) derive there.
// With rec == "" the roots are empty (for commands that do not read them).
func isolate(t *testing.T, rec, addr string, epoch int) *fakeChain {
	t.Helper()
	dir := t.TempDir()
	prevDir, prevChain := saltDir, openChain
	saltDir = func() string { return dir }
	f := &fakeChain{sealed: true, epoch: epoch, used: map[int]bool{}, ugnot: 5_000_000}
	if rec != "" {
		seed, err := recoverySeed(rec)
		if err != nil {
			t.Fatal(err)
		}
		l, err := newLamport(seed, addr, epoch)
		if err != nil {
			t.Fatal(err)
		}
		f.roots = [2]string{hx(l.RootSha), hx(l.RootKec)}
	}
	openChain = func(string) chainAPI { return f }
	t.Cleanup(func() { saltDir, openChain = prevDir, prevChain })
	return f
}

func lines(s ...string) string { return strings.Join(s, "\n") + "\n" }

func runCmd(t *testing.T, in string, args ...string) (string, string, error) {
	t.Helper()
	var o, e bytes.Buffer
	stdin, stdout, stderr = strings.NewReader(in), &o, &e
	err := run(args)
	return o.String(), e.String(), err
}

func jsonOut(t *testing.T, in string, args ...string) map[string]string {
	t.Helper()
	o, _, err := runCmd(t, in, append(args, "--json")...)
	if err != nil {
		t.Fatal(err)
	}
	m := map[string]string{}
	if err := json.Unmarshal([]byte(o), &m); err != nil {
		t.Fatal(err, o)
	}
	return m
}

func mustHex(s string) []byte { b, _ := hex.DecodeString(s); return b }

func TestDeriveMatchesGnokeyVectors(t *testing.T) {
	m := jsonOut(t, testMnemonic, "derive", "--account", "0", "--index", "0")
	if m["address"] != testAddr {
		t.Fatalf("address %s", m["address"])
	}
	if m["pub33"] != "024f4e2ad99c34d60b9ba6283c9431a8418af8673212961f97a77b6377fcd05b62" {
		t.Fatal("pub33")
	}
	if m["xpub_pub33"] != "03e2e96c56f8029cb363056ed543a801f75cfb4526667d4c4c5374a20257a771af" {
		t.Fatal("account xpub differs from the bip32proof vector")
	}
	if _, ok := m["ancestor_k32"]; ok {
		t.Fatal("ancestor printed without --ancestor")
	}
}

func TestDeriveOtherIndexAndAccount(t *testing.T) {
	a := jsonOut(t, testMnemonic, "derive", "--account", "1", "--index", "5")
	b := jsonOut(t, testMnemonic, "derive", "--account", "0", "--index", "5")
	if a["address"] == b["address"] || a["xpub_chain32"] == b["xpub_chain32"] {
		t.Fatal("account must change the address and xpub")
	}
}

func TestAncestorOnlyWithFlagAndLoudWarning(t *testing.T) {
	o, e, err := runCmd(t, testMnemonic, "derive", "--ancestor", "--json")
	if err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(o, "ancestor_k32") || !strings.Contains(e, "WARNING") || !strings.Contains(e, "COSMOS") {
		t.Fatal("ancestor output or warning missing")
	}
}

func TestRecoveryNewIsValidAndDifferentEachTime(t *testing.T) {
	a := jsonOut(t, "", "recovery-new")
	b := jsonOut(t, "", "recovery-new")
	if a["recovery_words"] == b["recovery_words"] {
		t.Fatal("recovery words must be random")
	}
	for _, m := range []map[string]string{a, b} {
		if n := len(strings.Fields(m["recovery_words"])); n != 24 {
			t.Fatalf("%d words", n)
		}
		if _, ok := m["root_sha"]; ok {
			t.Fatal("recovery-new must not print roots: they depend on the account")
		}
		seed, err := recoverySeed(m["recovery_words"])
		if err != nil {
			t.Fatal(err)
		}
		// the roots come from the words AND the account: roots --addr gives them
		r := jsonOut(t, lines(m["recovery_words"]), "roots", "--addr", testAddr)
		l, _ := newLamport(seed, testAddr, 0)
		if r["root_sha"] != hx(l.RootSha) || r["root_kec"] != hx(l.RootKec) || len(r["root_sha"]) != 64 {
			t.Fatal("printed roots must match the words and the account")
		}
	}
}

func TestSecretsNeverPrinted(t *testing.T) {
	isolate(t, testRecA, testAddr, 0)
	for _, tc := range []struct {
		in   string
		args []string
	}{
		{testMnemonic, []string{"derive", "--ancestor"}},
		{lines(testRecA), []string{"roots", "--addr", testAddr}},
		{lines(testRecA), []string{"seal-key", "--addr", testAddr}},
		{lines(testMnemonic, testRecA), []string{"commit"}},
		{lines(testMnemonic, testRecA), []string{"seal-xpub", "--salt", strings.Repeat("ab", 32)}},
		{lines(testMnemonic, testRecA, testRecB), []string{"rotate", "--addr", testAddr}},
		{lines(testRecA), []string{"authorize", "--addr", testAddr, "--payload", "p", "--leaf", "1"}},
	} {
		o, e, err := runCmd(t, tc.in, tc.args...)
		if err != nil {
			t.Fatalf("%v: %v", tc.args, err)
		}
		if strings.Contains(o+e, "abandon") || strings.Contains(o+e, "zoo zoo") {
			t.Fatalf("%v leaked a secret phrase", tc.args)
		}
	}
}

func TestBadOrMissingInput(t *testing.T) {
	if _, _, err := runCmd(t, "", "derive"); err == nil {
		t.Fatal("empty stdin must fail")
	}
	if _, _, err := runCmd(t, "abandon abandon abandon", "derive"); err == nil {
		t.Fatal("invalid wallet phrase must fail")
	}
	if _, _, err := runCmd(t, "", "roots", "--addr", testAddr); err == nil {
		t.Fatal("no recovery words must fail")
	}
	if _, _, err := runCmd(t, "abandon abandon abandon", "roots", "--addr", testAddr); err == nil {
		t.Fatal("12-word / invalid recovery words must fail")
	}
	w12 := testMnemonic // a valid 12-word phrase is not valid recovery words
	if _, _, err := runCmd(t, w12, "roots", "--addr", testAddr); err == nil {
		t.Fatal("recovery words must be exactly 24 words")
	}
	bad24 := strings.Repeat("abandon ", 24)
	if _, _, err := runCmd(t, bad24, "roots", "--addr", testAddr); err == nil {
		t.Fatal("a 24-word phrase with a bad checksum must fail")
	}
	if _, _, err := runCmd(t, lines(testRecA), "roots"); err == nil {
		t.Fatal("roots needs --addr: the roots belong to one account")
	}
	// commit needs both lines, in order, and refuses the wallet phrase as recovery words
	if _, _, err := runCmd(t, lines(testRecA), "commit"); err == nil {
		t.Fatal("commit needs the wallet line too")
	}
	if _, _, err := runCmd(t, lines(testMnemonic, testRecA, testRecA), "commit"); err == nil {
		t.Fatal("too many lines")
	}
	// a 24-word wallet phrase used as the recovery words is refused
	w24 := testRecA
	if _, _, err := runCmd(t, lines(w24, w24), "commit"); err == nil {
		t.Fatal("recovery words must differ from the wallet phrase")
	}
	if _, _, err := runCmd(t, lines(testMnemonic, testRecA, testRecA), "rotate", "--addr", testAddr, "--leaf", "0"); err == nil {
		t.Fatal("rotate to the same words must fail")
	}
	if _, _, err := runCmd(t, "", "nope"); err == nil {
		t.Fatal("unknown command")
	}
}

func TestLamportSignVerifyAndTamper(t *testing.T) {
	seed, _ := recoverySeed(testRecA)
	l, err := newLamport(seed, testAddr, 0)
	if err != nil {
		t.Fatal(err)
	}
	msg := []byte(authMessage("onyx-1", "gno.land/r/x/coalseal", "gno.land/r/x/coaltips", testAddr, hx(l.RootSha), hx(l.RootKec), 0, 3, "withdraw:g1to:1000"))
	p, err := l.Sign(3, msg)
	if err != nil || len(p) != lProofLen {
		t.Fatal("sign", err, len(p))
	}
	if !lamportVerify(msg, 3, p, l.RootSha, l.RootKec) {
		t.Fatal("valid signature rejected")
	}
	if lamportVerify(msg, 4, p, l.RootSha, l.RootKec) {
		t.Fatal("wrong leaf accepted")
	}
	if lamportVerify(append(append([]byte(nil), msg...), 'x'), 3, p, l.RootSha, l.RootKec) {
		t.Fatal("wrong message accepted")
	}
	for _, pos := range []int{0, 8191, 8192, 16383, 16384, 16575, 16576, 24767, 24768, 32959, 32960, 33151} {
		bad := append([]byte(nil), p...)
		bad[pos] ^= 1
		if lamportVerify(msg, 3, bad, l.RootSha, l.RootKec) {
			t.Fatalf("tampered byte %d accepted", pos)
		}
	}
	if lamportVerify(msg, 3, p, l.RootKec, l.RootSha) || lamportVerify(msg, 3, p[:100], l.RootSha, l.RootKec) || lamportVerify(msg, -1, p, l.RootSha, l.RootKec) {
		t.Fatal("malformed accepted")
	}
	if _, err := l.Sign(64, msg); err == nil {
		t.Fatal("leaf 64")
	}
	// the two trees are independent: the roots differ and neither tree hashes with the other's function
	if bytes.Equal(l.RootSha, l.RootKec) {
		t.Fatal("roots must differ")
	}
}

func TestKeyDerivationIsDomainSeparated(t *testing.T) {
	seed, _ := recoverySeed(testRecA)
	seen := map[string]bool{}
	for _, kec := range []bool{false, true} {
		for _, leaf := range []int{0, 1, 63} {
			for _, el := range []int{0, 1, 2, 511} {
				s := hx(secret(seed, testAddr, 0, kec, leaf, el))
				if seen[s] || len(s) != 64 {
					t.Fatal("secrets must be distinct 32-byte values")
				}
				seen[s] = true
			}
		}
	}
	// "1/11" vs "11/1" cannot collide: the separators are in the HMAC input
	if hx(secret(seed, testAddr, 0, false, 1, 11)) == hx(secret(seed, testAddr, 0, false, 11, 1)) {
		t.Fatal("leaf/element ambiguity")
	}
	other, _ := recoverySeed(testRecB)
	if hx(secret(seed, testAddr, 0, false, 0, 0)) == hx(secret(other, testAddr, 0, false, 0, 0)) {
		t.Fatal("different words, different keys")
	}
	// the same words on another account, or at another rotation epoch, give other keys
	if hx(secret(seed, testAddr, 0, false, 0, 0)) == hx(secret(seed, otherAddr, 0, false, 0, 0)) {
		t.Fatal("the same words on another account must give other keys")
	}
	if hx(secret(seed, testAddr, 0, false, 0, 0)) == hx(secret(seed, testAddr, 1, false, 0, 0)) {
		t.Fatal("another rotation epoch must give other keys")
	}
}

func TestRootsDeterministicAndPerWords(t *testing.T) {
	a := jsonOut(t, lines(testRecA), "roots", "--addr", testAddr)
	b := jsonOut(t, lines(testRecA), "roots", "--addr", testAddr)
	c := jsonOut(t, lines(testRecB), "roots", "--addr", testAddr)
	d := jsonOut(t, lines(testRecA), "roots", "--addr", otherAddr)
	if a["root_sha"] != b["root_sha"] || a["root_sha"] == c["root_sha"] || a["root_kec"] == c["root_kec"] {
		t.Fatal("roots must be deterministic and per recovery words")
	}
	if a["root_sha"] == d["root_sha"] || a["root_kec"] == d["root_kec"] {
		t.Fatal("the same words on another account must give other roots")
	}
	if len(mustHex(a["root_sha"])) != 32 || len(mustHex(a["root_kec"])) != 32 {
		t.Fatal("roots are 32 bytes")
	}
	if _, ok := a["root32"]; ok {
		t.Fatal("no combined root: the two roots are bound separately")
	}
}

func TestSealKeyArgsAndTxFile(t *testing.T) {
	out := filepath.Join(t.TempDir(), "sk.json")
	if _, _, err := runCmd(t, lines(testRecA), "seal-key", "--out", out); err == nil {
		t.Fatal("--out needs --addr")
	}
	m := jsonOut(t, lines(testRecA), "seal-key", "--addr", testAddr, "--out", out)
	var args []string
	_ = json.Unmarshal([]byte(m["args_json"]), &args)
	seed, _ := recoverySeed(testRecA)
	l, _ := newLamport(seed, testAddr, 0)
	if len(args) != 2 || args[0] != hx(l.RootSha) || args[1] != hx(l.RootKec) {
		t.Fatalf("SealWithKey args %v", args)
	}
	if m["call"] != "gno.land/r/g1ae4tram78uupm0zteed05hdq88f49sg52t5a26/coalseal.SealWithKey" {
		t.Fatal("call target " + m["call"])
	}
	b, _ := os.ReadFile(out)
	var tx callTx
	if err := json.Unmarshal(b, &tx); err != nil || tx.Msg[0].Func != "SealWithKey" || tx.Msg[0].Caller != testAddr {
		t.Fatal("tx file")
	}
}

func TestCommitAndSealXpubConsistent(t *testing.T) {
	isolate(t, testRecA, testAddr, 0) // escalate is simulated by the chain before it prints
	salt := strings.Repeat("ab", 32)
	in := lines(testMnemonic, testRecA)
	c := jsonOut(t, in, "commit", "--salt", salt)
	s := jsonOut(t, in, "seal-xpub", "--salt", salt)
	old := jsonOut(t, in, "seal", "--salt", salt) // alias
	if c["h"] != s["h"] || s["h"] != old["h"] || len(c["h"]) != 64 {
		t.Fatal("commit and seal must agree on h")
	}
	if c["call"] != "gno.land/r/g1ae4tram78uupm0zteed05hdq88f49sg52t5a26/coalseal.Commit" || s["call"] != "gno.land/r/g1ae4tram78uupm0zteed05hdq88f49sg52t5a26/coalseal.SealWithXpub" {
		t.Fatal("calls must target coalseal: " + c["call"] + " " + s["call"])
	}
	var args []string
	_ = json.Unmarshal([]byte(s["args_json"]), &args)
	k, _ := derive(testMnemonic, 0, 0)
	seed, _ := recoverySeed(testRecA)
	l, _ := newLamport(seed, testAddr, 0)
	if len(args) != 7 || args[0] != testAddr || args[1] != hx(k.XPub) || args[2] != hx(k.XChain) || args[3] != "0" ||
		args[4] != hx(l.RootSha) || args[5] != hx(l.RootKec) || args[6] != salt {
		t.Fatalf("SealWithXpub args %v", args)
	}
	want := sha([]byte("coalseal:commit:v4:xpub:"), []byte(k.Addr), l.RootSha, l.RootKec, mustHex(salt), sha(k.XPub, k.XChain))
	if c["h"] != hx(want) || c["h_xpub"] != hx(want) {
		t.Fatal("h formula mismatch")
	}
	// the ancestor commit binds the address, the roots, the salt, k and c; it does NOT bind account or index
	wantA := sha([]byte("coalseal:commit:v4:ancestor:"), []byte(k.Addr), l.RootSha, l.RootKec, mustHex(salt), k.Coin.k[:], k.Coin.c[:])
	if c["h_ancestor"] != hx(wantA) || c["h_ancestor"] == c["h_xpub"] {
		t.Fatal("ancestor commit formula mismatch: it must bind the address, roots, salt, k and c")
	}
	// each tier has its own Commit transaction
	ca := jsonOut(t, in, "commit", "--salt", salt, "--kind", "ancestor")
	if ca["h"] != hx(wantA) {
		t.Fatal("--kind ancestor must commit the ancestor hash")
	}
	if _, _, err := runCmd(t, in, "commit", "--salt", salt, "--kind", "nope"); err == nil {
		t.Fatal("bad --kind")
	}
	// the escalate output carries the ancestor commit hash
	if e := jsonOut(t, in, "escalate", "--salt", salt); e["h"] != hx(wantA) {
		t.Fatal("escalate must report the ancestor commit")
	}
	if _, _, err := runCmd(t, in, "seal-xpub"); err == nil {
		t.Fatal("seal-xpub without salt must fail")
	}
	if _, _, err := runCmd(t, in, "seal-xpub", "--salt", "zz"); err == nil {
		t.Fatal("bad salt must fail")
	}
	// a fresh salt is made when none is given
	if x, y := jsonOut(t, in, "commit"), jsonOut(t, in, "commit"); x["salt"] == y["salt"] || len(x["salt"]) != 64 {
		t.Fatal("commit must make a random salt")
	}
}

// Cross-language vector: the same commit hash is asserted in gno/p/sealcore (TestVectorsFromGoTool).
func TestCommitHashVector(t *testing.T) {
	k, _ := derive(testMnemonic, 0, 0)
	seed, _ := recoverySeed(testRecA)
	// the vector's roots are the roots of account 2 (the proof account); the commit binds account 0's address
	k2, _ := derive(testMnemonic, 0, 2)
	l, _ := newLamport(seed, k2.Addr, 0)
	h := commitHashXpub(k.Addr, l.RootSha, l.RootKec, bytes.Repeat([]byte{0x42}, 32), k.XPub, k.XChain)
	data, err := os.ReadFile(filepath.Join("..", "..", "gno", "p", "sealcore", "vectors_test.gno"))
	if err != nil {
		t.Skip("gno vectors not present")
	}
	if m := regexp.MustCompile(`const tvCommitA = "([0-9a-f]+)"`).FindSubmatch(data); m == nil || string(m[1]) != hx(h) {
		t.Fatal("commit hash differs from the committed Gno vector")
	}
	ha := commitHashAncestor(k.Addr, l.RootSha, l.RootKec, bytes.Repeat([]byte{0x42}, 32), k.Coin.k[:], k.Coin.c[:])
	if m := regexp.MustCompile(`const tvCommitAncA = "([0-9a-f]+)"`).FindSubmatch(data); m == nil || string(m[1]) != hx(ha) {
		t.Fatal("ancestor commit hash differs from the committed Gno vector")
	}
}

func TestEscalateArgsAndWarning(t *testing.T) {
	isolate(t, "", "", 0) // the account must exist and the simulation must pass; no roots are read
	salt := strings.Repeat("01", 32)
	o, e, err := runCmd(t, lines(testMnemonic, testRecA), "escalate", "--salt", salt, "--json", "--account", "0", "--index", "1")
	if err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(e, "COIN-LEVEL") {
		t.Fatal("no warning")
	}
	m := map[string]string{}
	_ = json.Unmarshal([]byte(o), &m)
	var args []string
	_ = json.Unmarshal([]byte(m["args_json"]), &args)
	if len(args) != 8 || args[3] != "0" || args[4] != "1" || len(args[1]) != 64 || len(args[2]) != 64 {
		t.Fatalf("escalate args %v", args)
	}
	if m["gas_simulated"] == "" || m["gas_suggested"] == "" {
		t.Fatal("escalate must report the simulated gas and the suggested gas")
	}
	k, _ := derive(testMnemonic, 0, 1)
	if args[1] != hx(k.Coin.k[:]) || args[0] != k.Addr {
		t.Fatal("escalate must carry the coin-level key and the index-1 address")
	}
}

func TestEscalateRefusedPrintsNothing(t *testing.T) {
	f := isolate(t, "", "", 0)
	f.refuse = "account not found"
	o, _, err := runCmd(t, lines(testMnemonic, testRecA), "escalate", "--salt", strings.Repeat("01", 32), "--json")
	if err == nil || strings.Contains(o, "args_json") {
		t.Fatal("a refused escalate must print nothing and fail")
	}
}

func TestRotateArgsAndProof(t *testing.T) {
	addr := testAddr
	isolate(t, testRecA, addr, 2)
	out := filepath.Join(t.TempDir(), "rot.json")
	m := jsonOut(t, lines(testMnemonic, testRecA, testRecB), "rotate", "--addr", addr, "--epoch", "2", "--out", out)
	b, err := os.ReadFile(out)
	if err != nil {
		t.Fatal(err)
	}
	var tx callTx
	if err := json.Unmarshal(b, &tx); err != nil || tx.Msg[0].Func != "Rotate" || len(tx.Msg[0].Args) != 5 {
		t.Fatal("rotate tx")
	}
	a := tx.Msg[0].Args
	sa, _ := recoverySeed(testRecA)
	sb, _ := recoverySeed(testRecB)
	la, _ := newLamport(sa, addr, 2) // the old roots, at the sealed epoch
	lb, _ := newLamport(sb, addr, 3) // the new roots, at the next epoch
	if a[0] != addr || a[1] != hx(lb.RootSha) || a[2] != hx(lb.RootKec) || a[3] != "63" {
		t.Fatalf("rotate args %v", a[:4])
	}
	proof, err := base64.StdEncoding.DecodeString(a[4])
	if err != nil || len(proof) != lProofLen {
		t.Fatal("proof is standard base64 of 33152 bytes")
	}
	registry := realmPath(deployer, "coalseal")
	msg := authMessage("onyx-1", registry, registry, addr, hx(la.RootSha), hx(la.RootKec), 2, 63, rotatePayload(hx(lb.RootSha), hx(lb.RootKec)))
	if m["message"] != msg || !lamportVerify([]byte(msg), 63, proof, la.RootSha, la.RootKec) {
		t.Fatal("the rotation proof must verify under the OLD roots over the documented message (epoch 2)")
	}
	if lamportVerify([]byte(msg), 63, proof, lb.RootSha, lb.RootKec) {
		t.Fatal("not under the new roots")
	}
	if _, _, err := runCmd(t, lines(testMnemonic, testRecA, testRecB), "rotate"); err == nil {
		t.Fatal("rotate needs --addr")
	}
	if _, _, err := runCmd(t, lines(testMnemonic, testRecA, testRecB), "rotate", "--addr", addr, "--leaf", "4"); err == nil {
		t.Fatal("rotate has no --leaf: it always uses the reserved leaf 63")
	}
}

func TestRotateRefusesRootsBoundBefore(t *testing.T) {
	f := isolate(t, testRecA, testAddr, 0)
	f.rootUsed = true
	if _, _, err := runCmd(t, lines(testMnemonic, testRecA, testRecB), "rotate", "--addr", testAddr); err == nil {
		t.Fatal("rotate to roots that were bound before must be refused")
	}
}

func TestAuthorizeProofAndEpoch(t *testing.T) {
	addr := testAddr
	isolate(t, testRecA, addr, 3)
	out := filepath.Join(t.TempDir(), "proof.b64")
	m := jsonOut(t, lines(testRecA), "authorize", "--addr", addr, "--consumer", "coaltips", "--payload", "withdraw:g1to:5", "--leaf", "9", "--epoch", "3", "--chain-id", "gnoland-1", "--out", out)
	seed, _ := recoverySeed(testRecA)
	l, _ := newLamport(seed, addr, 3)
	want := "coalseal:authorize:v4:gnoland-1:gno.land/r/g1ae4tram78uupm0zteed05hdq88f49sg52t5a26/coalseal:gno.land/r/g1ae4tram78uupm0zteed05hdq88f49sg52t5a26/coaltips:" +
		addr + ":" + hx(l.RootSha) + ":" + hx(l.RootKec) + ":3:9:withdraw:g1to:5"
	if m["message"] != want {
		t.Fatalf("message %s", m["message"])
	}
	proof, err := base64.StdEncoding.DecodeString(m["proof_base64"])
	if err != nil || !lamportVerify([]byte(want), 9, proof, l.RootSha, l.RootKec) {
		t.Fatal("proof does not verify")
	}
	if b, _ := os.ReadFile(out); string(b) != m["proof_base64"] {
		t.Fatal("proof file")
	}
	for _, args := range [][]string{
		{"authorize", "--addr", addr, "--leaf", "1"},                    // no payload
		{"authorize", "--addr", addr, "--payload", "x", "--leaf", "64"}, // leaf out of range
		{"authorize", "--addr", addr, "--payload", "x", "--leaf", "63"}, // reserved for rotate
		{"authorize", "--payload", "x", "--leaf", "1"},                  // no addr
		{"authorize", "--addr", addr, "--payload", "x", "--leaf", "1", "--epoch", "-1"},
		{"authorize", "--addr", addr, "--payload", strings.Repeat("x", 1025), "--leaf", "1"},
	} {
		if _, _, err := runCmd(t, lines(testRecA), args...); err == nil {
			t.Fatalf("%v must fail", args)
		}
	}
}

// A leaf is never signed twice for different messages; the same message gets the same bytes back.
func TestLeafNeverSignedForTwoMessages(t *testing.T) {
	isolate(t, testRecA, testAddr, 0)
	first := jsonOut(t, lines(testRecA), "authorize", "--addr", testAddr, "--payload", "one", "--leaf", "5")
	again := jsonOut(t, lines(testRecA), "authorize", "--addr", testAddr, "--payload", "one", "--leaf", "5")
	if first["proof_base64"] != again["proof_base64"] {
		t.Fatal("the same message on the same leaf must give the same bytes")
	}
	if _, _, err := runCmd(t, lines(testRecA), "authorize", "--addr", testAddr, "--payload", "two", "--leaf", "5"); err == nil {
		t.Fatal("a second, different message on leaf 5 must be refused")
	}
}

func TestSpendTxFiles(t *testing.T) {
	addr := testAddr
	to := "g1jg8mtutu9khhfwc4nxmuhcpftf0pajdhfvsqf5"
	isolate(t, testRecA, addr, 1)
	seed, _ := recoverySeed(testRecA)
	l, _ := newLamport(seed, addr, 1)
	for _, tc := range []struct {
		consumer, fn, payload string
		leaf                  int
	}{
		{"coalvault", "Spend", "spend:" + to + ":5000000", 7},
		{"coaltips", "Withdraw", "withdraw:" + to + ":5000000", 8},
	} {
		out := filepath.Join(t.TempDir(), tc.consumer+".json")
		jsonOut(t, lines(testRecA), "spend", "--addr", addr, "--consumer", tc.consumer, "--to", to, "--amount", "5000000", "--leaf", strconv.Itoa(tc.leaf), "--epoch", "1", "--out", out)
		b, err := os.ReadFile(out)
		if err != nil {
			t.Fatal(err)
		}
		var tx callTx
		if err := json.Unmarshal(b, &tx); err != nil {
			t.Fatal(err)
		}
		msg := tx.Msg[0]
		if msg.Func != tc.fn || msg.PkgPath != realmPath(deployer, tc.consumer) || len(msg.Args) != 5 || msg.Caller != addr || msg.Args[3] != strconv.Itoa(tc.leaf) || msg.Args[1] != to || msg.Args[2] != "5000000" {
			t.Fatalf("%s tx: %+v", tc.consumer, msg)
		}
		proof, err := base64.StdEncoding.DecodeString(msg.Args[4])
		if err != nil || len(msg.Args[4]) != 44204 {
			t.Fatal("proof argument must be 44204 base64 characters")
		}
		full := authMessage("onyx-1", realmPath(deployer, "coalseal"), msg.PkgPath, addr, hx(l.RootSha), hx(l.RootKec), 1, tc.leaf, tc.payload)
		if !lamportVerify([]byte(full), tc.leaf, proof, l.RootSha, l.RootKec) {
			t.Fatal("proof does not verify over the documented message")
		}
		if msg.Send != "" && msg.Send != "0ugnot" && msg.Send != "null" {
			// no coins attached
			t.Fatal("a spend attaches no coins: " + msg.Send)
		}
	}
	for _, args := range [][]string{
		{"spend", "--addr", addr, "--to", to, "--amount", "5", "--leaf", "1"},                                 // no --out
		{"spend", "--addr", addr, "--to", to, "--amount", "0", "--leaf", "1", "--out", "x"},                   // amount
		{"spend", "--addr", addr, "--to", to, "--amount", "5", "--leaf", "64", "--out", filepath.Join(t.TempDir(), "x")},
		{"spend", "--addr", addr, "--to", to, "--amount", "5", "--leaf", "63", "--out", filepath.Join(t.TempDir(), "x")},
		{"spend", "--addr", addr, "--consumer", "gno.land/r/other/thing", "--to", to, "--amount", "5", "--leaf", "1", "--out", filepath.Join(t.TempDir(), "x")},
	} {
		if _, _, err := runCmd(t, lines(testRecA), args...); err == nil {
			t.Fatalf("%v must fail", args)
		}
	}
}

// The Gno vector files are generated by this tool: the committed files must be exactly what it
// produces now, and every proof inside must verify here.
func TestCommittedVectorsAreCurrent(t *testing.T) {
	repo := filepath.Join("..", "..")
	if _, err := os.Stat(filepath.Join(repo, "gno", "p", "lamport2")); err != nil {
		t.Skip("gno sources not present")
	}
	tmp := t.TempDir()
	if _, _, err := runCmd(t, "", "vectors", "--repo", tmp); err != nil {
		t.Fatal(err)
	}
	for _, rel := range []string{"p/lamport2", "p/sealcore", "r/coalseal", "r/coalvault", "r/coaltips", "r/coalkeys"} {
		want, err := os.ReadFile(filepath.Join(tmp, "gno", filepath.FromSlash(rel), "vectors_test.gno"))
		if err != nil {
			t.Fatal(err)
		}
		got, err := os.ReadFile(filepath.Join(repo, "gno", filepath.FromSlash(rel), "vectors_test.gno"))
		if err != nil {
			t.Fatal(err)
		}
		if !bytes.Equal(bytes.ReplaceAll(want, []byte("\r\n"), []byte("\n")), bytes.ReplaceAll(got, []byte("\r\n"), []byte("\n"))) {
			t.Fatalf("gno/%s/vectors_test.gno is stale: run `go run . vectors --repo ../..` in tools/rescue", rel)
		}
	}
}

func TestLamport2VectorFile(t *testing.T) {
	data, err := os.ReadFile(filepath.Join("..", "..", "gno", "p", "lamport2", "vectors_test.gno"))
	if err != nil {
		t.Skip("gno vectors not present")
	}
	get := func(name string) string {
		m := regexp.MustCompile(`const ` + name + ` = "([^"]*)"`).FindSubmatch(data)
		if m == nil {
			t.Fatal("missing", name)
		}
		return string(m[1])
	}
	em := regexp.MustCompile(`const lvEpoch = (\d+)`).FindSubmatch(data)
	if em == nil {
		t.Fatal("missing lvEpoch")
	}
	epoch, _ := strconv.Atoi(string(em[1]))
	addr := get("lvAddr")
	seed := mustHex(get("lvSeed"))
	want, _ := recoverySeed(testRecA)
	if !bytes.Equal(seed, want) {
		t.Fatal("recovery seed differs")
	}
	l, _ := newLamport(seed, addr, epoch)
	if hx(l.RootSha) != get("lvRootSha") || hx(l.RootKec) != get("lvRootKec") {
		t.Fatal("roots differ from the Gno vector")
	}
	proof, _ := base64.StdEncoding.DecodeString(get("lvProofB64"))
	if !lamportVerify([]byte(get("lvMsg")), 37, proof, l.RootSha, l.RootKec) {
		t.Fatal("the committed vector proof does not verify here")
	}
	if hx(secret(seed, addr, epoch, false, 7, 301)) != get("lvSec_sha256_7_301") || hx(secret(seed, addr, epoch, true, 63, 511)) != get("lvSec_keccak256_63_511") {
		t.Fatal("derivation sample")
	}
}

func TestNoVectorsWithoutRepo(t *testing.T) {
	if _, _, err := runCmd(t, "", "vectors"); err == nil {
		t.Fatal("vectors needs --repo")
	}
}
