package main

import (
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

func writeKeys(t *testing.T, text string) string {
	t.Helper()
	f := filepath.Join(t.TempDir(), "keys.txt")
	if err := os.WriteFile(f, []byte(text), 0o600); err != nil {
		t.Fatal(err)
	}
	return f
}

func readTx(t *testing.T, file string) callMsg {
	t.Helper()
	b, err := os.ReadFile(file)
	if err != nil {
		t.Fatal(err)
	}
	var tx callTx
	if err := json.Unmarshal(b, &tx); err != nil || len(tx.Msg) != 1 {
		t.Fatal("tx file", err)
	}
	if tx.Msg[0].Send != "" && tx.Msg[0].Send != "0ugnot" {
		t.Fatal("no coins are attached: " + tx.Msg[0].Send)
	}
	return tx.Msg[0]
}

func TestParseKeyFile(t *testing.T) {
	k1 := strings.Repeat("ab", 32)
	got, err := parseKeyFile("ed25519 " + k1 + "\r\n\n  ml-dsa-44   " + strings.ToUpper(strings.Repeat("cd", 1312)) + "\n")
	if err != nil || len(got) != 2 || got[0] != keyEntry("ed25519", unhexT(t, k1)) || !strings.HasPrefix(got[1], "ml-dsa-44:1312:") {
		t.Fatalf("%v %v", got, err)
	}
	// upper and lower case hex of the same key are the same entry: a duplicate
	for name, in := range map[string]string{
		"empty":          "",
		"blank only":     "\n\n  \n",
		"duplicate":      "a " + k1 + "\nb " + k1 + "\na " + k1,
		"duplicate case": "a " + k1 + "\na " + strings.ToUpper(k1),
		"one field":      "ed25519",
		"three fields":   "ed25519 " + k1 + " x",
		"colon format":   "ed25519:" + k1,
		"odd hex":        "a abc",
		"not hex":        "a zz",
		"0x prefix":      "a 0xab",
		"upper algo":     "A " + k1,
		"non-ascii":      "é " + k1,
		"underscore":     "a_b " + k1,
		"algo 33":        strings.Repeat("a", 33) + " " + k1,
		"too long key":   "a " + strings.Repeat("ab", 1_000_001),
	} {
		if _, err := parseKeyFile(in); err == nil {
			t.Fatalf("%s must be refused", name)
		}
	}
	// 1,000,000 bytes is the largest key; 128 keys is the largest batch
	if _, err := parseKeyFile("a " + strings.Repeat("ab", 1_000_000)); err != nil {
		t.Fatal(err)
	}
	var b strings.Builder
	for i := 0; i < 128; i++ {
		b.WriteString("a " + hx([]byte{byte(i), 1}) + "\n")
	}
	if e, err := parseKeyFile(b.String()); err != nil || len(e) != 128 {
		t.Fatal("128 keys", err)
	}
	b.WriteString("a ffff\n")
	if _, err := parseKeyFile(b.String()); err == nil {
		t.Fatal("129 keys must be refused")
	}
}

func unhexT(t *testing.T, s string) []byte {
	b, err := hex.DecodeString(s)
	if err != nil {
		t.Fatal(err)
	}
	return b
}

func TestKeysTx(t *testing.T) {
	f := isolate(t, testRecA, testAddr, 2)
	f.used = map[int]bool{0: true}
	keys := writeKeys(t, "ed25519 "+strings.Repeat("ab", 32)+"\nslh-dsa-128s "+strings.Repeat("01", 32)+"\n")
	out := filepath.Join(t.TempDir(), "tx.json")
	m := jsonOut(t, lines(testRecA), "keys", "--addr", testAddr, "--keys", keys, "--batch", "1", "--leaf", "4", "--epoch", "2", "--out", out)
	e1, e2 := keyEntry("ed25519", unhexT(t, strings.Repeat("ab", 32))), keyEntry("slh-dsa-128s", unhexT(t, strings.Repeat("01", 32)))
	if m["entry 1"] != e1 || m["entry 2"] != e2 || m["keys"] != "2" || m["batch"] != "1" {
		t.Fatalf("printed entries: %v", m)
	}
	msg := readTx(t, out)
	pkg := realmPath(deployer, "coalkeys")
	if msg.Func != "Register" || msg.PkgPath != pkg || len(msg.Args) != 4 || msg.Caller != testAddr || msg.Args[0] != testAddr || msg.Args[1] != "4" || msg.Args[2] != e1+"\n"+e2 {
		t.Fatalf("tx: %+v", msg)
	}
	var tx callTx
	b, _ := os.ReadFile(out)
	_ = json.Unmarshal(b, &tx)
	if tx.Fee.GasWanted != strconv.FormatInt(gasRegister(2), 10) || tx.Fee.GasFee != feeFor(gasRegister(2)) {
		t.Fatalf("gas %+v", tx.Fee)
	}
	proof, err := base64.StdEncoding.DecodeString(msg.Args[3])
	if err != nil || len(msg.Args[3]) != 44204 {
		t.Fatal("proof argument must be 44204 base64 characters")
	}
	seed, _ := recoverySeed(testRecA)
	l, _ := newLamport(seed, testAddr, 2)
	full := authMessage("onyx-1", realmPath(deployer, "coalseal"), pkg, testAddr, hx(l.RootSha), hx(l.RootKec), 2, 4, registerPayload(1, e1+"\n"+e2))
	if m["message"] != full || !lamportVerify([]byte(full), 4, proof, l.RootSha, l.RootKec) {
		t.Fatal("the proof must verify over the documented message, with the batch number inside")
	}
	// the same proof is useless for another batch number
	other := authMessage("onyx-1", realmPath(deployer, "coalseal"), pkg, testAddr, hx(l.RootSha), hx(l.RootKec), 2, 4, registerPayload(2, e1+"\n"+e2))
	if lamportVerify([]byte(other), 4, proof, l.RootSha, l.RootKec) {
		t.Fatal("batch number")
	}
}

// The command writes exactly the proof of the committed Gno vectors (batch 1, leaf 0, words A, chain "dev").
func TestKeysMatchesGnoVector(t *testing.T) {
	data, err := os.ReadFile(filepath.Join("..", "..", "gno", "r", "coalkeys", "vectors_test.gno"))
	if err != nil {
		t.Skip("gno vectors not present")
	}
	e, err := newVecEnv()
	if err != nil {
		t.Fatal(err)
	}
	addr := e.ownerAt(0, 2).Addr
	f := isolate(t, testRecA, addr, 0)
	a, b := vecKeys()
	keys := writeKeys(t, "ed25519 "+hx(a)+"\nml-dsa-44 "+strings.ToUpper(hx(b))+"\n")
	out := filepath.Join(t.TempDir(), "tx.json")
	jsonOut(t, lines(testRecA), "keys", "--addr", addr, "--keys", keys, "--batch", "1", "--leaf", "0", "--epoch", "0", "--chain-id", "dev", "--out", out)
	msg := readTx(t, out)
	reg := regexp.MustCompile(`const tvRegProof = "([^"]+)"`).FindSubmatch(data)
	if reg == nil || string(reg[1]) != msg.Args[3] {
		t.Fatal("the tool's Register proof differs from the one in gno/r/coalkeys/vectors_test.gno")
	}
	f.batches = 1
	out2 := filepath.Join(t.TempDir(), "rev.json")
	jsonOut(t, lines(testRecA), "keys-revoke", "--addr", addr, "--batch", "1", "--leaf", "1", "--epoch", "0", "--chain-id", "dev", "--out", out2)
	rev := regexp.MustCompile(`const tvRevProof = "([^"]+)"`).FindSubmatch(data)
	rm := readTx(t, out2)
	if rev == nil || string(rev[1]) != rm.Args[3] || rm.Func != "Revoke" || rm.Args[2] != "1" {
		t.Fatal("the tool's Revoke proof differs from the vector")
	}
}

func TestKeysRefusals(t *testing.T) {
	f := isolate(t, testRecA, testAddr, 0)
	keys := writeKeys(t, "ed25519 "+strings.Repeat("ab", 32)+"\n")
	out := filepath.Join(t.TempDir(), "tx.json")
	base := []string{"keys", "--addr", testAddr, "--keys", keys, "--batch", "1", "--leaf", "1", "--out", out}
	without := func(flag string) []string {
		var r []string
		for i := 0; i < len(base); i++ {
			if base[i] == flag {
				i++
				continue
			}
			r = append(r, base[i])
		}
		return r
	}
	for name, args := range map[string][]string{
		"no --out":      without("--out"),
		"no --keys":     without("--keys"),
		"no --addr":     without("--addr"),
		"no --batch":    without("--batch"),
		"batch 0":       append(append([]string{}, base...), "--batch", "0"),
		"no such file":  append(append([]string{}, base...), "--keys", keys+".nope"),
		"leaf 63":       append(append([]string{}, base...), "--leaf", "63"),
		"leaf 64":       append(append([]string{}, base...), "--leaf", "64"),
		"wrong epoch":   append(append([]string{}, base...), "--epoch", "1"),
		"batch skipped": append(append([]string{}, base...), "--batch", "2"),
	} {
		if _, _, err := runCmd(t, lines(testRecA), args...); err == nil {
			t.Fatalf("%s must be refused", name)
		}
	}
	if _, serr := os.Stat(out); serr == nil {
		t.Fatal("nothing may be written by a refused command")
	}
	f.batches = 1
	if _, _, err := runCmd(t, lines(testRecA), base...); err == nil || !strings.Contains(err.Error(), "next one is --batch 2") {
		t.Fatalf("batch 1 again must be refused: %v", err)
	}
	f.batches = 0
	f.sealed = false
	if _, _, err := runCmd(t, lines(testRecA), base...); err == nil || !strings.Contains(err.Error(), "no FINAL seal") {
		t.Fatalf("an unsealed account must be refused: %v", err)
	}
	f.sealed = true
	f.roots = [2]string{strings.Repeat("0", 64), strings.Repeat("0", 64)}
	if _, _, err := runCmd(t, lines(testRecA), base...); err == nil {
		t.Fatal("other recovery words must be refused")
	}
}

func TestKeysWrongNetworkAndLeafLedger(t *testing.T) {
	f := isolate(t, testRecA, testAddr, 0)
	keys := writeKeys(t, "ed25519 "+strings.Repeat("ab", 32)+"\n")
	out := filepath.Join(t.TempDir(), "tx.json")
	openChain = func(string) chainAPI { return netFake{f, "onyx-1"} }
	if _, _, err := runCmd(t, lines(testRecA), "keys", "--addr", testAddr, "--keys", keys, "--batch", "1", "--leaf", "1", "--net", "mainnet", "--out", out); err == nil || !strings.Contains(err.Error(), "wrong network") {
		t.Fatalf("a mainnet command on an Onyx node must be refused: %v", err)
	}
	if _, serr := os.Stat(out); serr == nil {
		t.Fatal("no file")
	}
	// the ledger: leaf 1 signs the same Register again (same bytes), but never another message
	a := jsonOut(t, lines(testRecA), "keys", "--addr", testAddr, "--keys", keys, "--batch", "1", "--leaf", "1", "--net", "onyx", "--out", out)
	b := jsonOut(t, lines(testRecA), "keys", "--addr", testAddr, "--keys", keys, "--batch", "1", "--leaf", "1", "--net", "onyx", "--out", out)
	if a["message"] != b["message"] {
		t.Fatal("same message")
	}
	if _, _, err := runCmd(t, lines(testRecA), "keys-revoke", "--addr", testAddr, "--batch", "1", "--leaf", "1", "--out", out); err == nil {
		t.Fatal("leaf 1 already signed a Register: it must not sign a Revoke")
	}
	f.batches = 1
	if _, _, err := runCmd(t, lines(testRecA), "keys-revoke", "--addr", testAddr, "--batch", "2", "--leaf", "2", "--out", out); err == nil {
		t.Fatal("there is no batch 2 to revoke")
	}
	m := jsonOut(t, lines(testRecA), "keys-revoke", "--addr", testAddr, "--batch", "1", "--leaf", "2", "--out", out)
	if !strings.HasSuffix(m["message"], ":2:revoke:1") {
		t.Fatal("revoke message " + m["message"])
	}
	if msg := readTx(t, out); msg.Func != "Revoke" || len(msg.Args) != 4 || msg.Args[1] != "2" || msg.Args[2] != "1" {
		t.Fatalf("revoke tx %+v", msg)
	}
}
