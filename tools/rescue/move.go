package main

// Guided step: move coins out of a consumer realm with one one-time key, signed and sent from here.
// A browser wallet cannot carry the ~44 KB proof, so this is the one step the tool sends itself.
// The proof is the authority; the wallet key only pays the fee (any funded account could).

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

// qint parses a qeval answer like "(12 int64)".
func qint(s string) (int64, error) {
	s = strings.TrimSpace(s)
	s = strings.TrimPrefix(s, "(")
	f := strings.Fields(s)
	if len(f) == 0 {
		return 0, errors.New("unexpected answer from the chain: " + s)
	}
	return strconv.ParseInt(f[0], 10, 64)
}

// qstrings pulls the quoted strings out of a qeval answer like `("aa" string)("bb" string)`.
func qstrings(s string) []string {
	var out []string
	for {
		i := strings.IndexByte(s, '"')
		if i < 0 {
			return out
		}
		j := strings.IndexByte(s[i+1:], '"')
		if j < 0 {
			return out
		}
		out = append(out, s[i+1:i+1+j])
		s = s[i+1+j+1:]
	}
}

func moveCoins(wallet, recovery string, k *Keys, idx int) error {
	c := common{account: 0, index: uint(idx), registry: "coalseal", owner: deployer, chainID: "onyx-1", remote: defaultRemote, addr: k.Addr}
	l, err := lamportOf(recovery)
	if err != nil {
		return err
	}

	fmt.Fprintln(stdout, "\nWhere are the coins?")
	fmt.Fprintln(stdout, "  1  Your vault     (coalvault)")
	fmt.Fprintln(stdout, "  2  Your tip jar   (coaltips)")
	for c.consumer == "" {
		a, err := ask("Type 1 or 2, then press Enter: ")
		if err != nil {
			return err
		}
		c.consumer = map[string]string{"1": "coalvault", "2": "coaltips"}[a]
	}
	spec := consumers[c.consumer]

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
	reg := c.registryPkg()
	sealed, err := ch.qeval(reg, `IsSealed("`+k.Addr+`")`)
	if err != nil {
		return err
	}
	if !isTrue(sealed) {
		bound, err := ch.qeval(reg, `IsBound("`+k.Addr+`")`)
		if err != nil {
			return err
		}
		if isTrue(bound) {
			return errors.New(k.Addr + " has a seal that is not final yet. Coins cannot leave by one-time key until it is final; wait for the window to end")
		}
		return errors.New(k.Addr + " is not sealed yet, so it has no one-time keys. Seal it first")
	}
	rs, err := ch.qeval(reg, `Roots("`+k.Addr+`")`)
	if err != nil {
		return err
	}
	if got := qstrings(rs); len(got) != 2 || got[0] != hx(l.RootSha) || got[1] != hx(l.RootKec) {
		return errors.New("these recovery words are not the ones this account is sealed with (the roots differ)")
	}
	ep, err := ch.qeval(reg, `Epoch("`+k.Addr+`")`)
	if err != nil {
		return err
	}
	ep64, err := qint(ep)
	if err != nil {
		return err
	}
	c.epoch = int(ep64)
	lf := loadLeaves(k.Addr)
	leaf := -1
	for i := 0; i < rotateLeaf && leaf < 0; i++ {
		if slices.Contains(lf.Used, i) {
			continue
		}
		used, err := ch.qeval(reg, fmt.Sprintf(`LeafUsed("%s", %d)`, k.Addr, i))
		if err != nil {
			return err
		}
		if !isTrue(used) {
			leaf = i
		}
	}
	if leaf < 0 {
		return errors.New("all 63 one-time keys of this seal are used up; rotate to new recovery words (the 64th is reserved for that)")
	}
	acc, err := ch.account(k.Addr)
	fee, _ := strconv.ParseInt(strings.TrimSuffix(feeFor(gasProof), "ugnot"), 10, 64)
	if err != nil || acc.ugnot < fee {
		return fmt.Errorf("%s needs about %s GNOT to pay the fee and has %s. Send it some GNOT from any wallet, then run this again", k.Addr, gnot(fee+100_000), gnot(acc.ugnot))
	}

	fmt.Fprintln(stdout)
	fmt.Fprintf(stdout, "Send %s GNOT from %s to %s.\n", gnot(amount), c.consumer, to)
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
	fn, args, _, err := spendCall(&c, l, spec, to, amount, leaf)
	if err != nil {
		return err
	}
	tx, err := buildSignedCall(k.Leaf.k, c.chainID, acc.accNum, acc.seq, c.pkg(), fn, args, gasProof)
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
	_ = wallet
	return nil
}
