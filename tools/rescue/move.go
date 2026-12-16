package main

// Guided step: move coins out of a consumer realm with one one-time key, signed and sent from here.
// A browser wallet cannot carry the ~44 KB proof, so this is the one step the tool sends itself.
// The proof is the authority; the wallet key only pays the fee (any funded account could).
//
// Before anything is signed the chain is read (public data only): the seal must be final, the roots
// must be the ones these words derive for the account at its current epoch, and the leaf must be
// unused. The transaction is simulated by the node and its gas is set from the simulation with a
// margin. Only then is it broadcast. A transaction that may not have landed is never re-signed: it
// is resent as the exact bytes saved in the ledger.

import (
	"encoding/base64"
	"errors"
	"fmt"
	"math/big"
	"strconv"
	"strings"


	"github.com/gnolang/gno/tm2/pkg/crypto"
)

type chainAPI interface {
	account(addr string) (account, error)
	qeval(pkg, expr string) (string, error)
	simulate(tx []byte) (simResult, error)
	broadcast(tx []byte) (broadcastResult, error)
}

var openChain = func(remote string) chainAPI { return newRPC(remote) }

// gasMargin turns the gas a simulation used into the gas wanted of the real transaction: 25% more,
// plus a fixed 2,000,000 for the signature and the storage of the transaction itself.
func gasMargin(used int64) int64 { return used + used/4 + 2_000_000 }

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

// sealEpoch reads the epoch and the two roots of addr's seal from the chain, and checks that the
// recovery words are the ones the seal was made with.
func sealEpoch(ch chainAPI, reg, addr string) (int, error) {
	ep, err := ch.qeval(reg, `Epoch("`+addr+`")`)
	if err != nil {
		return 0, err
	}
	e, err := qint(ep)
	return int(e), err
}

// checkWords compares the roots these words derive for addr at epoch with the chain.
func checkWords(ch chainAPI, reg string, l *Lamport) error {
	rs, err := ch.qeval(reg, `Roots("`+l.addr+`")`)
	if err != nil {
		return err
	}
	if got := qstrings(rs); len(got) != 2 || got[0] != hx(l.RootSha) || got[1] != hx(l.RootKec) {
		return errors.New("these recovery words are not the ones this account is sealed with at its current epoch (the roots differ)")
	}
	return nil
}

func moveCoins(wallet, recovery string, k *Keys, idx int) error {
	n := chosenNet()
	c := common{account: 0, index: uint(idx), registry: "coalseal", owner: deployer, chainID: n.chainID, remote: n.remote, net: &n, addr: k.Addr}

	fmt.Fprintf(stdout, "\nNetwork: %s, %s.\n", n, n.coins)
	fmt.Fprintln(stdout, "Checking the chain (only public data is read)...")
	ch, err := c.chain()
	if err != nil {
		return err
	}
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
			return errors.New(k.Addr + " has a seal that is not final yet. Coins cannot leave by one-time key until it is final; wait for the window to end (" + n.window + " on " + n.label + ")")
		}
		return errors.New(k.Addr + " is not sealed yet, so it has no one-time keys. Seal it first")
	}
	epoch, err := sealEpoch(ch, reg, k.Addr)
	if err != nil {
		return err
	}
	c.epoch = epoch
	l, err := openKeys(recovery, k.Addr, epoch)
	if err != nil {
		return err
	}
	if err := checkWords(ch, reg, l); err != nil {
		return err
	}
	led, err := loadLedger(l.seed)
	if err != nil {
		return err
	}

	// a transaction signed earlier that may not have landed is resent as it is, never signed again
	for _, p := range led.pending(k.Addr, epoch) {
		used, err := ch.qeval(reg, fmt.Sprintf(`LeafUsed("%s", %d)`, k.Addr, p.Leaf))
		if err != nil {
			return err
		}
		if isTrue(used) {
			if err := led.clearTx(k.Addr, epoch, p.Leaf); err != nil {
				return err
			}
			continue
		}
		fmt.Fprintf(stdout, "\nA transaction was already signed with one-time key #%d and has not been seen on chain: %s.\n", p.Leaf, p.What)
		fmt.Fprintln(stdout, "It can be sent again as it is. A different send needs a different one-time key, and the tool never signs a key twice.")
		a, err := ask("Type resend to send that same transaction again, or press Enter to stop: ")
		if err != nil {
			return err
		}
		if !strings.EqualFold(a, "resend") {
			fmt.Fprintln(stdout, "Stopped. Nothing was signed or sent.")
			return nil
		}
		return broadcastSaved(ch, led, k, epoch, p)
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

	leaf := -1
	for i := 0; i < rotateLeaf && leaf < 0; i++ {
		if _, ok := led.find(k.Addr, epoch, i); ok {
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
	fee, _ := strconv.ParseInt(strings.TrimSuffix(feeFor(gasSpend), "ugnot"), 10, 64)
	if err != nil || acc.ugnot < fee {
		return fmt.Errorf("%s needs about %s GNOT to pay the fee and has %s. Send it some GNOT from any wallet, then run this again", k.Addr, gnot(fee+100_000), gnot(acc.ugnot))
	}

	fmt.Fprintln(stdout)
	what := fmt.Sprintf("send %s GNOT from %s to %s", gnot(amount), c.consumer, to)
	fmt.Fprintf(stdout, "Network: %s, %s.\n", n, n.coins)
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

	// Sign and record the leaf (the ledger is written before the proof leaves this process).
	fn, args, _, err := spendCall(&c, l, spec, to, amount, leaf, "move", what)
	if err != nil {
		return err
	}
	// Simulate first: the gas of the real transaction is taken from the node, with a margin.
	probe, err := buildSignedCall(k.Leaf.k, c.chainID, acc.accNum, acc.seq, c.pkg(), fn, args, gasSpend)
	if err != nil {
		return err
	}
	sim, err := ch.simulate(probe)
	if err != nil {
		return fmt.Errorf("the node could not simulate the transaction (nothing was sent): %v. One-time key #%d is kept in the ledger and is not used again", err, leaf)
	}
	if sim.refused != "" {
		return fmt.Errorf("the chain would refuse this send, so nothing was sent: %s. One-time key #%d is kept in the ledger and is not used again", sim.refused, leaf)
	}
	gas := gasMargin(sim.gasUsed)
	tx, err := buildSignedCall(k.Leaf.k, c.chainID, acc.accNum, acc.seq, c.pkg(), fn, args, gas)
	if err != nil {
		return err
	}
	// signProof wrote the new entry to the file: reload before attaching the transaction, so no stale copy is saved
	if led, err = loadLedger(l.seed); err != nil {
		return err
	}
	if err := led.saveTx(k.Addr, epoch, leaf, base64.StdEncoding.EncodeToString(tx)); err != nil {
		return err
	}
	fmt.Fprintln(stdout, "Sending. This takes a few seconds...")
	res, err := ch.broadcast(tx)
	if err != nil {
		return fmt.Errorf("%v. One-time key #%d is spent in the ledger; the same transaction is kept and can be resent with this tool (choose 6 again and type resend)", err, leaf)
	}
	if err := led.clearTx(k.Addr, epoch, leaf); err != nil {
		return err
	}
	fmt.Fprintf(stdout, "\nDone. %s GNOT is on its way to %s.\nNetwork: %s.\n", gnot(amount), to, n)
	fmt.Fprintf(stdout, "Block %d, transaction %s.\n", res.height, res.hash)
	fmt.Fprintln(stdout, "You can see it on the site under Activity.")
	_ = wallet
	return nil
}

// broadcastSaved sends the exact transaction bytes saved in the ledger for an entry that may not have landed.
func broadcastSaved(ch chainAPI, led *ledger, k *Keys, epoch int, p ledgerEntry) error {
	tx, err := base64.StdEncoding.DecodeString(p.Tx)
	if err != nil {
		return errors.New("the saved transaction in the ledger is damaged; nothing was sent")
	}
	fmt.Fprintln(stdout, "Sending the saved transaction again. This takes a few seconds...")
	res, err := ch.broadcast(tx)
	if err != nil {
		return fmt.Errorf("%v. The saved transaction is kept in the ledger", err)
	}
	if err := led.clearTx(k.Addr, epoch, p.Leaf); err != nil {
		return err
	}
	fmt.Fprintf(stdout, "\nDone. %s.\n", p.What)
	fmt.Fprintf(stdout, "Block %d, transaction %s.\n", res.height, res.hash)
	return nil
}
