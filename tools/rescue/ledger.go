package main

// The local ledger: one file per set of recovery words. It records every one-time key this tool has
// signed with: the account, the rotation epoch, the leaf and the exact signed message. The file name
// carries a fingerprint of the seed, never the words.
//
// The rules it enforces (gno/BUILD_V4.md, "Changes after second review"):
//   - a leaf never signs two DIFFERENT messages. Asking for the same message again returns the same
//     bytes, which reveal nothing new; a different message is refused;
//   - a transaction that may not have landed is retried by resending the exact bytes saved here,
//     never by signing the leaf again;
//   - the ledger also remembers which accounts these words derived keys for, so a second account
//     with the same words can be warned about.
//
// The ledger is written before anything is signed, so a crash cannot lose a spent key.

import (
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"path/filepath"
)

type ledgerEntry struct {
	Address string `json:"address"`
	Epoch   int    `json:"epoch"`
	Leaf    int    `json:"leaf"`
	Kind    string `json:"kind"`                       // authorize, spend, rotate, move
	Message string `json:"message"`                    // the exact text the leaf signed
	What    string `json:"what,omitempty"`             // for a move: the send it is for
	Tx      string `json:"signed_tx_base64,omitempty"` // the signed transaction, saved before broadcast
	Saved   string `json:"saved_at,omitempty"`
}

type ledgerFile struct {
	Fingerprint string        `json:"fingerprint"`
	Addresses   []string      `json:"addresses"`
	Entries     []ledgerEntry `json:"entries"`
	Note        string        `json:"note"`
}

type ledger struct {
	path string
	f    ledgerFile
}

const ledgerNote = "One-time keys this tool has signed with, per set of recovery words. A leaf is never signed again for a " +
	"different message. A saved transaction is only ever resent as it is. Keep this file with the recovery words."

// fingerprint names the ledger of a seed without revealing the seed.
func fingerprint(seed []byte) string {
	h := sha256.Sum256(append([]byte("coalmine/v4/ledger/"), seed...))
	return hex.EncodeToString(h[:8])
}

func loadLedger(seed []byte) (*ledger, error) {
	fp := fingerprint(seed)
	l := &ledger{path: filepath.Join(saltDir(), "coalmine-ledger-"+fp+".json"), f: ledgerFile{Fingerprint: fp}}
	b, err := os.ReadFile(l.path)
	if os.IsNotExist(err) {
		return l, nil
	}
	if err != nil {
		return nil, err
	}
	if err := json.Unmarshal(b, &l.f); err != nil {
		return nil, errors.New("the ledger file " + l.path + " is damaged, so nothing can be signed safely until it is repaired or moved away")
	}
	return l, nil
}

func (l *ledger) save() error {
	l.f.Note = ledgerNote
	b, err := json.MarshalIndent(l.f, "", "  ")
	if err != nil {
		return err
	}
	tmp := l.path + ".tmp"
	if err := os.WriteFile(tmp, b, 0o600); err != nil {
		return err
	}
	return os.Rename(tmp, l.path)
}

// note records addr as an account these words derive keys for. It returns a warning when other
// accounts were already derived from the same words.
func (l *ledger) note(addr string) (string, error) {
	warn := ""
	known := false
	for _, a := range l.f.Addresses {
		if a == addr {
			known = true
		} else if warn == "" {
			warn = fmt.Sprintf("warning: these recovery words were already used for another account (%s). Each account has its own keys, "+
				"so one account cannot forge another, but use NEW recovery words for every account.", a)
		}
	}
	if !known {
		l.f.Addresses = append(l.f.Addresses, addr)
		if err := l.save(); err != nil {
			return "", err
		}
	}
	return warn, nil
}

// find returns the entry of (addr, epoch, leaf), if this leaf was ever signed.
func (l *ledger) find(addr string, epoch, leaf int) (ledgerEntry, bool) {
	for _, e := range l.f.Entries {
		if e.Address == addr && e.Epoch == epoch && e.Leaf == leaf {
			return e, true
		}
	}
	return ledgerEntry{}, false
}

// pending returns the saved transactions of addr at epoch that were signed and may not have landed.
func (l *ledger) pending(addr string, epoch int) []ledgerEntry {
	var out []ledgerEntry
	for _, e := range l.f.Entries {
		if e.Address == addr && e.Epoch == epoch && e.Tx != "" {
			out = append(out, e)
		}
	}
	return out
}

// record stores a new entry and writes the ledger. It refuses a leaf that already has an entry for a
// different message; the same message is accepted again (the bytes are identical).
func (l *ledger) record(e ledgerEntry) error {
	if old, ok := l.find(e.Address, e.Epoch, e.Leaf); ok {
		if old.Message != e.Message {
			return fmt.Errorf("one-time key #%d of this seal was already used for a different message (%s). It is never signed again", e.Leaf, old.Kind)
		}
		return nil
	}
	l.f.Entries = append(l.f.Entries, e)
	return l.save()
}

// saveTx stores the signed transaction of the entry of (addr, epoch, leaf) before it is broadcast.
func (l *ledger) saveTx(addr string, epoch, leaf int, tx string) error {
	for i := range l.f.Entries {
		e := &l.f.Entries[i]
		if e.Address == addr && e.Epoch == epoch && e.Leaf == leaf {
			e.Tx = tx
			return l.save()
		}
	}
	return errors.New("internal: no ledger entry to attach the transaction to")
}

// clearTx marks a saved transaction as landed: its leaf is spent and the bytes are no longer needed.
func (l *ledger) clearTx(addr string, epoch, leaf int) error {
	for i := range l.f.Entries {
		e := &l.f.Entries[i]
		if e.Address == addr && e.Epoch == epoch && e.Leaf == leaf {
			e.Tx = ""
			return l.save()
		}
	}
	return nil
}
