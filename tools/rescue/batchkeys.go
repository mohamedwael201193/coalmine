package main

// `rescue keys` and `rescue keys-revoke`: build the unsigned coalkeys.Register / coalkeys.Revoke call.
// The public keys come from a file (one per line: `<algo> <hex>`), only their SHA-256 and Keccak-256 digests
// go into the entries, and one one-time leaf of the account's seal signs the whole batch.

import (
	"encoding/hex"
	"errors"
	"flag"
	"fmt"
	"os"
	"sort"
	"strconv"
	"strings"
)

const (
	maxKeysBatch = 128
	maxKeyBytes  = 1_000_000
	gasRevoke    = 200_000_000 // Revoke of a 128-key batch measured 94M in the test VM; the fee is gas/1000
)

// gasRegister: measured in the test VM about 15M + 2.9M per key (1 key 18.5M, 64 keys 200M, 128 keys 384M); about twice that.
func gasRegister(n int) int64 { return 40_000_000 + 7_000_000*int64(n) }

func validAlgo(a string) bool {
	if len(a) < 1 || len(a) > 32 {
		return false
	}
	for i := 0; i < len(a); i++ {
		c := a[i]
		if !(c >= 'a' && c <= 'z' || c >= '0' && c <= '9' || c == '-') {
			return false
		}
	}
	return true
}

// keyEntry is "<algo>:<length>:<sha256 hex>:<keccak256 hex>" of the raw key bytes.
func keyEntry(algo string, raw []byte) string {
	return algo + ":" + strconv.Itoa(len(raw)) + ":" + hx(shaH(raw)) + ":" + hx(kecH(raw))
}

// parseKeyFile reads `<algo> <hex>` lines (blank lines ignored, hex in either case) into entries.
// It refuses a bad algo, bad or empty hex, a key over 1,000,000 bytes, a duplicate key, 0 or more than 128 keys.
func parseKeyFile(text string) ([]string, error) {
	var out []string
	seen := map[string]bool{}
	for n, line := range strings.Split(strings.ReplaceAll(text, "\r\n", "\n"), "\n") {
		line = strings.TrimSpace(line)
		if line == "" {
			continue
		}
		f := strings.Fields(line)
		if len(f) != 2 {
			return nil, fmt.Errorf("line %d: expected `<algo> <hex>`", n+1)
		}
		if !validAlgo(f[0]) {
			return nil, fmt.Errorf("line %d: the algorithm name is 1 to 32 characters of a-z, 0-9 and -", n+1)
		}
		if len(f[1]) > 2*maxKeyBytes {
			return nil, fmt.Errorf("line %d: a key is at most %d bytes", n+1, maxKeyBytes)
		}
		raw, err := hex.DecodeString(f[1])
		if err != nil || len(raw) == 0 {
			return nil, fmt.Errorf("line %d: the key must be non-empty hexadecimal with an even number of digits", n+1)
		}
		e := keyEntry(f[0], raw)
		if seen[e] {
			return nil, fmt.Errorf("line %d: the same key is listed twice", n+1)
		}
		seen[e] = true
		if len(out) == maxKeysBatch {
			return nil, fmt.Errorf("a batch holds at most %d keys: split the file", maxKeysBatch)
		}
		out = append(out, e)
	}
	if len(out) == 0 {
		return nil, errors.New("the key file has no keys")
	}
	sort.Strings(out) // the realm takes the lines only in strictly ascending order
	return out, nil
}

// registerPayload mirrors coalkeys.RegisterPayload.
func registerPayload(n int64, entries string) string {
	return "register:" + strconv.FormatInt(n, 10) + ":" + hx(shaH([]byte(entries))) + ":" + hx(kecH([]byte(entries)))
}

func revokePayload(n int64) string { return "revoke:" + strconv.FormatInt(n, 10) }

func keysCommon(name string, args []string) (*common, *int64, *int, string, error) {
	var c common
	fs := c.flags(name)
	batch := fs.Int64("batch", 0, "batch number (Register: coalkeys.BatchCount + 1)")
	leaf := fs.Int("leaf", -1, "one-time leaf 0..62 (never reuse)")
	file := fs.String("keys", "", "file of public keys, one `<algo> <hex>` per line")
	if err := c.parse(fs, args); err != nil {
		return nil, nil, nil, "", err
	}
	explicit := false
	fs.Visit(func(f *flag.Flag) { explicit = explicit || f.Name == "consumer" })
	if !explicit {
		c.consumer = "coalkeys"
	}
	if c.out == "" {
		return nil, nil, nil, "", errors.New(name + " needs --out FILE (the ~44 KB proof does not fit a Windows command line)")
	}
	if *batch < 1 || *batch > 1<<31 {
		return nil, nil, nil, "", errors.New(name + " needs --batch N (1 or more)")
	}
	if err := c.needAddr(); err != nil {
		return nil, nil, nil, "", err
	}
	return &c, batch, leaf, *file, nil
}

func batchCount(ch chainAPI, c *common) (int64, error) {
	ans, err := ch.qeval(c.pkg(), `BatchCount("`+c.addr+`")`)
	if err != nil {
		return 0, fmt.Errorf("could not read BatchCount from %s: %v", c.pkg(), err)
	}
	return qint(ans)
}

func cmdKeys(args []string) error {
	c, batch, leaf, file, err := keysCommon("keys", args)
	if err != nil {
		return err
	}
	if file == "" {
		return errors.New("keys needs --keys FILE")
	}
	st, err := os.Stat(file)
	if err != nil {
		return err
	}
	if st.Size() > int64(maxKeysBatch+2)*(2*maxKeyBytes+100) {
		return errors.New("the key file is too large")
	}
	text, err := os.ReadFile(file)
	if err != nil {
		return err
	}
	entries, err := parseKeyFile(string(text))
	if err != nil {
		return err
	}
	_, rec, err := phrases(false, 1)
	if err != nil {
		return err
	}
	l, ch, err := readySeal(c, rec[0], *leaf)
	if err != nil {
		return err
	}
	bc, err := batchCount(ch, c)
	if err != nil {
		return err
	}
	if bc+1 != *batch {
		return fmt.Errorf("this account has %d batch(es) in coalkeys, so the next one is --batch %d, not %d", bc, bc+1, *batch)
	}
	joined := strings.Join(entries, "\n")
	proof, msg, err := signProof(c, l, c.pkg(), *leaf, registerPayload(*batch, joined), "keys", fmt.Sprintf("register %d keys as batch %d", len(entries), *batch))
	if err != nil {
		return err
	}
	a := []string{c.addr, strconv.Itoa(*leaf), joined, b64(proof)}
	more, err := c.maybeTx(c.addr, c.pkg(), "Register", a, gasRegister(len(entries)))
	if err != nil {
		return err
	}
	kv := [][2]string{{"address", c.addr}, {"batch", strconv.FormatInt(*batch, 10)}, {"keys", strconv.Itoa(len(entries))}, {"message", msg}, {"leaf", strconv.Itoa(*leaf)}}
	for i, e := range entries {
		kv = append(kv, [2]string{"entry " + strconv.Itoa(i+1), e})
	}
	kv = append(kv, [2]string{"warning", "leaf " + strconv.Itoa(*leaf) + " is now spent: never sign another message with it, even if this tx fails to land. Keep coalmine-ledger-*.json with the recovery words"})
	emit(c.asJSON, append(kv, more...))
	return nil
}

func cmdKeysRevoke(args []string) error {
	c, batch, leaf, _, err := keysCommon("keys-revoke", args)
	if err != nil {
		return err
	}
	_, rec, err := phrases(false, 1)
	if err != nil {
		return err
	}
	l, ch, err := readySeal(c, rec[0], *leaf)
	if err != nil {
		return err
	}
	bc, err := batchCount(ch, c)
	if err != nil {
		return err
	}
	if *batch > bc {
		return fmt.Errorf("this account has only %d batch(es) in coalkeys: there is no batch %d to revoke", bc, *batch)
	}
	proof, msg, err := signProof(c, l, c.pkg(), *leaf, revokePayload(*batch), "keys-revoke", fmt.Sprintf("revoke key batch %d", *batch))
	if err != nil {
		return err
	}
	more, err := c.maybeTx(c.addr, c.pkg(), "Revoke", []string{c.addr, strconv.Itoa(*leaf), strconv.FormatInt(*batch, 10), b64(proof)}, gasRevoke)
	if err != nil {
		return err
	}
	emit(c.asJSON, append([][2]string{{"address", c.addr}, {"batch", strconv.FormatInt(*batch, 10)}, {"message", msg}, {"leaf", strconv.Itoa(*leaf)},
		{"warning", "leaf " + strconv.Itoa(*leaf) + " is now spent: never sign another message with it, even if this tx fails to land. A batch can be revoked once"}}, more...))
	return nil
}
