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
// The ledger is written (locked, fsynced) before anything is signed, so a crash cannot lose a spent key.

import (
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"time"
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

// reload re-reads the file into l.f. A file that does not exist leaves l.f as it is.
func (l *ledger) reload() error {
	b, err := os.ReadFile(l.path)
	if os.IsNotExist(err) {
		return nil
	}
	if err != nil {
		return err
	}
	var f ledgerFile
	if err := json.Unmarshal(b, &f); err != nil {
		return errors.New("the ledger file " + l.path + " is damaged, so nothing can be signed safely until it is repaired or moved away")
	}
	l.f = f
	return nil
}

// write stores l.f on disk: a temporary file, fsync, rename, then fsync of the directory (where the
// platform allows it), so a power cut right after a signature cannot lose the entry that guards it.
func (l *ledger) write() error {
	l.f.Note = ledgerNote
	b, err := json.MarshalIndent(l.f, "", "  ")
	if err != nil {
		return err
	}
	tmp := l.path + ".tmp"
	f, err := os.OpenFile(tmp, os.O_WRONLY|os.O_CREATE|os.O_TRUNC, 0o600)
	if err != nil {
		return err
	}
	if _, err := f.Write(b); err != nil {
		f.Close()
		return err
	}
	if err := f.Sync(); err != nil {
		f.Close()
		return err
	}
	if err := f.Close(); err != nil {
		return err
	}
	if err := os.Rename(tmp, l.path); err != nil {
		return err
	}
	if d, err := os.Open(filepath.Dir(l.path)); err == nil { // not possible on every platform: best effort
		d.Sync()
		d.Close()
	}
	return nil
}

// Lock file: one process at a time changes the ledger of a set of words. A lock older than lockStale is
// taken to belong to a crashed process and is removed.
const (
	lockWait  = 15 * time.Second
	lockStale = 60 * time.Second
)

func lockLedger(path string) (func(), error) {
	lock := path + ".lock"
	deadline := time.Now().Add(lockWait)
	for {
		f, err := os.OpenFile(lock, os.O_WRONLY|os.O_CREATE|os.O_EXCL, 0o600)
		if err == nil {
			fmt.Fprintf(f, "%d\n", os.Getpid())
			f.Close()
			return func() { os.Remove(lock) }, nil
		}
		if !os.IsExist(err) {
			return nil, err
		}
		if st, serr := os.Stat(lock); serr == nil && time.Since(st.ModTime()) > lockStale {
			os.Remove(lock)
			continue
		}
		if time.Now().After(deadline) {
			return nil, errors.New("another run of this tool is changing the ledger (" + lock + "); wait for it to finish and try again")
		}
		time.Sleep(50 * time.Millisecond)
	}
}

// update changes the ledger under the file lock: it re-reads the file (another process may have written
// since this one loaded it), runs fn on the fresh content and, when fn reports a change, writes it durably.
func (l *ledger) update(fn func() (bool, error)) error {
	unlock, err := lockLedger(l.path)
	if err != nil {
		return err
	}
	defer unlock()
	if err := l.reload(); err != nil {
		return err
	}
	changed, err := fn()
	if err != nil || !changed {
		return err
	}
	return l.write()
}

// note records addr as an account these words derive keys for. It returns a warning when other
// accounts were already derived from the same words.
func (l *ledger) note(addr string) (string, error) {
	warn := ""
	err := l.update(func() (bool, error) {
		warn = ""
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
		}
		return !known, nil
	})
	return warn, err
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
	return l.update(func() (bool, error) { // checked against the file as it is NOW, under the lock
		if old, ok := l.find(e.Address, e.Epoch, e.Leaf); ok {
			if old.Message != e.Message {
				return false, fmt.Errorf("one-time key #%d of this seal was already used for a different message (%s). It is never signed again", e.Leaf, old.Kind)
			}
			return false, nil
		}
		l.f.Entries = append(l.f.Entries, e)
		return true, nil
	})
}

// saveTx stores the signed transaction of the entry of (addr, epoch, leaf) before it is broadcast.
func (l *ledger) saveTx(addr string, epoch, leaf int, tx string) error {
	return l.update(func() (bool, error) {
		for i := range l.f.Entries {
			e := &l.f.Entries[i]
			if e.Address == addr && e.Epoch == epoch && e.Leaf == leaf {
				e.Tx = tx
				return true, nil
			}
		}
		return false, errors.New("internal: no ledger entry to attach the transaction to")
	})
}

// clearTx marks a saved transaction as landed: its leaf is spent and the bytes are no longer needed.
func (l *ledger) clearTx(addr string, epoch, leaf int) error {
	return l.update(func() (bool, error) {
		for i := range l.f.Entries {
			e := &l.f.Entries[i]
			if e.Address == addr && e.Epoch == epoch && e.Leaf == leaf {
				e.Tx = ""
				return true, nil
			}
		}
		return false, nil
	})
}
