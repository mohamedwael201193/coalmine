package main

// The guided mode: what a person gets by double-clicking rescue (or running it with no arguments in a
// terminal). It asks one plain question at a time, reads secrets with echo off, lets the person pick
// their address from a list instead of knowing about indexes, keeps the salt for the seed proof in a
// file next to the tool, and copies the exact output the website expects to the clipboard. It calls
// the same code as the CLI commands (`--json`), so the two can never disagree.

import (
	"bufio"
	"bytes"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strconv"
	"strings"
	"time"

	"golang.org/x/term"
)

const wizardAddrs = 5 // how many addresses of the seed to list (Adena account 1 .. 5)

// wizardSearch is how far the tool looks when the user pastes an address that is not in the list.
const wizardSearch = 100

// wizNet is the network the person picked at the start of the guided mode. Every command the wizard runs
// gets it as --net, so the chain id, the RPC and the waiting time always belong together.
var wizNet *network

// chosenNet is the network picked in the wizard; the Onyx testnet only for code that runs without the
// wizard's question (the tests).
func chosenNet() network {
	if wizNet != nil {
		return *wizNet
	}
	n, _ := netByKey("onyx")
	return n
}

// netLine is shown in every confirmation so nobody signs for a network they did not mean.
func netLine() string {
	n := chosenNet()
	return "Network: " + n.String() + ", " + n.coins + "."
}

// askNetwork asks which network the account is on. There is no default: an empty answer asks again.
func askNetwork() error {
	fmt.Fprintln(stdout, "Which network is your account on?")
	fmt.Fprintln(stdout, "  1  Mainnet         (gnoland-1, real GNOT; a new seal becomes final after about 24 hours)")
	fmt.Fprintln(stdout, "  2  Testnet Onyx    (onyx-1, test GNOT with no value; a new seal becomes final after about 3 minutes)")
	for {
		a, err := ask("Type 1 or 2, then press Enter: ")
		if err != nil {
			return err
		}
		key := map[string]string{"1": "mainnet", "2": "onyx"}[a]
		if key == "" {
			continue
		}
		n, _ := netByKey(key)
		wizNet = &n
		fmt.Fprintln(stdout, netLine())
		fmt.Fprintln(stdout)
		return nil
	}
}

var (
	lineIn    *bufio.Reader
	readSeed  = defaultReadSeed
	clipboard = copyClipboard
	saltDir   = defaultSaltDir
	pauseExit = true
)

func in() *bufio.Reader {
	if lineIn == nil {
		lineIn = bufio.NewReader(stdin)
	}
	return lineIn
}

func ask(q string) (string, error) {
	fmt.Fprint(stdout, q)
	s, err := in().ReadString('\n')
	if err != nil && !(errors.Is(err, io.EOF) && s != "") {
		return "", err
	}
	return strings.TrimSpace(s), nil
}

func stdinIsTerminal() bool {
	f, ok := stdin.(*os.File)
	return ok && term.IsTerminal(int(f.Fd()))
}

func defaultReadSeed() (string, error) {
	if f, ok := stdin.(*os.File); ok && term.IsTerminal(int(f.Fd())) {
		b, err := term.ReadPassword(int(f.Fd()))
		fmt.Fprintln(stdout)
		return string(b), err
	}
	s, err := in().ReadString('\n')
	if err != nil && !(errors.Is(err, io.EOF) && s != "") {
		return "", err
	}
	return s, nil
}

func defaultSaltDir() string {
	if exe, err := os.Executable(); err == nil {
		if d := filepath.Dir(exe); writable(d) {
			return d
		}
	}
	if wd, err := os.Getwd(); err == nil {
		return wd
	}
	return "."
}

func writable(dir string) bool {
	f, err := os.CreateTemp(dir, ".rescue-w-*")
	if err != nil {
		return false
	}
	name := f.Name()
	f.Close()
	os.Remove(name)
	return true
}

func copyClipboard(s string) bool {
	var cands [][]string
	switch runtime.GOOS {
	case "windows":
		cands = [][]string{{"clip"}}
	case "darwin":
		cands = [][]string{{"pbcopy"}}
	default:
		cands = [][]string{{"wl-copy"}, {"xclip", "-selection", "clipboard"}, {"xsel", "--clipboard", "--input"}}
	}
	for _, c := range cands {
		if _, err := exec.LookPath(c[0]); err != nil {
			continue
		}
		cmd := exec.Command(c[0], c[1:]...)
		cmd.Stdin = strings.NewReader(s)
		if cmd.Run() == nil {
			return true
		}
	}
	return false
}

type saltFile struct {
	Address   string `json:"address"`
	Salt      string `json:"salt"`
	H         string `json:"h"`
	Committed string `json:"made_at"`
	Note      string `json:"note"`
}

func saltPath(addr string) string { return filepath.Join(saltDir(), "coalmine-seal-"+addr+".json") }

// runCaptured runs one of the CLI commands with secretLines as its stdin and returns its JSON output.
func runCaptured(secretLines []string, args ...string) (map[string]string, string, error) {
	oi, oo, oe := stdin, stdout, stderr
	var o, e bytes.Buffer
	stdin, stdout, stderr = strings.NewReader(strings.Join(secretLines, "\n")+"\n"), &o, &e
	if wizNet != nil && len(args) > 0 { // the command gets the network the person picked
		args = append([]string{args[0], "--net", wizNet.key}, args[1:]...)
	}
	err := run(args)
	stdin, stdout, stderr = oi, oo, oe
	if err != nil {
		return nil, "", err
	}
	m := map[string]string{}
	if err := json.Unmarshal(o.Bytes(), &m); err != nil {
		return nil, "", err
	}
	return m, strings.TrimSpace(o.String()), nil
}

// readRecovery asks for the 24 recovery words, with echo off.
func readRecovery(what string) (string, error) {
	for tries := 0; tries < 3; tries++ {
		fmt.Fprintln(stdout)
		fmt.Fprintln(stdout, "Type or paste your "+what+" (24 words), then press Enter. Nothing will appear while you type.")
		fmt.Fprint(stdout, "> ")
		raw, err := readSeed()
		if err != nil {
			return "", err
		}
		w := normalizeMnemonic(raw)
		if _, e := recoverySeed(w); e == nil {
			return w, nil
		} else {
			fmt.Fprintf(stdout, "Those were not accepted: %v.\n", e)
		}
	}
	return "", errors.New("the recovery words were not accepted three times; nothing was made")
}

// pickAccount reads the wallet phrase and lets the person pick the address to protect.
func pickAccount() (mn string, keys []*Keys, idx int, err error) {
	idx = -1
	for round := 0; idx < 0; round++ {
		if round == 3 {
			return "", nil, 0, errors.New("no account was picked; nothing was made")
		}
		for tries := 0; ; tries++ {
			fmt.Fprintln(stdout)
			fmt.Fprintln(stdout, "Type or paste your WALLET seed phrase (12 or 24 words), then press Enter.")
			fmt.Fprintln(stdout, "Nothing will appear while you type. That is on purpose.")
			fmt.Fprint(stdout, "> ")
			raw, err := readSeed()
			if err != nil {
				return "", nil, 0, err
			}
			mn = normalizeMnemonic(raw)
			keys = keys[:0]
			var derr error
			for i := 0; i < wizardAddrs; i++ {
				k, e := derive(mn, 0, uint32(i))
				if e != nil {
					derr = e
					break
				}
				keys = append(keys, k)
			}
			if derr == nil {
				break
			}
			fmt.Fprintf(stdout, "That seed phrase was not accepted (%d words read). Check the spelling and the word order.\n", len(strings.Fields(mn)))
			if tries == 2 {
				return "", nil, 0, errors.New("the seed phrase was not accepted three times; nothing was made")
			}
		}
		fmt.Fprintln(stdout)
		fmt.Fprintln(stdout, "Which of these is the Adena account you want to protect? Compare it with the address Adena shows.")
		for i, k := range keys {
			label := "your first account"
			if i > 0 {
				label = fmt.Sprintf("account added #%d", i)
			}
			fmt.Fprintf(stdout, "  %d  %s   (%s)\n", i+1, k.Addr, label)
		}
		fmt.Fprintln(stdout, "Not in the list? Paste the address Adena shows instead, and the tool looks further.")
		for idx < 0 {
			a, err := ask(fmt.Sprintf("Type 1 to %d, or paste the address, then press Enter: ", len(keys)))
			if err != nil {
				return "", nil, 0, err
			}
			if n, e := strconv.Atoi(a); e == nil && n >= 1 && n <= len(keys) {
				idx = n - 1
				break
			}
			if !strings.HasPrefix(a, "g1") {
				continue
			}
			found, ferr := findIndex(mn, a, &keys)
			if ferr != nil {
				return "", nil, 0, ferr
			}
			if found >= 0 {
				idx = found
				fmt.Fprintf(stdout, "Found it: %s (account added #%d).\n", a, found)
				break
			}
			fmt.Fprintln(stdout)
			fmt.Fprintf(stdout, "%s does not come from this seed phrase (checked its first %d accounts).\n", a, wizardSearch)
			fmt.Fprintln(stdout, "- If you made it with Create new wallet in Adena, it has its own seed phrase. Type that one next.")
			fmt.Fprintln(stdout, "- If you added it with Import private key, it has no seed phrase, so only a key seal is possible for it (choice 2).")
			break
		}
	}
	return mn, keys, idx, nil
}

func wizard() (err error) {
	defer func() {
		if err != nil {
			fmt.Fprintln(stdout, "\nSomething went wrong:", err)
			err = nil
		}
		if pauseExit {
			fmt.Fprint(stdout, "\nPress Enter to close this window.")
			in().ReadString('\n')
		}
	}()

	fmt.Fprintln(stdout, "Coalmine rescue (v4)")
	fmt.Fprintln(stdout, "This tool works offline. Your secret words stay on this computer and are never saved or sent.")
	fmt.Fprintln(stdout, "There are two kinds of words. Your WALLET phrase is the one Adena gave you. RECOVERY words are 24 NEW words made here;")
	fmt.Fprintln(stdout, "they make the quantum-safe one-time keys. Never type either into a website.")
	fmt.Fprintln(stdout)
	if err = askNetwork(); err != nil {
		return err
	}
	fmt.Fprintln(stdout, "What do you want to do?")
	fmt.Fprintln(stdout, "  1  Make my recovery words           (do this first, then write them on paper)")
	fmt.Fprintln(stdout, "  2  Seal my account, one click       (shows the two roots to paste into the site's Seal box)")
	fmt.Fprintln(stdout, "  3  Someone sealed first: Commit     (prove my seed, step 1)")
	fmt.Fprintln(stdout, "  4  Someone sealed first: Seal       (prove my seed, step 2, after the commit landed)")
	fmt.Fprintln(stdout, "  5  Escalate                         (last resort: it burns this seed, read the warning)")
	fmt.Fprintln(stdout, "  6  Move coins out                   (from my vault or tip jar, with a one-time key)")
	fmt.Fprintln(stdout, "  7  Rotate to new recovery words     (when the keys are nearly used up)")
	step := ""
	for len(step) != 1 || step < "1" || step > "7" {
		if step, err = ask("Type 1 to 7, then press Enter: "); err != nil {
			return err
		}
	}

	switch step {
	case "1":
		out, _, err := runCaptured(nil, "recovery-new", "--json")
		if err != nil {
			return err
		}
		fmt.Fprintln(stdout)
		fmt.Fprintln(stdout, "Your 24 recovery words (write them on paper now, in this order, and keep the paper offline):")
		fmt.Fprintln(stdout)
		fmt.Fprintln(stdout, "  "+out["recovery_words"])
		fmt.Fprintln(stdout)
		fmt.Fprintln(stdout, "They are shown once and are not saved. They are NOT your wallet phrase. Lose them and you cannot sign;")
		fmt.Fprintln(stdout, "anyone who has them can sign for your sealed account. Next, run this tool again and choose 2.")
		return nil
	case "2":
		// the roots belong to one account: the wallet phrase tells which one
		mn, keys, idx, err := pickAccount()
		if err != nil {
			return err
		}
		rec, err := readRecovery("recovery words")
		if err != nil {
			return err
		}
		if rec == mn {
			return errors.New("the recovery words must be NEW words, not your wallet phrase")
		}
		_, text, err := runCaptured([]string{rec}, "roots", "--addr", keys[idx].Addr, "--json")
		if err != nil {
			return err
		}
		showAndCopy(text)
		fmt.Fprintln(stdout, netLine(), "Adena must be on the same network.")
		fmt.Fprintln(stdout, "Now go back to the site: Seal. Paste the two roots into the boxes and press Seal. Adena sends it from your account.")
		fmt.Fprintln(stdout, "It reveals nothing about your wallet phrase. It becomes final after", chosenNet().window, "on "+chosenNet().label+": watch your account until then.")
		return nil
	case "6":
		mn, keys, idx, err := pickAccount()
		if err != nil {
			return err
		}
		rec, err := readRecovery("recovery words")
		if err != nil {
			return err
		}
		return moveCoins(mn, rec, keys[idx], idx)
	case "7":
		return wizardRotate()
	}

	// steps 3, 4, 5 prove the seed
	mn, keys, idx, err := pickAccount()
	if err != nil {
		return err
	}
	addr := keys[idx].Addr
	rec, err := readRecovery("recovery words")
	if err != nil {
		return err
	}
	if rec == mn {
		return errors.New("the recovery words must be NEW words, not your wallet phrase")
	}
	lines := []string{mn, rec}
	base := []string{"--account", "0", "--index", strconv.Itoa(idx), "--json"}

	var out map[string]string
	var text string
	switch step {
	case "3":
		if b, rerr := os.ReadFile(saltPath(addr)); rerr == nil {
			var sf saltFile
			if json.Unmarshal(b, &sf) == nil && sf.Salt != "" {
				fmt.Fprintln(stdout, "\nYou already made a commit for this address ("+sf.Committed+").")
				fmt.Fprintln(stdout, "If it landed on chain, you only need step 4. A new commit gives a new salt and the old one stops working.")
				a, err := ask("Make a new commit anyway? Type yes, or press Enter to stop: ")
				if err != nil {
					return err
				}
				if !strings.EqualFold(a, "yes") && !strings.EqualFold(a, "y") {
					fmt.Fprintln(stdout, "Stopped. Run the tool again and choose 4.")
					return nil
				}
			}
		}
		if out, text, err = runCaptured(lines, append([]string{"commit"}, base...)...); err != nil {
			return err
		}
		sf := saltFile{Address: addr, Salt: out["salt"], H: out["h"], Committed: time.Now().UTC().Format(time.RFC3339),
			Note: "Coalmine commit salt for step 4. Not a secret key and moves no funds; keep it until you have sealed."}
		b, _ := json.MarshalIndent(sf, "", "  ")
		p := saltPath(addr)
		if werr := os.WriteFile(p, b, 0o600); werr != nil {
			fmt.Fprintln(stdout, "\nCould not save the salt file ("+werr.Error()+"). Copy the salt below somewhere safe: step 4 needs it.")
		} else {
			fmt.Fprintln(stdout, "\nSaved the salt for step 4 in", p)
		}
	case "4", "5":
		salt, err := findSalt(addr)
		if err != nil {
			return err
		}
		if step == "5" {
			fmt.Fprintln(stdout)
			fmt.Fprintln(stdout, "!!! Escalate publishes your seed's coin-level key (m/44'/118'). Coin type 118 is shared with")
			fmt.Fprintln(stdout, "!!! Cosmos: afterwards EVERY other account of this seed, gno.land addresses included, Cosmos Hub, Osmosis and")
			fmt.Fprintln(stdout, "!!! the rest, can be sealed by strangers and drained. Move the coins out of all of them to a new seed FIRST.")
			fmt.Fprintln(stdout, "!!! It needs the h_ancestor commit from choice 3 to have landed at least 5 blocks ago.")
			fmt.Fprintln(stdout, "!!! If you can still send from the account, choose 4 (seal with your seed) instead.")
			fmt.Fprintln(stdout, netLine())
			a, err := ask("Type ESCALATE to build it, or press Enter to stop: ")
			if err != nil {
				return err
			}
			if a != "ESCALATE" {
				fmt.Fprintln(stdout, "Stopped. Nothing was made.")
				return nil
			}
			if out, text, err = runCaptured(lines, append([]string{"escalate", "--salt", salt}, base...)...); err != nil {
				return err
			}
			break
		}
		if out, text, err = runCaptured(lines, append([]string{"seal-xpub", "--salt", salt}, base...)...); err != nil {
			return err
		}
	}
	_ = out
	mn, rec, lines = "", "", nil

	showAndCopy(text)
	fmt.Fprintln(stdout, netLine(), "Adena must be on the same network.")
	switch step {
	case "3":
		fmt.Fprintln(stdout, "Now go back to the site: Defend, Commit. Paste it into the box and press Commit (it commits h_xpub).")
		fmt.Fprintln(stdout, "If you may need the last resort (choice 5), also commit h_ancestor now, the same way: each tier has its own commit.")
		fmt.Fprintln(stdout, "Adena must be on", addr, "when you approve.")
		fmt.Fprintln(stdout, "When it has landed, wait about a minute, then run this tool again and choose 4.")
	case "4":
		fmt.Fprintln(stdout, "Now go back to the site: Defend, Seal with seed. Paste it into the box and press Seal.")
		fmt.Fprintln(stdout, "Adena must be on", addr, "when you approve. Do it inside the window (about", chosenNet().window, "on "+chosenNet().label+"), or the other seal becomes final.")
	default:
		fmt.Fprintln(stdout, "Now go back to the site: Defend, Escalate. Paste it into the box and press Escalate.")
		fmt.Fprintln(stdout, "Any funded wallet can send it. Clear your clipboard afterwards: it holds the coin-level key.")
	}
	return nil
}

func showAndCopy(text string) {
	fmt.Fprintln(stdout)
	fmt.Fprintln(stdout, text)
	fmt.Fprintln(stdout)
	if clipboard(text) {
		fmt.Fprintln(stdout, "Copied. The text above is on your clipboard.")
	} else {
		fmt.Fprintln(stdout, "Select the text above, from { to }, and copy it.")
	}
}

// wizardRotate builds the Rotate arguments, has the chain simulate them, and saves them in a file (the proof is too long to paste).
func wizardRotate() error {
	// the wallet phrase picks the account and lets the tool simulate the call with the account's own key
	mn, keys, idx, err := pickAccount()
	if err != nil {
		return err
	}
	addr := keys[idx].Addr
	n := chosenNet()
	c := common{chainID: n.chainID, remote: n.remote, net: &n}
	fmt.Fprintln(stdout, "\n"+netLine())
	ch, err := c.chain()
	if err != nil {
		return err
	}
	ep, err := ch.qeval(realmPath(deployer, "coalseal"), `Epoch("`+addr+`")`)
	if err != nil {
		return err
	}
	epoch, err := qint(ep)
	if err != nil {
		return err
	}
	old, err := readRecovery("CURRENT recovery words")
	if err != nil {
		return err
	}
	fmt.Fprintln(stdout, "Now make the NEW recovery words with choice 1 of this tool, write them down, and type them here.")
	nw, err := readRecovery("NEW recovery words")
	if err != nil {
		return err
	}
	// The rotate command checks the chain (final seal, epoch, roots, leaf 63 unused, new roots never bound)
	// and records leaf 63 in the ledger. A second try for the same seal must use the same new words.
	out := filepath.Join(saltDir(), "coalmine-rotate-"+addr+".json")
	_, text, err := runCaptured([]string{mn, old, nw}, "rotate", "--addr", addr, "--index", strconv.Itoa(idx), "--epoch", strconv.FormatInt(epoch, 10), "--out", out, "--json")
	if err != nil {
		return err
	}
	fmt.Fprintln(stdout)
	fmt.Fprintln(stdout, text)
	fmt.Fprintln(stdout, "\n"+netLine())
	fmt.Fprintln(stdout, "Saved the unsigned Rotate transaction. The chain simulated it first. Sign and send it with gnokey as shown above, from any funded account.")
	fmt.Fprintln(stdout, "One-time key #63 of the old roots is spent. Keep the NEW words; destroy the old paper after it lands.")
	return nil
}

// findIndex looks for addr among the first wizardSearch addresses of the seed, extending keys
// as it goes so the found index can be used directly. It returns -1 when addr is not there.
func findIndex(mn, addr string, keys *[]*Keys) (int, error) {
	for i, k := range *keys {
		if k.Addr == addr {
			return i, nil
		}
	}
	for i := len(*keys); i < wizardSearch; i++ {
		k, err := derive(mn, 0, uint32(i))
		if err != nil {
			return -1, err
		}
		*keys = append(*keys, k)
		if k.Addr == addr {
			return i, nil
		}
	}
	return -1, nil
}

// findSalt returns the salt saved by step 3 for addr, or asks for it.
func findSalt(addr string) (string, error) {
	if b, rerr := os.ReadFile(saltPath(addr)); rerr == nil {
		var sf saltFile
		if json.Unmarshal(b, &sf) == nil && sf.Address == addr && sf.Salt != "" {
			fmt.Fprintln(stdout, "\nFound the salt from your commit ("+sf.Committed+").")
			return sf.Salt, nil
		}
	}
	for {
		s, err := ask("\nPaste the salt that step 3 printed (64 characters), then press Enter: ")
		if err != nil {
			return "", err
		}
		if _, perr := parseSalt(s, true); perr == nil {
			return s, nil
		}
		fmt.Fprintln(stdout, "That is not a salt from step 3. It is 64 characters of 0-9 and a-f.")
	}
}
