package main

import (
	"bytes"
	"encoding/json"
	"errors"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"testing"
)

// runWizard drives the guided mode with typed answers; returns everything it printed and what it copied.
// The first answer is always the network: 2 = Testnet Onyx here, so the older tests keep their onyx-1 expectations.
func runWizard(t *testing.T, dir, answers string) (string, string) {
	t.Helper()
	return runWizardNet(t, dir, "2\n", answers)
}

// runWizardNet is runWizard with the typed network answer(s) given (1 = Mainnet, 2 = Testnet Onyx).
func runWizardNet(t *testing.T, dir, netAnswers, answers string) (string, string) {
	t.Helper()
	wizNet = nil
	defer func() { wizNet = nil }()
	answers = netAnswers + answers
	var o bytes.Buffer
	var copied string
	lineIn, pauseExit = nil, false
	saltDir = func() string { return dir }
	clipboard = func(s string) bool { copied = s; return true }
	stdin, stdout, stderr = strings.NewReader(answers), &o, &bytes.Buffer{}
	if err := run([]string{"wizard"}); err != nil {
		t.Fatal(err)
	}
	lineIn = nil
	return o.String(), copied
}

func TestWizardMakesRecoveryWords(t *testing.T) {
	out, _ := runWizard(t, t.TempDir(), "1\n")
	var words string
	for _, l := range strings.Split(out, "\n") {
		if f := strings.Fields(l); len(f) == 24 {
			words = strings.Join(f, " ")
		}
	}
	if _, err := recoverySeed(words); err != nil {
		t.Fatalf("the 24 printed words must be valid recovery words: %v\n%s", err, out)
	}
	if !strings.Contains(out, "NOT your wallet phrase") {
		t.Fatal("must say these are not the wallet phrase")
	}
}

func TestWizardRootsMatchCLI(t *testing.T) {
	out, copied := runWizard(t, t.TempDir(), "2\n"+testMnemonic+"\n1\n"+testRecA+"\n")
	if strings.Contains(out+copied, "abandon") {
		t.Fatal("the wizard must never print or copy the recovery words")
	}
	cli, _, err := runCmd(t, lines(testRecA), "roots", "--addr", testAddr, "--json")
	if err != nil {
		t.Fatal(err)
	}
	if copied != strings.TrimSpace(cli) {
		t.Fatalf("wizard roots differ from the CLI:\n%s\n%s", copied, cli)
	}
	// a wrong word is caught by the checksum before anything is made
	out, copied = runWizard(t, t.TempDir(), "2\n"+testMnemonic+"\n1\n"+strings.Replace(testRecA, "art", "ability", 1)+"\nx\ny\n")
	if copied != "" || !strings.Contains(out, "not accepted three times") || !strings.Contains(out, "checksum") {
		t.Fatalf("a mistyped word must stop with a clear message, got %q", out)
	}
}

func TestWizardCommitThenSealMatchesCLI(t *testing.T) {
	dir := t.TempDir()
	out, copied := runWizard(t, dir, "3\n"+testMnemonic+"\n2\n"+testRecA+"\n")
	if strings.Contains(out+copied, "abandon") {
		t.Fatal("the wizard must never print or copy a secret phrase")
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

	// Step 4 finds the salt by itself and gives exactly what `rescue seal-xpub --json` gives.
	_, sealed := runWizard(t, dir, "4\n"+testMnemonic+"\n2\n"+testRecA+"\n")
	cli, _, err := runCmd(t, lines(testMnemonic, testRecA), "seal-xpub", "--index", "1", "--salt", c["salt"], "--json")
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
	out, copied = runWizard(t, dir, "3\n"+testMnemonic+"\n2\n"+testRecA+"\n\n")
	if copied != "" || !strings.Contains(out, "already made a commit") {
		t.Fatal("a repeat commit must ask before replacing the salt")
	}
}

func TestWizardRefusesWalletPhraseAsRecoveryWords(t *testing.T) {
	// a 24-word wallet phrase typed as the recovery words must be refused
	out, copied := runWizard(t, t.TempDir(), "3\n"+testRecA+"\n1\n"+testRecA+"\n")
	if copied != "" || !strings.Contains(out, "NEW words") {
		t.Fatalf("recovery words equal to the wallet phrase must be refused, got %q", out)
	}
}

func TestWizardRejectsBadSeed(t *testing.T) {
	out, copied := runWizard(t, t.TempDir(), "3\nabandon abandon\nfoo\nbar\n")
	if copied != "" || !strings.Contains(out, "not accepted three times") {
		t.Fatalf("bad seed must stop with a clear message, got %q", out)
	}
}

func TestWizardSealAsksForSaltWhenNoFile(t *testing.T) {
	salt := strings.Repeat("ab", 32)
	_, copied := runWizard(t, t.TempDir(), "4\n"+testMnemonic+"\n1\n"+testRecA+"\nnot-a-salt\n"+salt+"\n")
	cli, _, _ := runCmd(t, lines(testMnemonic, testRecA), "seal-xpub", "--salt", salt, "--json")
	if copied != strings.TrimSpace(cli) {
		t.Fatal("seal with a typed salt must match the CLI")
	}
}

type fakeChain struct {
	sealed, bound bool
	roots         [2]string
	epoch         int
	used          map[int]bool
	rootUsed      bool
	refuse        string
	noCommit      bool  // the ancestor commit is not on chain
	commitNow     int64 // the chain height reported by CommitInfo (0: old enough)
	sims, asked   int   // simulate calls, and accounts looked up
	ugnot         int64
	sent          [][]byte
	sendFail      error
	batches       int64 // coalkeys.BatchCount of the account
}

func (f *fakeChain) account(string) (account, error) {
	f.asked++
	return account{accNum: 3, seq: 9, ugnot: f.ugnot}, nil
}

// simulate reports the gas a transaction would use, or the refusal the chain would give.
func (f *fakeChain) simulate(tx []byte) (simResult, error) {
	f.sims++
	return simResult{gasUsed: 1_000_000, refused: f.refuse}, nil
}

func (f *fakeChain) qeval(pkg, expr string) (string, error) {
	yes := func(b bool) (string, error) {
		if b {
			return "(true bool)", nil
		}
		return "(false bool)", nil
	}
	switch {
	case strings.HasPrefix(expr, "CommitInfo("):
		if f.noCommit {
			return "(false bool)(0 int64)(0 int64)(100 int64)", nil
		}
		now := int64(100)
		if f.commitNow != 0 {
			now = f.commitNow
		}
		return "(true bool)(90 int64)(95 int64)(" + strconv.FormatInt(now, 10) + " int64)", nil
	case strings.HasPrefix(expr, "BatchCount("):
		return "(" + strconv.FormatInt(f.batches, 10) + " int64)", nil
	case strings.HasPrefix(expr, "IsSealed("):
		return yes(f.sealed)
	case strings.HasPrefix(expr, "IsBound("):
		return yes(f.bound || f.sealed)
	case strings.HasPrefix(expr, "RootUsed("):
		return yes(f.rootUsed)
	case strings.HasPrefix(expr, "Roots("):
		return `("` + f.roots[0] + `" string)("` + f.roots[1] + `" string)`, nil
	case strings.HasPrefix(expr, "Epoch("):
		return "(" + strconv.Itoa(f.epoch) + " int64)", nil
	}
	var leaf int
	if i := strings.LastIndex(expr, ", "); i > 0 {
		leaf, _ = strconv.Atoi(strings.TrimSuffix(expr[i+2:], ")"))
	}
	return yes(f.used[leaf])
}
func (f *fakeChain) broadcast(tx []byte) (broadcastResult, error) {
	if f.sendFail != nil {
		return broadcastResult{}, f.sendFail
	}
	f.sent = append(f.sent, tx)
	return broadcastResult{hash: "ab", height: 42}, nil
}

const otherAddr = "g1jrkmdcwgq94uaamx6zax2luewlhf7u4k0y6jhx"

func TestWizardMoveCoins(t *testing.T) {
	dir := t.TempDir()
	f := isolate(t, testRecA, testAddr, 2)
	f.used = map[int]bool{0: true, 1: true} // leaves 0 and 1 were spent on chain before
	prot := testAddr

	// The protected address itself is refused as a destination; a bad amount is asked again.
	out, _ := runWizard(t, dir, "6\n"+testMnemonic+"\n1\n"+testRecA+"\n1\n"+prot+"\n"+otherAddr+"\nlots\n1.25\nsend\n")
	if !strings.Contains(out, "the address you are protecting") || !strings.Contains(out, "one-time key #2 of 64") || !strings.Contains(out, "Done. 1.25 GNOT") {
		t.Fatal(out)
	}
	if len(f.sent) != 1 {
		t.Fatal("one tx must be sent")
	}

	// A failed broadcast keeps the signed transaction and the leaf in the ledger; the leaf is not reused.
	f.sendFail = errors.New("boom")
	out, _ = runWizard(t, dir, "6\n"+testMnemonic+"\n1\n"+testRecA+"\n1\n"+otherAddr+"\n1\nsend\n")
	if !strings.Contains(out, "one-time key #3 of 64") || !strings.Contains(out, "One-time key #3 is spent in the ledger") {
		t.Fatal(out)
	}
	f.sendFail = nil

	// The next run finds the unseen transaction and sends the SAME saved bytes, without signing again.
	out, _ = runWizard(t, dir, "6\n"+testMnemonic+"\n1\n"+testRecA+"\nresend\n")
	if !strings.Contains(out, "Done.") || len(f.sent) != 2 {
		t.Fatalf("the saved transaction must be resent: %s", out)
	}

	// Anything but "send" signs nothing.
	n := len(f.sent)
	out, _ = runWizard(t, dir, "6\n"+testMnemonic+"\n1\n"+testRecA+"\n1\n"+otherAddr+"\n1\n\n")
	if len(f.sent) != n || !strings.Contains(out, "Nothing was signed") {
		t.Fatal("must not send without the word send")
	}

	// Other recovery words than the ones the account is sealed with are caught before signing.
	out, _ = runWizard(t, dir, "6\n"+testMnemonic+"\n1\n"+testRecB+"\n1\n"+otherAddr+"\n1\nsend\n")
	if !strings.Contains(out, "not the ones this account is sealed with") || len(f.sent) != n {
		t.Fatal(out)
	}

	// Not final, not sealed, and low balance stop with a plain reason.
	f.sealed, f.bound = false, true
	if out, _ = runWizard(t, dir, "6\n"+testMnemonic+"\n1\n"+testRecA+"\n1\n"+otherAddr+"\n1\n"); !strings.Contains(out, "not final yet") {
		t.Fatal(out)
	}
	f.bound = false
	if out, _ = runWizard(t, dir, "6\n"+testMnemonic+"\n1\n"+testRecA+"\n1\n"+otherAddr+"\n1\n"); !strings.Contains(out, "not sealed yet") {
		t.Fatal(out)
	}
	f.sealed, f.ugnot = true, 10
	if out, _ = runWizard(t, dir, "6\n"+testMnemonic+"\n1\n"+testRecA+"\n1\n"+otherAddr+"\n1\n"); !strings.Contains(out, "to pay the fee") {
		t.Fatal(out)
	}
	// all 63 leaves used on chain
	f.ugnot = 5_000_000
	for i := 0; i < 64; i++ {
		f.used[i] = true
	}
	if out, _ = runWizard(t, dir, "6\n"+testMnemonic+"\n1\n"+testRecA+"\n1\n"+otherAddr+"\n1\n"); !strings.Contains(out, "rotate to new recovery words") {
		t.Fatal(out)
	}
}

func TestWizardRotateWritesTx(t *testing.T) {
	dir := t.TempDir()
	isolate(t, testRecA, testAddr, 1)
	out, _ := runWizard(t, dir, "7\n"+testMnemonic+"\n1\n"+testRecA+"\n"+testRecB+"\n")
	if strings.Contains(out, "went wrong") {
		t.Fatal(out)
	}
	b, err := os.ReadFile(filepath.Join(dir, "coalmine-rotate-"+testAddr+".json"))
	if err != nil {
		t.Fatal("rotate tx file:", err)
	}
	var tx callTx
	if err := json.Unmarshal(b, &tx); err != nil || tx.Msg[0].Func != "Rotate" || tx.Msg[0].Args[3] != "63" {
		t.Fatal("rotate must use the reserved leaf 63")
	}
	seed, _ := recoverySeed(testRecA)
	led, err := loadLedger(seed)
	if err != nil {
		t.Fatal(err)
	}
	if _, ok := led.find(testAddr, 1, 63); !ok {
		t.Fatal("leaf 63 must be recorded in the ledger before the rotation is signed")
	}
}

func TestWizardEscalateNeedsTheWord(t *testing.T) {
	isolate(t, "", "", 0)
	dir := t.TempDir()
	salt := strings.Repeat("cd", 32)
	out, copied := runWizard(t, dir, "5\n"+testMnemonic+"\n1\n"+testRecA+"\n"+salt+"\nyes\n")
	if copied != "" || !strings.Contains(out, "Nothing was made") {
		t.Fatal("escalate must need the exact word ESCALATE")
	}
	_, copied = runWizard(t, dir, "5\n"+testMnemonic+"\n1\n"+testRecA+"\n"+salt+"\nESCALATE\n")
	cli, _, _ := runCmd(t, lines(testMnemonic, testRecA), "escalate", "--salt", salt, "--json")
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

func TestQevalParsing(t *testing.T) {
	if n, err := qint("(12 int64)"); err != nil || n != 12 {
		t.Fatal("qint")
	}
	if _, err := qint("garbage"); err == nil {
		t.Fatal("qint garbage")
	}
	if got := qstrings(`("aa" string)("bb" string)`); len(got) != 2 || got[0] != "aa" || got[1] != "bb" {
		t.Fatal("qstrings")
	}
	if got := qstrings("nothing"); len(got) != 0 {
		t.Fatal("qstrings none")
	}
}

func TestWizardFindsPastedAddressBeyondTheList(t *testing.T) {
	want := jsonOut(t, testMnemonic, "derive", "--index", "7")["address"]
	_, copied := runWizard(t, t.TempDir(), "3\n"+testMnemonic+"\n"+want+"\n"+testRecA+"\n")
	m := map[string]string{}
	if err := json.Unmarshal([]byte(copied), &m); err != nil || m["address"] != want {
		t.Fatalf("pasted address 7 must be found: %v %s", m, copied)
	}
}

func TestWizardExplainsAnAddressFromAnotherSeed(t *testing.T) {
	other := jsonOut(t, vecAtkWords, "derive")["address"]
	out, _ := runWizard(t, t.TempDir(), "3\n"+testMnemonic+"\n"+other+"\n")
	if !strings.Contains(out, "does not come from this seed phrase") || !strings.Contains(out, "Create new wallet") {
		t.Fatal(out)
	}
}
