// rescue: offline Coalmine v4 CLI. Reads secret phrases from STDIN only (never args or env), never
// prints them, never touches the network (except the guided "move coins" step, which sends one
// transaction after you type "send").
//
// Two kinds of words are never mixed up:
//
//	WALLET words    the seed phrase of your wallet (Adena). Only needed to PROVE the seed.
//	RECOVERY words  24 NEW words made by `recovery-new`. They make the one-time keys. Nothing else.
//
// Where stdin holds both, the wallet words are the first line and the recovery words the second line.
//
//	rescue recovery-new                                                    24 fresh recovery words
//	echo "<recovery words>" | rescue roots                                  the two Merkle roots
//	echo "<recovery words>" | rescue seal-key --addr g1... [--out tx.json]  args for coalseal.SealWithKey
//	printf '%s\n%s\n' "<wallet>" "<recovery>" | rescue commit    --index I [--salt HEX] [--out tx.json]
//	printf '%s\n%s\n' "<wallet>" "<recovery>" | rescue seal-xpub --index I --salt HEX   [--out tx.json]
//	printf '%s\n%s\n' "<wallet>" "<recovery>" | rescue escalate  --index I --salt HEX   [--out tx.json]
//	printf '%s\n%s\n' "<old recovery>" "<new recovery>" | rescue rotate --addr g1... --leaf L --epoch E --out tx.json
//	echo "<recovery words>" | rescue authorize --addr g1... --consumer NAME --payload TEXT --leaf L --epoch E
//	echo "<recovery words>" | rescue spend --addr g1... --consumer coalvault --to g1... --amount N --leaf L --epoch E --out tx.json
//	echo "<wallet words>"   | rescue derive --account N --index I [--ancestor]
package main

import (
	"crypto/rand"
	"encoding/base64"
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

const usage = `rescue <command> [flags]   (secret phrases on stdin, never in arguments)

  (no command, in a terminal or by double-click)   guided mode: one question at a time

  recovery-new     make 24 NEW recovery words (not your wallet phrase). Write them down offline.
  roots            recovery words on stdin: the SHA-256 and Keccak-256 Merkle roots of 64 one-time keys
  seal-key         recovery words: args for coalseal.SealWithKey (one click from the wallet; reveals nothing about the seed)
  commit           wallet line + recovery line: commit hash h  -> coalseal.Commit
  seal-xpub        wallet + recovery, --salt: args for coalseal.SealWithXpub (xpub proof; must be sent BY the account)  (alias: seal)
  escalate         wallet + recovery, --salt: args for coalseal.Escalate (REVEALS the m/44'/118' key!)
  rotate           old recovery line + new recovery line, --addr --leaf --epoch: args for coalseal.Rotate
  authorize        recovery words, --addr --consumer --payload --leaf --epoch: one-time proof for coalseal.Authorize (base64)
  spend            recovery words, --addr --consumer coalvault|coaltips --to --amount --leaf --epoch --out: unsigned MsgCall
                   of Spend / Withdraw; the proof is ~44 KB of base64, so use --out
  derive           wallet words: address, account xpub; coin key with --ancestor

common: --registry (default coalseal) --consumer (default coalvault) --owner (default ` + deployer + `)
        --chain-id (default onyx-1; gnoland-1 for mainnet) --remote RPC --json --out FILE (unsigned gnokey tx)
        --addr G (the sealed account) --epoch E (rotations done so far; see SealInfo, default 0)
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
	account, index           uint
	consumer, registry, owner string
	chainID, remote          string
	salt, payload, kind      string
	addr, caller, out        string
	epoch                    int
	asJSON                   bool
}

func (c *common) flags(name string) *flag.FlagSet {
	fs := flag.NewFlagSet(name, flag.ContinueOnError)
	fs.SetOutput(stderr)
	fs.UintVar(&c.account, "account", 0, "account number (m/44'/118'/N')")
	fs.UintVar(&c.index, "index", 0, "address index (.../0/I)")
	fs.StringVar(&c.consumer, "consumer", "coalvault", "consumer realm: coalvault, coaltips, or a full gno.land/r/... path")
	fs.StringVar(&c.registry, "registry", "coalseal", "the coalseal registry realm name or full path")
	fs.StringVar(&c.remote, "remote", defaultRemote, "RPC endpoint used in the sign hint")
	fs.StringVar(&c.payload, "payload", "", "payload text signed by authorize")
	fs.StringVar(&c.owner, "owner", deployer, "realm namespace address")
	fs.StringVar(&c.chainID, "chain-id", "onyx-1", "chain id signed into messages")
	fs.StringVar(&c.salt, "salt", "", "32-byte hex salt")
	fs.StringVar(&c.kind, "kind", "xpub", "commit: which tier the Commit transaction is for (xpub or ancestor)")
	fs.StringVar(&c.addr, "addr", "", "the sealed account (g1...)")
	fs.IntVar(&c.epoch, "epoch", 0, "rotations the seal has had (coalseal.Epoch)")
	fs.StringVar(&c.caller, "caller", "", "tx sender (default: the account address)")
	fs.StringVar(&c.out, "out", "", "write unsigned gnokey tx JSON here")
	fs.BoolVar(&c.asJSON, "json", false, "JSON output")
	return fs
}

// readLines returns the non-empty lines of stdin (at most 8 KB), each normalized.
func readLines() ([]string, error) {
	b, err := io.ReadAll(io.LimitReader(stdin, 8192))
	if err != nil {
		return nil, err
	}
	var out []string
	for _, l := range strings.Split(string(b), "\n") {
		if s := normalizeMnemonic(l); s != "" {
			out = append(out, s)
		}
	}
	return out, nil
}

// phrases reads the secret lines a command needs: first wallet words (if wallet), then n recovery phrases.
func phrases(wallet bool, n int) (walletWords string, recovery []string, err error) {
	lines, err := readLines()
	if err != nil {
		return "", nil, err
	}
	need := n
	if wallet {
		need++
	}
	if len(lines) != need {
		what := "recovery words (24 words)"
		if wallet {
			what = "the wallet phrase, then the recovery words (one line each)"
		}
		if n == 2 {
			what = "the old recovery words, then the new recovery words (one line each)"
		}
		return "", nil, fmt.Errorf("expected %d line(s) on stdin: %s (it is never read from args or env); got %d", need, what, len(lines))
	}
	if wallet {
		walletWords, lines = lines[0], lines[1:]
	}
	for _, l := range lines {
		if _, err := recoverySeed(l); err != nil {
			return "", nil, fmt.Errorf("recovery words: %v", err)
		}
		if walletWords != "" && l == walletWords {
			return "", nil, errors.New("the recovery words must be NEW words, not your wallet's seed phrase")
		}
	}
	if len(lines) == 2 && lines[0] == lines[1] {
		return "", nil, errors.New("the new recovery words must differ from the old ones")
	}
	return walletWords, lines, nil
}

func lamportOf(words string) (*Lamport, error) {
	seed, err := recoverySeed(words)
	if err != nil {
		return nil, err
	}
	return newLamport(seed)
}

func run(args []string) error {
	if (len(args) == 0 && stdinIsTerminal()) || (len(args) > 0 && (args[0] == "wizard" || args[0] == "guide")) {
		return wizard()
	}
	if len(args) == 0 || args[0] == "-h" || args[0] == "--help" || args[0] == "help" {
		fmt.Fprint(stdout, usage)
		return nil
	}
	cmd, rest := args[0], args[1:]
	switch cmd {
	case "recovery-new":
		return cmdRecoveryNew(rest)
	case "derive":
		return cmdDerive(rest)
	case "roots", "lamport-keygen":
		return cmdRoots(rest)
	case "seal-key":
		return cmdSealKey(rest)
	case "commit", "seal-xpub", "seal", "claim", "escalate":
		if cmd == "seal" || cmd == "claim" {
			cmd = "seal-xpub"
		}
		return cmdReveal(cmd, rest)
	case "rotate":
		return cmdRotate(rest)
	case "authorize":
		return cmdAuthorize(rest)
	case "spend":
		return cmdSpend(rest)
	case "vectors":
		return cmdVectors(rest)
	}
	return fmt.Errorf("unknown command %q\n\n%s", cmd, usage)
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

func resolve(owner, name string) string {
	if strings.HasPrefix(name, "gno.land/") {
		return name
	}
	return realmPath(owner, name)
}

func (c *common) pkg() string         { return resolve(c.owner, c.consumer) }
func (c *common) registryPkg() string { return resolve(c.owner, c.registry) }

func (c *common) needAddr() error {
	if c.addr == "" || !strings.HasPrefix(c.addr, "g1") {
		return errors.New("--addr G (the sealed account address) is required")
	}
	return nil
}

func (c *common) maybeTx(from, pkg, fn string, callArgs []string, gas int64) ([][2]string, error) {
	var kv [][2]string
	if fn != "Rotate" && fn != "Spend" && fn != "Withdraw" { // the proof is ~44 KB: keep it out of the console
		argsJSON, _ := json.Marshal(callArgs)
		kv = append(kv, [2]string{"call", pkg + "." + fn}, [2]string{"args_json", string(argsJSON)})
	} else {
		kv = append(kv, [2]string{"call", pkg + "." + fn})
	}
	if c.out != "" {
		caller := c.caller
		if caller == "" {
			caller = from
		}
		tx, err := makeCallTx(caller, pkg, fn, callArgs, gas)
		if err != nil {
			return nil, err
		}
		if err := os.WriteFile(c.out, tx, 0o600); err != nil {
			return nil, err
		}
		kv = append(kv, [2]string{"tx_file", c.out}, [2]string{"tx_bytes", strconv.Itoa(len(tx))},
			[2]string{"gas_wanted", strconv.FormatInt(gas, 10)})
		fmt.Fprintln(stderr, "sign and broadcast:\n"+signHint(c.out, c.chainID, c.remote))
	}
	return kv, nil
}

const (
	gasCommit  = 30_000_000
	gasSealKey = 30_000_000
	gasXpub    = 1_200_000_000
	gasEscal   = 1_500_000_000
	gasProof   = 150_000_000 // Rotate, Spend, Withdraw: measured 15-20M plus package load
)

func cmdRecoveryNew(args []string) error {
	var c common
	fs := c.flags("recovery-new")
	if err := fs.Parse(args); err != nil {
		return err
	}
	w, err := newRecoveryWords()
	if err != nil {
		return err
	}
	l, err := lamportOf(w)
	if err != nil {
		return err
	}
	emit(c.asJSON, [][2]string{
		{"recovery_words", w},
		{"root_sha", hx(l.RootSha)},
		{"root_kec", hx(l.RootKec)},
		{"note", "24 NEW words. Write them on paper, offline. They are NOT your wallet phrase; never type them into a website."},
	})
	return nil
}

func cmdDerive(args []string) error {
	var c common
	fs := c.flags("derive")
	ancestor := fs.Bool("ancestor", false, "ALSO print the coin-level key m/44'/118' (dangerous)")
	if err := fs.Parse(args); err != nil {
		return err
	}
	lines, err := readLines()
	if err != nil {
		return err
	}
	if len(lines) != 1 {
		return errors.New("no wallet phrase on stdin (pipe it in; it is never read from args or env)")
	}
	k, err := derive(lines[0], uint32(c.account), uint32(c.index))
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
	if *ancestor {
		fmt.Fprintln(stderr, "!!! WARNING: --ancestor prints the COIN-LEVEL key m/44'/118' (k32, c32).")
		fmt.Fprintln(stderr, "!!! Coin type 118 is SHARED WITH COSMOS: this key controls EVERY account and address of this")
		fmt.Fprintln(stderr, "!!! phrase on gno.land AND on Cosmos-family chains. Anyone who sees it can spend all of it.")
		fmt.Fprintln(stderr, "!!! Use it only inside a commit-reveal Escalate; the reveal makes it public by design.")
		kv = append(kv, [2]string{"ancestor_k32", hx(k.Coin.k[:])}, [2]string{"ancestor_c32", hx(k.Coin.c[:])})
	}
	emit(c.asJSON, kv)
	return nil
}

func cmdRoots(args []string) error {
	var c common
	fs := c.flags("roots")
	if err := fs.Parse(args); err != nil {
		return err
	}
	_, rec, err := phrases(false, 1)
	if err != nil {
		return err
	}
	l, err := lamportOf(rec[0])
	if err != nil {
		return err
	}
	emit(c.asJSON, [][2]string{
		{"root_sha", hx(l.RootSha)},
		{"root_kec", hx(l.RootKec)},
		{"note", "the two Merkle roots of 64 one-time keys (SHA-256 tree and Keccak-256 tree); never sign two messages with one leaf"},
	})
	return nil
}

func cmdSealKey(args []string) error {
	var c common
	fs := c.flags("seal-key")
	if err := fs.Parse(args); err != nil {
		return err
	}
	_, rec, err := phrases(false, 1)
	if err != nil {
		return err
	}
	l, err := lamportOf(rec[0])
	if err != nil {
		return err
	}
	kv := [][2]string{{"root_sha", hx(l.RootSha)}, {"root_kec", hx(l.RootKec)}}
	if c.out != "" {
		if err := c.needAddr(); err != nil {
			return err
		}
	}
	more, err := c.maybeTx(c.addr, c.registryPkg(), "SealWithKey", []string{hx(l.RootSha), hx(l.RootKec)}, gasSealKey)
	if err != nil {
		return err
	}
	fmt.Fprintln(stderr, "SealWithKey seals the account that SENDS it. It becomes final after K blocks; if someone sealed first, answer with seal-xpub inside the window.")
	emit(c.asJSON, append(kv, more...))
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
	b, err := hex.DecodeString(s)
	if err != nil || len(b) != 32 {
		return nil, errors.New("--salt must be 64 hex characters")
	}
	return b, nil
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
	wallet, rec, err := phrases(true, 1)
	if err != nil {
		return err
	}
	k, err := derive(wallet, uint32(c.account), uint32(c.index))
	if err != nil {
		return err
	}
	l, err := lamportOf(rec[0])
	if err != nil {
		return err
	}
	hX := commitHashXpub(k.Addr, l.RootSha, l.RootKec, salt, k.XPub, k.XChain)
	hA := commitHashAncestor(k.Addr, l.RootSha, l.RootKec, salt, k.Coin.k[:], k.Coin.c[:], uint32(c.account), uint32(c.index))
	h := hX
	if cmd == "escalate" || c.kind == "ancestor" {
		h = hA
	}
	q := c.registryPkg()
	var kv [][2]string
	switch cmd {
	case "commit":
		kv = [][2]string{{"address", k.Addr}, {"root_sha", hx(l.RootSha)}, {"root_kec", hx(l.RootKec)}, {"salt", hx(salt)}, {"h_xpub", hx(hX)}, {"h_ancestor", hx(hA)}, {"h", hx(h)}}
		if c.kind != "xpub" && c.kind != "ancestor" {
			return errors.New("--kind must be xpub or ancestor")
		}
		more, err := c.maybeTx(k.Addr, q, "Commit", []string{hx(h)}, gasCommit)
		if err != nil {
			return err
		}
		kv = append(kv, more...)
		fmt.Fprintln(stderr, "keep the salt; wait at least 5 blocks after the commit lands, then run seal-xpub with --salt. Each tier has its OWN commit: h_xpub for seal-xpub, h_ancestor for escalate (commit it with --kind ancestor, ONLY if you may need the last resort).")
	case "seal-xpub":
		fmt.Fprintln(stderr, "note: SealWithXpub must be SENT BY the account itself (--caller defaults to it): the key signs the tx, the seed supplies the xpub.")
		a := []string{k.Addr, hx(k.XPub), hx(k.XChain), strconv.Itoa(int(c.index)), hx(l.RootSha), hx(l.RootKec), hx(salt)}
		kv = [][2]string{{"address", k.Addr}, {"h", hx(h)}}
		more, err := c.maybeTx(k.Addr, q, "SealWithXpub", a, gasXpub)
		if err != nil {
			return err
		}
		kv = append(kv, more...)
	case "escalate":
		fmt.Fprintln(stderr, "!!! WARNING: Escalate publishes the COIN-LEVEL key m/44'/118' (shared with Cosmos).")
		fmt.Fprintln(stderr, "!!! After it lands, that key is public: EVERY other account of this phrase, gno.land addresses included and Cosmos Hub, Osmosis and the rest too,")
		fmt.Fprintln(stderr, "!!! can be sealed by strangers and drained. Move the coins out of all of them FIRST.")
		a := []string{k.Addr, hx(k.Coin.k[:]), hx(k.Coin.c[:]), strconv.Itoa(int(c.account)), strconv.Itoa(int(c.index)), hx(l.RootSha), hx(l.RootKec), hx(salt)}
		kv = [][2]string{{"address", k.Addr}, {"h", hx(h)}}
		more, err := c.maybeTx(k.Addr, q, "Escalate", a, gasEscal)
		if err != nil {
			return err
		}
		kv = append(kv, more...)
	}
	emit(c.asJSON, kv)
	return nil
}

// signProof signs payload with leaf under l's roots for the (registry, consumer, addr, epoch) context and
// self-checks it. It returns the proof bytes and the signed message.
func signProof(c *common, l *Lamport, consumerPath string, leaf int, payload string) ([]byte, string, error) {
	if c.addr == "" {
		return nil, "", errors.New("--addr G is required")
	}
	if leaf < 0 || leaf >= lLeaves {
		return nil, "", errors.New("--leaf must be 0..62 (63 is reserved for rotate)")
	}
	isRotate := consumerPath == c.registryPkg() && strings.HasPrefix(payload, "rotate:")
	if (leaf == rotateLeaf) != isRotate {
		return nil, "", errors.New("leaf 63 is reserved for rotate, and rotate must use it")
	}
	if len(payload) > maxPayload {
		return nil, "", errors.New("payload too long (max 1024 bytes)")
	}
	if c.epoch < 0 {
		return nil, "", errors.New("--epoch must be >= 0")
	}
	msg := authMessage(c.chainID, c.registryPkg(), consumerPath, c.addr, hx(l.RootSha), hx(l.RootKec), c.epoch, leaf, payload)
	proof, err := l.Sign(leaf, []byte(msg))
	if err != nil {
		return nil, "", err
	}
	if !lamportVerify([]byte(msg), leaf, proof, l.RootSha, l.RootKec) {
		return nil, "", errors.New("internal error: self-check of the Lamport signature failed")
	}
	return proof, msg, nil
}

func b64(b []byte) string { return base64.StdEncoding.EncodeToString(b) }

func cmdRotate(args []string) error {
	var c common
	fs := c.flags("rotate")
	if err := fs.Parse(args); err != nil {
		return err
	}
	leaf := new(int)
	*leaf = rotateLeaf // the one-time leaf reserved for Rotate
	if err := c.needAddr(); err != nil {
		return err
	}
	_, rec, err := phrases(false, 2)
	if err != nil {
		return err
	}
	old, err := lamportOf(rec[0])
	if err != nil {
		return err
	}
	nw, err := lamportOf(rec[1])
	if err != nil {
		return err
	}
	proof, msg, err := signProof(&c, old, c.registryPkg(), *leaf, rotatePayload(hx(nw.RootSha), hx(nw.RootKec)))
	if err != nil {
		return err
	}
	a := []string{c.addr, hx(nw.RootSha), hx(nw.RootKec), strconv.Itoa(*leaf), b64(proof)}
	kv := [][2]string{{"address", c.addr}, {"message", msg}, {"new_root_sha", hx(nw.RootSha)}, {"new_root_kec", hx(nw.RootKec)},
		{"warning", "leaf " + strconv.Itoa(*leaf) + " of the old roots is now spent; the new roots start with 64 fresh leaves"}}
	more, err := c.maybeTx(c.addr, c.registryPkg(), "Rotate", a, gasProof)
	if err != nil {
		return err
	}
	emit(c.asJSON, append(kv, more...))
	return nil
}

// cmdAuthorize prints a one-time proof for coalseal.Authorize over an arbitrary payload.
func cmdAuthorize(args []string) error {
	var c common
	fs := c.flags("authorize")
	leaf := fs.Int("leaf", -1, "one-time leaf 0..63 (never reuse)")
	if err := fs.Parse(args); err != nil {
		return err
	}
	if c.payload == "" {
		return errors.New("authorize needs --payload TEXT")
	}
	_, rec, err := phrases(false, 1)
	if err != nil {
		return err
	}
	l, err := lamportOf(rec[0])
	if err != nil {
		return err
	}
	proof, msg, err := signProof(&c, l, c.pkg(), *leaf, c.payload)
	if err != nil {
		return err
	}
	kv := [][2]string{{"address", c.addr}, {"message", msg}, {"leaf", strconv.Itoa(*leaf)}, {"proof_base64", b64(proof)},
		{"warning", "leaf " + strconv.Itoa(*leaf) + " is now spent: never sign another message with it"}}
	if c.out != "" {
		if err := os.WriteFile(c.out, []byte(b64(proof)), 0o600); err != nil {
			return err
		}
		kv = append(kv, [2]string{"proof_file", c.out})
	}
	emit(c.asJSON, kv)
	return nil
}

// consumerSpec describes how a known consumer realm builds its payload and call.
type consumerSpec struct {
	fn      string
	payload func(to string, amount int64) string
}

var consumers = map[string]consumerSpec{
	"coalvault": {"Spend", spendPayload},
	"coaltips":  {"Withdraw", withdrawPayload},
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
	if *to == "" || *amount <= 0 {
		return errors.New("spend needs --to and --amount > 0")
	}
	if c.out == "" {
		return errors.New("spend needs --out FILE (the ~44 KB proof does not fit a Windows command line)")
	}
	name := c.consumer[strings.LastIndex(c.consumer, "/")+1:]
	spec, ok := consumers[name]
	if !ok {
		return errors.New("spend knows --consumer coalvault or coaltips; use authorize for other realms")
	}
	if err := c.needAddr(); err != nil {
		return err
	}
	_, rec, err := phrases(false, 1)
	if err != nil {
		return err
	}
	l, err := lamportOf(rec[0])
	if err != nil {
		return err
	}
	fn, a, msg, err := spendCall(&c, l, spec, *to, *amount, *leaf)
	if err != nil {
		return err
	}
	more, err := c.maybeTx(c.addr, c.pkg(), fn, a, gasProof)
	if err != nil {
		return err
	}
	emit(c.asJSON, append([][2]string{{"address", c.addr}, {"message", msg}, {"leaf", strconv.Itoa(*leaf)},
		{"warning", "leaf " + strconv.Itoa(*leaf) + " is now spent: never sign another message with it, even if this tx fails to land"}}, more...))
	return nil
}

// spendCall signs one spend of amount ugnot to `to` with leaf and returns the consumer function, its
// five arguments (addr, to, amount, leaf, proof base64) and the signed message.
func spendCall(c *common, l *Lamport, spec consumerSpec, to string, amount int64, leaf int) (string, []string, string, error) {
	proof, msg, err := signProof(c, l, c.pkg(), leaf, spec.payload(to, amount))
	if err != nil {
		return "", nil, "", err
	}
	return spec.fn, []string{c.addr, to, strconv.FormatInt(amount, 10), strconv.Itoa(leaf), b64(proof)}, msg, nil
}
