package main

import (
	"bytes"
	"errors"
	"encoding/json"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

// runWizard drives the guided mode with typed answers; returns everything it printed and what it copied.
func runWizard(t *testing.T, dir, answers string) (string, string) {
	t.Helper()
	var o bytes.Buffer
	var copied string
	lineIn, pauseExit = nil, false
	saltDir = func() string { return dir }
	siblingLookup = func(string) (int64, error) { return 0, nil }
	clipboard = func(s string) bool { copied = s; return true }
	stdin, stdout, stderr = strings.NewReader(answers), &o, &bytes.Buffer{}
	if err := run([]string{"wizard"}); err != nil {
		t.Fatal(err)
	}
	lineIn = nil
	return o.String(), copied
}

func TestWizardCommitThenSealMatchesCLI(t *testing.T) {
	dir := t.TempDir()
	out, copied := runWizard(t, dir, "1\n"+testMnemonic+"\n2\nyes\n")
	if strings.Contains(out+copied, "abandon") {
		t.Fatal("the wizard must never print or copy the seed")
	}
	c := map[string]string{}
	if err := json.Unmarshal([]byte(copied), &c); err != nil {
		t.Fatal(err, copied)
	}
	// Choice 2 in the list is the second Adena account, index 1.
	want := jsonOut(t, testMnemonic, "derive", "--index", "1")["address"]
	if c["address"] != want || !strings.HasSuffix(c["call"], ".Commit") {
		t.Fatalf("commit output %v, want address %s", c, want)
	}
	if _, err := os.Stat(filepath.Join(dir, "coalmine-seal-"+want+".json")); err != nil {
		t.Fatal("salt file not saved:", err)
	}

	// Step 2 finds the salt by itself and gives exactly what `rescue seal --json` gives.
	_, sealed := runWizard(t, dir, "2\n"+testMnemonic+"\n2\nyes\n")
	cli, _, err := runCmd(t, testMnemonic, "seal", "--index", "1", "--salt", c["salt"], "--json")
	if err != nil {
		t.Fatal(err)
	}
	if strings.TrimSpace(cli) != sealed {
		t.Fatalf("wizard seal output differs from the CLI:\n%s\n%s", sealed, cli)
	}
	s := map[string]string{}
	json.Unmarshal([]byte(sealed), &s)
	if s["h"] != c["h"] {
		t.Fatal("seal hash does not match the commit")
	}

	// A second commit for the same address asks first and stops on Enter.
	out, copied = runWizard(t, dir, "1\n"+testMnemonic+"\n2\nyes\n\n")
	if copied != "" || !strings.Contains(out, "already made a commit") {
		t.Fatal("a repeat commit must ask before replacing the salt")
	}
}

func TestWizardRejectsBadSeed(t *testing.T) {
	out, copied := runWizard(t, t.TempDir(), "1\nabandon abandon\nfoo\nbar\n")
	if copied != "" || !strings.Contains(out, "not accepted three times") {
		t.Fatalf("bad seed must stop with a clear message, got %q", out)
	}
}

func TestWizardSealAsksForSaltWhenNoFile(t *testing.T) {
	salt := strings.Repeat("ab", 32)
	_, copied := runWizard(t, t.TempDir(), "2\n"+testMnemonic+"\n1\nyes\nnot-a-salt\n"+salt+"\n")
	cli, _, _ := runCmd(t, testMnemonic, "seal", "--salt", salt, "--json")
	if copied != strings.TrimSpace(cli) {
		t.Fatal("seal with a typed salt must match the CLI")
	}
}

type fakeChain struct {
	bound    bool
	used     map[int]bool
	ugnot    int64
	sent     [][]byte
	sendFail error
}

func (f *fakeChain) account(string) (account, error) { return account{accNum: 3, seq: 9, ugnot: f.ugnot}, nil }
func (f *fakeChain) qeval(pkg, expr string) (string, error) {
	if strings.HasPrefix(expr, "IsBound(") {
		if f.bound {
			return "(true bool)", nil
		}
		return "(false bool)", nil
	}
	var leaf int
	if i := strings.LastIndex(expr, ", "); i > 0 {
		leaf, _ = strconvAtoi(strings.TrimSuffix(expr[i+2:], ")"))
	}
	if f.used[leaf] {
		return "(true bool)", nil
	}
	return "(false bool)", nil
}
func (f *fakeChain) broadcast(tx []byte) (broadcastResult, error) {
	if f.sendFail != nil {
		return broadcastResult{}, f.sendFail
	}
	f.sent = append(f.sent, tx)
	return broadcastResult{hash: "ab", height: 42}, nil
}

func strconvAtoi(s string) (int, error) {
	n := 0
	for _, r := range s {
		n = n*10 + int(r-'0')
	}
	return n, nil
}

const otherAddr = "g1jrkmdcwgq94uaamx6zax2luewlhf7u4k0y6jhx"

func TestWizardMoveCoins(t *testing.T) {
	dir := t.TempDir()
	f := &fakeChain{bound: true, used: map[int]bool{0: true, 1: true}, ugnot: 5_000_000}
	openChain = func(string) chainAPI { return f }
	defer func() { openChain = func(r string) chainAPI { return newRPC(r) } }()

	// The protected address itself is refused as a destination; a bad amount is asked again.
	out, _ := runWizard(t, dir, "4\n"+testMnemonic+"\n1\n1\ng19rl4cm2hmr8afy4kldpxz3fka4jguq0a0u3773\n"+otherAddr+"\nlots\n1.25\nsend\n")
	if !strings.Contains(out, "the address you are protecting") || !strings.Contains(out, "one-time key #2 of 64") || !strings.Contains(out, "Done. 1.25 GNOT") {
		t.Fatal(out)
	}
	if len(f.sent) != 1 {
		t.Fatal("one tx must be sent")
	}
	if lf := loadLeaves("g19rl4cm2hmr8afy4kldpxz3fka4jguq0a0u3773"); len(lf.Used) != 1 || lf.Used[0] != 2 {
		t.Fatalf("leaf 2 must be recorded before signing: %v", lf.Used)
	}

	// A failed send still burns the leaf locally, so the next try moves on to leaf 3.
	f.sendFail = errors.New("boom")
	out, _ = runWizard(t, dir, "4\n"+testMnemonic+"\n1\n1\n"+otherAddr+"\n1\nsend\n")
	if !strings.Contains(out, "one-time key #3 of 64") || !strings.Contains(out, "#3 is spent anyway") {
		t.Fatal(out)
	}
	f.sendFail = nil

	// Anything but "send" signs nothing.
	n := len(f.sent)
	out, _ = runWizard(t, dir, "4\n"+testMnemonic+"\n1\n1\n"+otherAddr+"\n1\n\n")
	if len(f.sent) != n || !strings.Contains(out, "Nothing was signed") {
		t.Fatal("must not send without the word send")
	}

	// Unsealed address and low balance stop with a plain reason.
	f.bound = false
	if out, _ = runWizard(t, dir, "4\n"+testMnemonic+"\n1\n1\n"+otherAddr+"\n1\n"); !strings.Contains(out, "not sealed yet") {
		t.Fatal(out)
	}
	f.bound, f.ugnot = true, 10
	if out, _ = runWizard(t, dir, "4\n"+testMnemonic+"\n1\n1\n"+otherAddr+"\n1\n"); !strings.Contains(out, "to pay the fee") {
		t.Fatal(out)
	}
}

func TestWizardEscalateNeedsTheWord(t *testing.T) {
	dir := t.TempDir()
	salt := strings.Repeat("cd", 32)
	out, copied := runWizard(t, dir, "3\n"+testMnemonic+"\n1\n"+salt+"\nyes\n")
	if copied != "" || !strings.Contains(out, "Nothing was made") {
		t.Fatal("escalate must need the exact word ESCALATE")
	}
	_, copied = runWizard(t, dir, "3\n"+testMnemonic+"\n1\n"+salt+"\nESCALATE\n")
	cli, _, _ := runCmd(t, testMnemonic, "escalate", "--salt", salt, "--json")
	if copied != strings.TrimSpace(cli) {
		t.Fatal("escalate output must match the CLI")
	}
}

func TestParseGNOT(t *testing.T) {
	for in, want := range map[string]int64{"1.5": 1_500_000, "2": 2_000_000, "0,25": 250_000, "1.000001 GNOT": 1_000_001} {
		if got, err := parseGNOT(in); err != nil || got != want {
			t.Fatalf("%q: %d %v", in, got, err)
		}
	}
	for _, bad := range []string{"", "0", "-1", "1.0000001", "abc"} {
		if _, err := parseGNOT(bad); err == nil {
			t.Fatalf("%q must fail", bad)
		}
	}
}

func TestWizardFindsPastedAddressBeyondTheList(t *testing.T) {
	want := jsonOut(t, testMnemonic, "derive", "--index", "7")["address"]
	out, copied := runWizard(t, t.TempDir(), "1\n"+testMnemonic+"\n"+want+"\nyes\n")
	if !strings.Contains(out, "Found it: "+want) {
		t.Fatalf("pasted address at index 7 not found:\n%s", out)
	}
	c := map[string]string{}
	if err := json.Unmarshal([]byte(copied), &c); err != nil || c["address"] != want {
		t.Fatalf("commit made for %v, want %s", c, want)
	}
}

func TestWizardExplainsAnAddressFromAnotherSeed(t *testing.T) {
	// The deployer address is not among this seed's first 100 accounts; the tool explains and asks for the seed again.
	out, copied := runWizard(t, t.TempDir(), "1\n"+testMnemonic+"\n"+deployer+"\n"+testMnemonic+"\n1\nyes\n")
	if !strings.Contains(out, "does not come from this seed phrase") || !strings.Contains(out, "Import private key") {
		t.Fatalf("no explanation for a foreign address:\n%s", out)
	}
	if strings.Count(out, "Type or paste your seed phrase") != 2 || copied == "" {
		t.Fatalf("expected a second seed prompt and then a commit:\n%s", out)
	}
}

func TestWizardWarnsAboutSiblingsAndNeedsYes(t *testing.T) {
	// Without "yes" nothing is made, whatever else was typed.
	out, copied := runWizard(t, t.TempDir(), "1\n"+testMnemonic+"\n1\n\n")
	if copied != "" || !strings.Contains(out, siblingSentence) || !strings.Contains(out, "Stopped. Nothing was made") {
		t.Fatalf("declining must stop before anything is made:\n%s", out)
	}
	// All five addresses are listed and the chosen one is marked.
	if strings.Count(out, "g1") < 5 || !strings.Contains(out, "<- the one you are sealing") {
		t.Fatalf("the first five accounts must be listed:\n%s", out)
	}
}

func TestWizardFlagsSiblingsThatHoldCoins(t *testing.T) {
	k0, _ := derive(testMnemonic, 0, 0)
	k1, _ := derive(testMnemonic, 0, 1)
	siblingLookup = func(a string) (int64, error) {
		if a == k0.Addr {
			return 2_500_000, nil
		}
		return 0, nil
	}
	defer func() { siblingLookup = func(string) (int64, error) { return 0, nil } }()
	var o bytes.Buffer
	stdin, stdout, stderr = strings.NewReader("yes\n"), &o, &bytes.Buffer{}
	lineIn = nil
	if ok, err := siblingGuard(testMnemonic, 1); err != nil || !ok {
		t.Fatal(ok, err)
	}
	out := o.String()
	if !strings.Contains(out, "hold coins") || !strings.Contains(out, "!!!   "+k0.Addr) || strings.Contains(out, "!!!   "+k1.Addr) {
		t.Fatalf("a funded sibling must be named, the sealed one not:\n%s", out)
	}
	lineIn = nil
}

func TestWizardEscalateAndMoveSkipTheSiblingPrompt(t *testing.T) {
	out, _ := runWizard(t, t.TempDir(), "3\n"+testMnemonic+"\n1\nnope\n")
	if strings.Contains(out, siblingSentence) {
		t.Fatal("escalate has its own, stronger warning and must not ask the seal question")
	}
}
