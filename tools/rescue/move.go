package main

// Guided step 4: move coins out of a consumer realm with one Lamport one-time key, signed and sent from
// here. A browser wallet cannot carry the ~34 KB proof, so this is the one step the tool sends itself.

import (
	"encoding/json"
	"errors"
	"fmt"
	"math/big"
	"os"
	"path/filepath"
	"slices"
	"strconv"
	"strings"

	"github.com/gnolang/gno/tm2/pkg/crypto"
)

type chainAPI interface {
	account(addr string) (account, error)
	qeval(pkg, expr string) (string, error)
	broadcast(tx []byte) (broadcastResult, error)
}

var openChain = func(remote string) chainAPI { return newRPC(remote) }

type leafFile struct {
	Address string `json:"address"`
	Used    []int  `json:"signed_leaves"`
	Note    string `json:"note"`
}

func leafPath(addr string) string { return filepath.Join(saltDir(), "coalmine-leaves-"+addr+".json") }

func loadLeaves(addr string) leafFile {
	lf := leafFile{Address: addr}
	if b, err := os.ReadFile(leafPath(addr)); err == nil {
		json.Unmarshal(b, &lf)
	}
	return lf
}

func saveLeaves(lf leafFile) error {
	lf.Note = "One-time keys this tool has signed with. Never sign again with any of them, even if the send failed."
	b, _ := json.MarshalIndent(lf, "", "  ")
	return os.WriteFile(leafPath(lf.Address), b, 0o600)
}

// parseGNOT turns "1.5" into 1500000 ugnot.
func parseGNOT(s string) (int64, error) {
	s = strings.ReplaceAll(strings.TrimSpace(strings.TrimSuffix(strings.ToLower(strings.TrimSpace(s)), "gnot")), ",", ".")
	r, ok := new(big.Rat).SetString(s)
	if !ok || r.Sign() <= 0 {
		return 0, errors.New("type an amount like 1.5")
	}
	r.Mul(r, big.NewRat(1_000_000, 1))
	if !r.IsInt() || !r.Num().IsInt64() {
		return 0, errors.New("use at most 6 digits after the point")
	}
	return r.Num().Int64(), nil
}

func gnot(ugnot int64) string {
	return strings.TrimRight(strings.TrimRight(strconv.FormatFloat(float64(ugnot)/1e6, 'f', 6, 64), "0"), ".")
}

func isTrue(qeval string) bool { return strings.HasPrefix(strings.TrimSpace(qeval), "(true") }

func moveCoins(mn string, k *Keys, idx int) error {
	c := common{account: 0, index: uint(idx), qrc: "coalqrc", owner: deployer, chainID: "onyx-1", remote: defaultRemote}

	fmt.Fprintln(stdout, "\nWhere are the coins?")
	fmt.Fprintln(stdout, "  1  Your vault      (coalmine3)")
	fmt.Fprintln(stdout, "  2  The drill       (coaldrill3, the public demo)")
	fmt.Fprintln(stdout, "  3  Your tip jar    (coaltipjar)")
	for c.realm == "" {
		a, err := ask("Type 1, 2 or 3, then press Enter: ")
		if err != nil {
			return err
		}
		c.realm = map[string]string{"1": "coalmine3", "2": "coaldrill3", "3": "coaltipjar"}[a]
	}

	var to string
	for to == "" {
		a, err := ask("\nSend them to which address? Use a new address, not the one you are protecting: ")
		if err != nil {
			return err
		}
		if _, e := crypto.AddressFromBech32(a); e != nil || !strings.HasPrefix(a, "g1") {
			fmt.Fprintln(stdout, "That is not a gno.land address. It starts with g1 and is 40 characters long.")
			continue
		}
		if a == k.Addr {
			fmt.Fprintln(stdout, "That is the address you are protecting. Its old key may be in a thief's hands, so pick another.")
			continue
		}
		to = a
	}

	var amount int64
	for amount == 0 {
		a, err := ask("\nHow many GNOT? (for example 1.5): ")
		if err != nil {
			return err
		}
		v, e := parseGNOT(a)
		if e != nil {
			fmt.Fprintln(stdout, e.Error()+".")
			continue
		}
		amount = v
	}

	fmt.Fprintln(stdout, "\nChecking the chain (only public data is read)...")
	ch := openChain(c.remote)
	qrc := c.qrcPkg()
	bound, err := ch.qeval(qrc, `IsBound("`+k.Addr+`")`)
	if err != nil {
		return err
	}
	if !isTrue(bound) {
		return errors.New(k.Addr + " is not sealed yet, so it has no one-time keys. Seal it first (choose 1, then 2)")
	}
	lf := loadLeaves(k.Addr)
	leaf := -1
	for i := 0; i < 64 && leaf < 0; i++ {
		if slices.Contains(lf.Used, i) {
			continue
		}
		used, err := ch.qeval(qrc, fmt.Sprintf(`LeafUsed("%s", %d)`, k.Addr, i))
		if err != nil {
			return err
		}
		if !isTrue(used) {
			leaf = i
		}
	}
	if leaf < 0 {
		return errors.New("all 64 one-time keys of this seal are used up")
	}
	acc, err := ch.account(k.Addr)
	fee, _ := strconv.ParseInt(strings.TrimSuffix(feeFor(spendGas), "ugnot"), 10, 64)
	if err != nil || acc.ugnot < fee {
		return fmt.Errorf("%s needs about %s GNOT to pay the fee and has %s. Send it some GNOT from any wallet, then run this again", k.Addr, gnot(fee+100_000), gnot(acc.ugnot))
	}

	fmt.Fprintln(stdout)
	fmt.Fprintf(stdout, "Send %s GNOT from %s to %s.\n", gnot(amount), c.realm, to)
	fmt.Fprintf(stdout, "It uses one-time key #%d of 64, which can never be used again.\n", leaf)
	fmt.Fprintf(stdout, "Fee: at most %s GNOT, paid by %s.\n", gnot(fee), k.Addr)
	a, err := ask("Type send to go ahead, or press Enter to stop: ")
	if err != nil {
		return err
	}
	if !strings.EqualFold(a, "send") {
		fmt.Fprintln(stdout, "Stopped. Nothing was signed or sent.")
		return nil
	}

	// Record the leaf before signing: a leaf that signed once must never sign again, even if the send fails.
	lf.Used = append(lf.Used, leaf)
	if err := saveLeaves(lf); err != nil {
		return fmt.Errorf("could not record the one-time key before signing (%v); nothing was signed", err)
	}
	fn, args, _, err := spendCall(&c, k, to, amount, leaf)
	if err != nil {
		return err
	}
	tx, err := buildSignedCall(k.Leaf.k, c.chainID, acc.accNum, acc.seq, c.pkg(), fn, args, spendGas)
	if err != nil {
		return err
	}
	fmt.Fprintln(stdout, "Sending. This takes a few seconds...")
	res, err := ch.broadcast(tx)
	if err != nil {
		return fmt.Errorf("%v. One-time key #%d is spent anyway; the next try uses the next key", err, leaf)
	}
	fmt.Fprintf(stdout, "\nDone. %s GNOT is on its way to %s.\n", gnot(amount), to)
	fmt.Fprintf(stdout, "Block %d, transaction %s.\n", res.height, res.hash)
	fmt.Fprintln(stdout, "You can see it on the site under Activity.")
	return nil
}
