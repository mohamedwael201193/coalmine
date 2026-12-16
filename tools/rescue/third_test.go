package main

import (
	"os"
	"path/filepath"
	"strings"
	"sync"
	"testing"
	"time"
)

// Third review, finding 3: Escalate reads the commit first and sends k and c nowhere unless it is aged.
func TestEscalateSendsNothingWithoutAnAgedCommit(t *testing.T) {
	for name, set := range map[string]func(f *fakeChain){
		"no commit":       func(f *fakeChain) { f.noCommit = true },
		"commit too soon": func(f *fakeChain) { f.commitNow = 94 }, // ready at 95
	} {
		f := isolate(t, testRecA, testAddr, 0)
		set(f)
		o, _, err := runCmd(t, lines(testMnemonic, testRecA), "escalate", "--salt", strings.Repeat("01", 32), "--json")
		if err == nil || strings.Contains(o, "args_json") {
			t.Fatalf("%s: escalate must fail and print nothing", name)
		}
		if !strings.Contains(err.Error(), "Nothing secret was sent") {
			t.Fatalf("%s: %v", name, err)
		}
		if f.asked != 0 || f.sims != 0 || len(f.sent) != 0 {
			t.Fatalf("%s: no signed call may reach the node (account lookups %d, simulations %d)", name, f.asked, f.sims)
		}
	}
	// exactly at the reveal height it goes ahead
	f := isolate(t, testRecA, testAddr, 0)
	f.commitNow = 95
	if _, _, err := runCmd(t, lines(testMnemonic, testRecA), "escalate", "--salt", strings.Repeat("01", 32), "--json"); err != nil || f.sims != 1 {
		t.Fatalf("an aged commit must allow the simulation: %v", err)
	}
}

// Rotate is simulated before it is printed; a refusal prints nothing and writes no file.
func TestRotateIsSimulatedAndRefusalPrintsNothing(t *testing.T) {
	f := isolate(t, testRecA, testAddr, 0)
	out := filepath.Join(t.TempDir(), "rot.json")
	m := jsonOut(t, lines(testMnemonic, testRecA, testRecB), "rotate", "--addr", testAddr, "--out", out)
	if f.sims != 1 || m["gas_simulated"] != "1000000" || m["gas_suggested"] != "3250000" {
		t.Fatalf("rotate must be simulated once and carry the simulated gas: %v", m)
	}
	f.refuse = "this account has already used one of these roots"
	out2 := filepath.Join(t.TempDir(), "rot2.json")
	o, _, err := runCmd(t, lines(testMnemonic, testRecA, testRecB), "rotate", "--addr", testAddr, "--out", out2, "--json")
	if err == nil || !strings.Contains(err.Error(), "would refuse this Rotate") || strings.Contains(o, "args_json") {
		t.Fatalf("a refused rotate must fail: %v", err)
	}
	if _, serr := os.Stat(out2); serr == nil {
		t.Fatal("a refused rotate must write no file")
	}
	// the wallet phrase must give --addr
	if _, _, err := runCmd(t, lines(testMnemonic, testRecA, testRecB), "rotate", "--addr", otherAddr); err == nil {
		t.Fatal("a wallet phrase that does not give --addr must be refused")
	}
}

// Finding 4: two processes that loaded the ledger at the same time both keep their entries, and a leaf
// that another process signed first is refused for a different message.
func TestLedgerTwoWritersKeepBothEntries(t *testing.T) {
	isolate(t, "", "", 0)
	seed := []byte("ledger-test-seed")
	a, _ := loadLedger(seed)
	b, _ := loadLedger(seed) // both loaded before either wrote
	var wg sync.WaitGroup
	for i, l := range []*ledger{a, b} {
		wg.Add(1)
		go func(i int, l *ledger) {
			defer wg.Done()
			for leaf := i * 10; leaf < i*10+10; leaf++ {
				if err := l.record(ledgerEntry{Address: testAddr, Epoch: 0, Leaf: leaf, Kind: "spend", Message: "m"}); err != nil {
					t.Error(err)
				}
			}
		}(i, l)
	}
	wg.Wait()
	c, err := loadLedger(seed)
	if err != nil || len(c.f.Entries) != 20 {
		t.Fatalf("both writers' entries must survive, got %d (%v)", len(c.f.Entries), err)
	}
	if err := a.record(ledgerEntry{Address: testAddr, Epoch: 0, Leaf: 15, Kind: "spend", Message: "other"}); err == nil {
		t.Fatal("a leaf signed by the other process must be refused for a different message")
	}
	if _, err := os.Stat(c.path + ".lock"); err == nil {
		t.Fatal("the lock file must be gone")
	}
}

func TestLedgerLockBlocksThenGivesUpAndBreaksStaleLocks(t *testing.T) {
	isolate(t, "", "", 0)
	seed := []byte("ledger-lock-seed")
	l, _ := loadLedger(seed)
	lock := l.path + ".lock"
	if err := os.WriteFile(lock, []byte("1\n"), 0o600); err != nil {
		t.Fatal(err)
	}
	// a fresh lock held by someone else: released after 200 ms, the write waits for it
	go func() { time.Sleep(200 * time.Millisecond); os.Remove(lock) }()
	if err := l.record(ledgerEntry{Address: testAddr, Leaf: 1, Kind: "spend", Message: "m"}); err != nil {
		t.Fatal(err)
	}
	// a stale lock (a crashed process) is broken
	if err := os.WriteFile(lock, []byte("1\n"), 0o600); err != nil {
		t.Fatal(err)
	}
	old := time.Now().Add(-2 * lockStale)
	os.Chtimes(lock, old, old)
	if err := l.record(ledgerEntry{Address: testAddr, Leaf: 2, Kind: "spend", Message: "m"}); err != nil {
		t.Fatal(err)
	}
}
