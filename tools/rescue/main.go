// rescue: offline Coalmine rescue CLI. Reads the BIP-39 mnemonic from STDIN only (never args or env),
// never prints it, never touches the network.
//
//	echo "<mnemonic>" | rescue derive --account 0 --index 0
//	echo "<mnemonic>" | rescue lamport-keygen --account 0 --index 0
//	echo "<mnemonic>" | rescue commit   --account 0 --index 0 [--salt HEX]
//	echo "<mnemonic>" | rescue claim    --account 0 --index 0 --salt HEX
//	echo "<mnemonic>" | rescue escalate --account 0 --index 0 --salt HEX
//	echo "<mnemonic>" | rescue spend    --account 0 --index 0 --to g1... --amount N --leaf L --out tx.json
//	rescue attempt --addr g1... --to g1... --amount N --nonce N --priv HEX
package main

import (
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"errors"
	"flag"
	"fmt"
	"io"
	"os"
	"strconv"
	"strings"
)

const usage = `rescue <command> [flags]   (mnemonic on stdin for every command except attempt)

  derive           --account N --index I [--ancestor] [--leaf-priv]   address, account xpub; coin key with --ancestor; leaf key with --leaf-priv (drill only)
  lamport-keygen   --account N --index I                Lamport roots and the bound root32
  commit           --account N --index I [--salt HEX]   commit hash h (random salt printed if omitted)
  claim            --account N --index I --salt HEX     args for Claim (xpub reveal)
  escalate         --account N --index I --salt HEX     args for Escalate (ancestor reveal, secret!)
  spend            --account N --index I --to ADDR --amount UGNOT --leaf L --out FILE
                   [--realm coaldrill|coalmine] [--chain-id onyx-1] [--caller ADDR]
  attempt          --addr ADDR --to ADDR --amount N --nonce N --priv HEX   sign a withdraw message

common: --realm (default coaldrill) --owner (default ` + deployer + `) --chain-id (default onyx-1)
        --json (machine output)  --out FILE (write a gnokey unsigned tx; claim/escalate/commit/spend)
`

var stdin io.Reader = os.Stdin
var stdout io.Writer = os.Stdout
var stderr io.Writer = os.Stderr

func main() {
	if err := run(os.Args[1:]); err != nil {
		fmt.Fprintln(stderr, "error:", err)
		os.Exit(1)
	}
}

type common struct {
	account, index        uint
	realm, owner, chainID string
	salt                  string
	caller, out           string
	asJSON                bool
}

func (c *common) flags(name string) *flag.FlagSet {
	fs := flag.NewFlagSet(name, flag.ContinueOnError)
	fs.SetOutput(stderr)
	fs.UintVar(&c.account, "account", 0, "account number (m/44'/118'/N')")
	fs.UintVar(&c.index, "index", 0, "address index (.../0/I)")
	fs.StringVar(&c.realm, "realm", "coaldrill", "coalmine (production) or coaldrill (drill)")
	fs.StringVar(&c.owner, "owner", deployer, "realm namespace address")
	fs.StringVar(&c.chainID, "chain-id", "onyx-1", "chain id signed into messages")
	fs.StringVar(&c.salt, "salt", "", "32-byte hex salt")
	fs.StringVar(&c.caller, "caller", "", "tx sender (default: the account address)")
	fs.StringVar(&c.out, "out", "", "write unsigned gnokey tx JSON here")
	fs.BoolVar(&c.asJSON, "json", false, "JSON output")
	return fs
}

func readMnemonic() (string, error) {
	b, err := io.ReadAll(io.LimitReader(stdin, 4096))
	if err != nil {
		return "", err
	}
	s := normalizeMnemonic(string(b))
	if s == "" {
		return "", errors.New("no mnemonic on stdin (pipe it in; it is never read from args or env)")
	}
	return s, nil
}

func run(args []string) error {
	if len(args) == 0 || args[0] == "-h" || args[0] == "--help" || args[0] == "help" {
		fmt.Fprint(stdout, usage)
		return nil
	}
	cmd, rest := args[0], args[1:]
	switch cmd {
	case "derive":
		return cmdDerive(rest)
	case "lamport-keygen":
		return cmdLamport(rest)
	case "commit", "claim", "escalate":
		return cmdReveal(cmd, rest)
	case "spend":
		return cmdSpend(rest)
	case "attempt":
		return cmdAttempt(rest)
	}
	return fmt.Errorf("unknown command %q\n\n%s", cmd, usage)
}

func (c *common) keys() (*Keys, error) {
	mn, err := readMnemonic()
	if err != nil {
		return nil, err
	}
	return derive(mn, uint32(c.account), uint32(c.index))
}

func emit(asJSON bool, kv [][2]string) {
	if asJSON {
		m := map[string]string{}
		for _, p := range kv {
			m[p[0]] = p[1]
		}
		b, _ := json.MarshalIndent(m, "", "  ")
		fmt.Fprintln(stdout, string(b))
		return
	}
	for _, p := range kv {
		fmt.Fprintf(stdout, "%-14s %s\n", p[0]+":", p[1])
	}
}

func cmdDerive(args []string) error {
	var c common
	fs := c.flags("derive")
	ancestor := fs.Bool("ancestor", false, "ALSO print the coin-level key m/44'/118' (dangerous)")
	leafPriv := fs.Bool("leaf-priv", false, "ALSO print the leaf private key (only for a throwaway DRILL key you will Publish)")
	if err := fs.Parse(args); err != nil {
		return err
	}
	k, err := c.keys()
	if err != nil {
		return err
	}
	kv := [][2]string{
		{"path", fmt.Sprintf("m/44'/118'/%d'/0/%d", c.account, c.index)},
		{"address", k.Addr},
		{"pub33", hx(k.PubLeaf)},
		{"xpub_pub33", hx(k.XPub)},
		{"xpub_chain32", hx(k.XChain)},
	}
	if *leafPriv {
		fmt.Fprintln(stderr, "!!! --leaf-priv prints the leaf private key. Only for a throwaway DRILL key that is published on purpose.")
		kv = append(kv, [2]string{"priv32", hx(k.Leaf.k[:])})
	}
	if *ancestor {
		fmt.Fprintln(stderr, "!!! WARNING: --ancestor prints the COIN-LEVEL key m/44'/118' (k32, c32).")
		fmt.Fprintln(stderr, "!!! Coin type 118 is SHARED WITH COSMOS: this key controls EVERY account and address of this")
		fmt.Fprintln(stderr, "!!! mnemonic on gno.land AND on Cosmos-family chains. Anyone who sees it can spend all of it.")
		fmt.Fprintln(stderr, "!!! Use it only inside a commit-reveal Escalate; the reveal makes it public by design.")
		kv = append(kv, [2]string{"ancestor_k32", hx(k.Coin.k[:])}, [2]string{"ancestor_c32", hx(k.Coin.c[:])})
	}
	emit(c.asJSON, kv)
	return nil
}

func cmdLamport(args []string) error {
	var c common
	fs := c.flags("lamport-keygen")
	if err := fs.Parse(args); err != nil {
		return err
	}
	k, err := c.keys()
	if err != nil {
		return err
	}
	l := newLamport(k.lamportSeed)
	emit(c.asJSON, [][2]string{
		{"address", k.Addr},
		{"root_sha", hx(l.RootSha)},
		{"root_kec", hx(l.RootKec)},
		{"root32", hx(l.Root32())},
		{"note", "root32 = sha256(root_sha || root_kec); 64 one-time leaves, never sign two messages with one leaf"},
	})
	return nil
}

func parseSalt(s string, mustHave bool) ([]byte, error) {
	if s == "" {
		if mustHave {
			return nil, errors.New("--salt is required (use the one printed by commit)")
		}
		b := make([]byte, 32)
		if _, err := rand.Read(b); err != nil {
			return nil, err
		}
		return b, nil
	}
	b, err := hex.DecodeString(strings.TrimPrefix(s, "0x"))
	if err != nil || len(b) != 32 {
		return nil, errors.New("--salt must be 64 hex characters")
	}
	return b, nil
}

func commitHash(addr string, root32, salt, xpub, xchain []byte) []byte {
	digest := sha(xpub, xchain)
	return sha([]byte(addr), root32, salt, digest)
}

func (c *common) pkg() string { return realmPath(c.owner, c.realm) }

func (c *common) maybeTx(k *Keys, fn string, callArgs []string, gas int64) ([][2]string, error) {
	var kv [][2]string
	argsJSON, _ := json.Marshal(callArgs)
	kv = append(kv, [2]string{"call", c.pkg() + "." + fn}, [2]string{"args_json", string(argsJSON)})
	if c.out != "" {
		caller := c.caller
		if caller == "" {
			caller = k.Addr
		}
		tx, err := makeCallTx(caller, c.pkg(), fn, callArgs, gas)
		if err != nil {
			return nil, err
		}
		if err := os.WriteFile(c.out, tx, 0o600); err != nil {
			return nil, err
		}
		kv = append(kv, [2]string{"tx_file", c.out}, [2]string{"tx_bytes", strconv.Itoa(len(tx))},
			[2]string{"gas_wanted", strconv.FormatInt(gas, 10)})
		fmt.Fprintln(stderr, "sign and broadcast:\n"+signHint(c.out, c.chainID, "https://rpc.onyx.testnets.gno.land:443"))
	}
	return kv, nil
}

func cmdReveal(cmd string, args []string) error {
	var c common
	fs := c.flags(cmd)
	if err := fs.Parse(args); err != nil {
		return err
	}
	salt, err := parseSalt(c.salt, cmd != "commit")
	if err != nil {
		return err
	}
	k, err := c.keys()
	if err != nil {
		return err
	}
	l := newLamport(k.lamportSeed)
	root := l.Root32()
	h := commitHash(k.Addr, root, salt, k.XPub, k.XChain)
	var kv [][2]string
	switch cmd {
	case "commit":
		kv = [][2]string{{"address", k.Addr}, {"root32", hx(root)}, {"salt", hx(salt)}, {"h", hx(h)}}
		more, err := c.maybeTx(k, "Commit", []string{hx(h)}, 20_000_000)
		if err != nil {
			return err
		}
		kv = append(kv, more...)
		fmt.Fprintln(stderr, "keep the salt; wait at least 5 blocks after the commit lands, then run claim (or escalate) with --salt.")
	case "claim":
		a := []string{k.Addr, hx(k.XPub), hx(k.XChain), strconv.Itoa(int(c.index)), hx(root), hx(salt)}
		kv = [][2]string{{"address", k.Addr}, {"h", hx(h)}}
		more, err := c.maybeTx(k, "Claim", a, 1_200_000_000)
		if err != nil {
			return err
		}
		kv = append(kv, more...)
	case "escalate":
		fmt.Fprintln(stderr, "!!! WARNING: Escalate publishes the COIN-LEVEL key m/44'/118' (shared with Cosmos).")
		fmt.Fprintln(stderr, "!!! After it lands, that key is public: treat every address of this mnemonic, on every 118 chain, as burned.")
		a := []string{k.Addr, hx(k.Coin.k[:]), hx(k.Coin.c[:]), strconv.Itoa(int(c.account)), strconv.Itoa(int(c.index)), hx(root), hx(salt)}
		kv = [][2]string{{"address", k.Addr}, {"h", hx(h)}}
		more, err := c.maybeTx(k, "Escalate", a, 1_500_000_000)
		if err != nil {
			return err
		}
		kv = append(kv, more...)
	}
	emit(c.asJSON, kv)
	return nil
}

func cmdSpend(args []string) error {
	var c common
	fs := c.flags("spend")
	to := fs.String("to", "", "recipient g1 address")
	amount := fs.Int64("amount", 0, "ugnot")
	leaf := fs.Int("leaf", -1, "one-time leaf 0..63 (never reuse)")
	if err := fs.Parse(args); err != nil {
		return err
	}
	if *to == "" || *amount <= 0 || *leaf < 0 || *leaf > 63 {
		return errors.New("spend needs --to, --amount > 0, --leaf 0..63")
	}
	if c.out == "" {
		return errors.New("spend needs --out FILE (the ~34 KB arguments do not fit a Windows command line)")
	}
	k, err := c.keys()
	if err != nil {
		return err
	}
	l := newLamport(k.lamportSeed)
	msg := spendMessage(c.chainID, c.pkg(), k.Addr, *to, *amount, *leaf)
	sig, err := l.Sign(*leaf, []byte(msg))
	if err != nil {
		return err
	}
	if !lamportVerify([]byte(msg), *leaf, sig, l.RootSha, l.RootKec) {
		return errors.New("internal error: self-check of the Lamport signature failed")
	}
	a := []string{k.Addr, *to, strconv.FormatInt(*amount, 10), strconv.Itoa(*leaf), hx(sig.Sig), hx(sig.Other),
		hx(sig.PathSha), hx(sig.PathKec), hx(l.RootSha), hx(l.RootKec)}
	caller := c.caller
	if caller == "" {
		caller = k.Addr
	}
	tx, err := makeCallTx(caller, c.pkg(), "SpendLamport", a, 700_000_000)
	if err != nil {
		return err
	}
	if err := os.WriteFile(c.out, tx, 0o600); err != nil {
		return err
	}
	emit(c.asJSON, [][2]string{
		{"address", k.Addr}, {"message", msg}, {"leaf", strconv.Itoa(*leaf)},
		{"tx_file", c.out}, {"tx_bytes", strconv.Itoa(len(tx))},
		{"warning", "leaf " + strconv.Itoa(*leaf) + " is now spent: never sign another message with it, even if this tx fails to land"},
	})
	fmt.Fprintln(stderr, "sign and broadcast:\n"+signHint(c.out, c.chainID, "https://rpc.onyx.testnets.gno.land:443"))
	return nil
}

func cmdAttempt(args []string) error {
	var c common
	fs := c.flags("attempt")
	addr := fs.String("addr", "", "published account address")
	to := fs.String("to", "", "where you want the coins")
	amount := fs.Int64("amount", 0, "ugnot")
	nonce := fs.Int64("nonce", 1, "any number")
	priv := fs.String("priv", "", "the PUBLISHED private key, 64 hex chars (public on purpose)")
	if err := fs.Parse(args); err != nil {
		return err
	}
	if *addr == "" || *to == "" || *amount <= 0 || *priv == "" {
		return errors.New("attempt needs --addr --to --amount --priv")
	}
	pk, err := hex.DecodeString(strings.TrimPrefix(*priv, "0x"))
	if err != nil || len(pk) != 32 {
		return errors.New("--priv must be 64 hex chars")
	}
	var kb [32]byte
	copy(kb[:], pk)
	if got := addrOf(pubOf(kb)); got != *addr {
		return fmt.Errorf("that private key belongs to %s, not %s", got, *addr)
	}
	msg := attemptMessage(c.chainID, *addr, *to, *amount, *nonce)
	sig, err := signRaw(kb, []byte(msg))
	if err != nil {
		return err
	}
	a := []string{*addr, *to, strconv.FormatInt(*amount, 10), strconv.FormatInt(*nonce, 10), hx(sig)}
	argsJSON, _ := json.Marshal(a)
	relay, _ := json.Marshal(map[string]string{"addr": *addr, "to": *to, "amount": strconv.FormatInt(*amount, 10),
		"nonce": strconv.FormatInt(*nonce, 10), "sig64": hx(sig)})
	kv := [][2]string{{"message", msg}, {"sig64", hx(sig)}, {"call", c.pkg() + ".Attempt"}, {"args_json", string(argsJSON)}, {"relayer_body", string(relay)}}
	if c.out != "" {
		caller := c.caller
		if caller == "" {
			return errors.New("attempt --out needs --caller (your own funded address)")
		}
		tx, err := makeCallTx(caller, c.pkg(), "Attempt", a, 2_500_000_000)
		if err != nil {
			return err
		}
		if err := os.WriteFile(c.out, tx, 0o600); err != nil {
			return err
		}
		kv = append(kv, [2]string{"tx_file", c.out})
	}
	emit(c.asJSON, kv)
	return nil
}
