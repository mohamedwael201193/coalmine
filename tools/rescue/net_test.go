package main

import (
	"encoding/json"
	"io"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func parseNet(t *testing.T, args ...string) (*common, error) {
	t.Helper()
	var c common
	fs := c.flags("t")
	fs.SetOutput(io.Discard)
	return &c, c.parse(fs, args)
}

func TestNetFlagSetsChainAndRemoteTogether(t *testing.T) {
	c, err := parseNet(t)
	if err != nil || c.chainID != "onyx-1" || c.remote != defaultRemote {
		t.Fatalf("the default stays onyx-1 on the Onyx RPC: %+v %v", c, err)
	}
	c, err = parseNet(t, "--net", "mainnet")
	if err != nil || c.chainID != "gnoland-1" || c.remote != "https://rpc.gno.land:443" || c.net == nil || c.net.key != "mainnet" {
		t.Fatalf("--net mainnet: %+v %v", c, err)
	}
	c, err = parseNet(t, "--net", "onyx")
	if err != nil || c.chainID != "onyx-1" || c.remote != defaultRemote {
		t.Fatalf("--net onyx: %+v %v", c, err)
	}
	// --chain-id gnoland-1 alone must not send a mainnet transaction to the Onyx RPC
	c, err = parseNet(t, "--chain-id", "gnoland-1")
	if err != nil || c.remote != "https://rpc.gno.land:443" {
		t.Fatalf("--chain-id gnoland-1 must take the mainnet RPC: %+v %v", c, err)
	}
	// an explicit --remote is kept
	c, err = parseNet(t, "--chain-id", "gnoland-1", "--remote", "http://127.0.0.1:26657")
	if err != nil || c.remote != "http://127.0.0.1:26657" {
		t.Fatalf("explicit --remote: %+v %v", c, err)
	}
	c, err = parseNet(t, "--net", "mainnet", "--chain-id", "gnoland-1")
	if err != nil || c.chainID != "gnoland-1" {
		t.Fatalf("--net with the same chain id: %+v %v", c, err)
	}
	// a chain id we do not know keeps the default RPC (the /status check protects it)
	if c, err = parseNet(t, "--chain-id", "dev"); err != nil || c.remote != defaultRemote || c.net != nil {
		t.Fatalf("unknown chain id: %+v %v", c, err)
	}
	for _, bad := range [][]string{{"--net", "mainnet", "--chain-id", "onyx-1"}, {"--net", "onyx", "--chain-id", "gnoland-1"}, {"--net", "nope"}} {
		if _, err := parseNet(t, bad...); err == nil {
			t.Fatalf("%v must be refused", bad)
		}
	}
}

// netFake is a chain that says which network it is, like a real node's /status.
type netFake struct {
	*fakeChain
	name string
}

func (n netFake) network() (string, error) { return n.name, nil }

func TestRefusesWhenRPCIsAnotherNetwork(t *testing.T) {
	to := "g1jg8mtutu9khhfwc4nxmuhcpftf0pajdhfvsqf5"
	f := isolate(t, testRecA, testAddr, 0)
	var asked []string
	spend := func(rpcNet string, extra ...string) (string, error) {
		openChain = func(remote string) chainAPI { asked = append(asked, remote); return netFake{f, rpcNet} }
		out := filepath.Join(t.TempDir(), "tx.json")
		args := append([]string{"spend", "--addr", testAddr, "--to", to, "--amount", "30000", "--leaf", "2", "--out", out, "--json"}, extra...)
		_, _, err := runCmd(t, lines(testRecA), args...)
		return out, err
	}
	// mainnet words, Onyx node: refused before a leaf is signed or anything is written
	out, err := spend("onyx-1", "--chain-id", "gnoland-1", "--remote", defaultRemote)
	if err == nil || !strings.Contains(err.Error(), "wrong network") || !strings.Contains(err.Error(), "gnoland-1") {
		t.Fatalf("a chain id that is not the RPC's network must be refused: %v", err)
	}
	if _, serr := os.Stat(out); serr == nil {
		t.Fatal("no transaction file may be written")
	}
	// --chain-id gnoland-1 alone goes to the mainnet RPC, whose network is gnoland-1
	asked = nil
	out, err = spend("gnoland-1", "--chain-id", "gnoland-1")
	if err != nil || len(asked) == 0 || asked[0] != "https://rpc.gno.land:443" {
		t.Fatalf("mainnet run: %v %v", err, asked)
	}
	b, _ := os.ReadFile(out)
	var tx callTx
	if json.Unmarshal(b, &tx) != nil || tx.Fee.GasWanted != "150000000" && tx.Fee.GasWanted != "60000000" {
		t.Fatalf("tx: %s", b)
	}
	// --net onyx against a node that says gnoland-1 is refused too
	if _, err = spend("gnoland-1", "--net", "onyx"); err == nil || !strings.Contains(err.Error(), "wrong network") {
		t.Fatalf("--net onyx on a mainnet node: %v", err)
	}
	// the default (no flag) on the Onyx node still works, as before
	if _, err = spend("onyx-1", "--leaf", "3"); err != nil {
		t.Fatal(err)
	}
}

func TestFeeIsOneUgnotPerThousandGas(t *testing.T) {
	for gas, want := range map[int64]string{60_000_000: "60010ugnot", 70_000_000: "70010ugnot", 150_000_000: "150010ugnot", 30_000_000: "30010ugnot"} {
		if got := feeFor(gas); got != want {
			t.Fatalf("feeFor(%d) = %s, want %s", gas, got, want)
		}
	}
	if gasSpend != 60_000_000 || gasRotate != 70_000_000 {
		t.Fatal("Spend/Withdraw ask for 60M gas and Rotate for 70M")
	}
	// the unsigned tx file carries the same gas and fee
	to := "g1jg8mtutu9khhfwc4nxmuhcpftf0pajdhfvsqf5"
	isolate(t, testRecA, testAddr, 0)
	for i, c := range []string{"coalvault", "coaltips"} {
		out := filepath.Join(t.TempDir(), "tx.json")
		jsonOut(t, lines(testRecA), "spend", "--addr", testAddr, "--consumer", c, "--to", to, "--amount", "30000", "--leaf", string(rune('4'+i)), "--out", out)
		b, _ := os.ReadFile(out)
		var tx callTx
		if err := json.Unmarshal(b, &tx); err != nil || tx.Fee.GasWanted != "60000000" || tx.Fee.GasFee != "60010ugnot" {
			t.Fatalf("%s fee: %s", c, b)
		}
	}
}

func TestWizardAsksTheNetworkFirst(t *testing.T) {
	// an empty answer or a wrong one asks again; nothing is chosen for the person
	out, _ := runWizardNet(t, t.TempDir(), "\n3\nx\n1\n", "1\n")
	if strings.Count(out, "Type 1 or 2, then press Enter") != 4 {
		t.Fatalf("empty and wrong answers must ask again:\n%s", out)
	}
	if !strings.Contains(out, "Network: Mainnet (gnoland-1), real GNOT.") || !strings.Contains(out, "about 24 hours") {
		t.Fatal(out)
	}
	// the network is asked before the menu
	if strings.Index(out, "Which network") > strings.Index(out, "What do you want to do?") {
		t.Fatal("the network must be asked before the menu")
	}
	// nothing answered at all: the wizard stops, it does not pick one
	out, _ = runWizardNet(t, t.TempDir(), "", "")
	if wizNet != nil || strings.Contains(out, "What do you want to do?") {
		t.Fatal("no network answer must not reach the menu")
	}
}

func TestWizardMainnetUsesMainnetEverywhere(t *testing.T) {
	dir := t.TempDir()
	f := isolate(t, testRecA, testAddr, 2)
	f.used = map[int]bool{0: true, 1: true}
	var remotes []string
	openChain = func(remote string) chainAPI { remotes = append(remotes, remote); return netFake{f, "gnoland-1"} }

	out, _ := runWizardNet(t, dir, "1\n", "6\n"+testMnemonic+"\n1\n"+testRecA+"\n1\n"+otherAddr+"\n1.25\nsend\n")
	if !strings.Contains(out, "Network: Mainnet (gnoland-1), real GNOT.") || !strings.Contains(out, "Fee: at most 0.0") {
		t.Fatal(out)
	}
	if len(f.sent) != 1 || len(remotes) == 0 {
		t.Fatalf("one tx must be sent: %s", out)
	}
	for _, r := range remotes {
		if r != "https://rpc.gno.land:443" {
			t.Fatalf("mainnet must use the mainnet RPC, got %s", r)
		}
	}
	// the proof inside the sent tx is signed for gnoland-1: the ledger message names the chain
	seed, _ := recoverySeed(testRecA)
	led, err := loadLedger(seed)
	if err != nil {
		t.Fatal(err)
	}
	e, ok := led.find(testAddr, 2, 2)
	if !ok || !strings.Contains(e.Message, ":gnoland-1:") || strings.Contains(e.Message, "onyx-1") {
		t.Fatalf("the message must be signed for gnoland-1: %+v", e)
	}

	// a mainnet choice against a node that is the testnet is refused before anything is signed
	remotes = nil
	openChain = func(remote string) chainAPI { return netFake{f, "onyx-1"} }
	out, _ = runWizardNet(t, dir, "1\n", "6\n"+testMnemonic+"\n1\n"+testRecA+"\n1\n"+otherAddr+"\n1\nsend\n")
	if !strings.Contains(out, "wrong network") || len(f.sent) != 1 {
		t.Fatal(out)
	}

	// the seal explanation uses the window of the chosen network
	out, _ = runWizardNet(t, dir, "1\n", "2\n"+testMnemonic+"\n1\n"+testRecA+"\n")
	if !strings.Contains(out, "final after about 24 hours on Mainnet") {
		t.Fatal(out)
	}
	out, _ = runWizardNet(t, dir, "2\n", "2\n"+testMnemonic+"\n1\n"+testRecA+"\n")
	if !strings.Contains(out, "final after about 3 minutes on Testnet Onyx") || strings.Contains(out[strings.Index(out, "What do you want"):], "24 hours") {
		t.Fatal(out)
	}
}

func TestWizardRotateUsesTheChosenNetwork(t *testing.T) {
	dir := t.TempDir()
	f := isolate(t, testRecA, testAddr, 1)
	var remotes []string
	openChain = func(remote string) chainAPI { remotes = append(remotes, remote); return netFake{f, "gnoland-1"} }
	out, _ := runWizardNet(t, dir, "1\n", "7\n"+testMnemonic+"\n1\n"+testRecA+"\n"+testRecB+"\n")
	if strings.Contains(out, "went wrong") || !strings.Contains(out, "Network: Mainnet (gnoland-1)") || !strings.Contains(out, ":authorize:v4:gnoland-1:") {
		t.Fatal(out)
	}
	for _, r := range remotes {
		if r != "https://rpc.gno.land:443" {
			t.Fatalf("remote %s", r)
		}
	}
	b, err := os.ReadFile(filepath.Join(dir, "coalmine-rotate-"+testAddr+".json"))
	var tx callTx
	if err != nil || json.Unmarshal(b, &tx) != nil || tx.Fee.GasFee != feeFor(1_000_000+250_000+2_000_000) {
		t.Fatalf("rotate tx %s %v", b, err)
	}
}
